import {Chess} from 'chess.js';
import {
  err,
  makeAppError,
  ok,
  type EngineEvalRequest,
  type EngineEvalResult,
  type EngineLifecycleState,
  type EngineMoveRequest,
  type EngineMoveResult,
  type EngineProvider,
  type Result,
} from '../../../packages/contracts/src/index.ts';
import {
  DEFAULT_STOCKFISH_CAPABILITIES,
  applyParsedOptionToCapabilities,
  buildMultiPvLines,
  normalizeUciScoreToWhite,
  parseBestMoveLine,
  parseUciInfoLine,
  parseUciOptionLine,
  type ParsedUciInfo,
  type StockfishCapabilities,
} from '../../../packages/core/src/uci.ts';
import {packManager} from '../packManager.ts';

interface PendingWaiter {
  readonly kind: 'uci' | 'ready' | 'go';
  readonly fen?: string;
  readonly maxMultiPv?: number;
  readonly infoByRank: Map<number, ParsedUciInfo>;
  readonly resolve: (value: {
    readonly ok: boolean;
    readonly bestMove?: string | null;
    readonly infoByRank: Map<number, ParsedUciInfo>;
    readonly error?: string;
  }) => void;
  readonly timeoutId: number;
}

/**
 * Isolated external classic Web Worker client for Stockfish 19 Lite (GPL-3.0).
 * Verified from Cache API via SHA-256 on every worker boot. Zero COOP/COEP headers required.
 */
export class StockfishEngineClient implements EngineProvider {
  readonly kind = 'stockfish-19' as const;
  readonly label = 'Stockfish 19 Lite';

  private worker: Worker | null = null;
  private revokeBlobs: (() => void) | null = null;
  private capabilities: StockfishCapabilities = DEFAULT_STOCKFISH_CAPABILITIES;
  private bootingPromise: Promise<Result<StockfishCapabilities>> | null = null;
  private commandQueue: Promise<unknown> = Promise.resolve();
  private activeWaiter: PendingWaiter | null = null;
  private lastError: string | null = null;
  private disposed = false;

  getLifecycleState(): EngineLifecycleState {
    const pack = packManager.getState('stockfish-19-lite');
    if (this.lastError && pack.status === 'installed') {
      return 'error';
    }
    if (pack.status === 'installed') return 'ready';
    if (pack.status === 'downloading') return 'downloading';
    if (pack.status === 'verifying') return 'verifying';
    if (pack.status === 'installing') return 'installing';
    if (pack.status === 'error') return 'error';
    return 'not_installed';
  }

  getCapabilities(): StockfishCapabilities {
    return this.capabilities;
  }

  private resetWorker(): void {
    if (this.activeWaiter) {
      const waiter = this.activeWaiter;
      this.activeWaiter = null;
      window.clearTimeout(waiter.timeoutId);
      waiter.resolve({ok: false, infoByRank: waiter.infoByRank, error: 'Engine worker reset.'});
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    if (this.revokeBlobs) {
      this.revokeBlobs();
      this.revokeBlobs = null;
    }
    this.bootingPromise = null;
  }

  private handleWorkerLine(raw: unknown): void {
    const text = typeof raw === 'string' ? raw : String(raw ?? '');
    const lines = text.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      if (line.startsWith('option ')) {
        const parsed = parseUciOptionLine(line);
        if (parsed) {
          this.capabilities = applyParsedOptionToCapabilities(this.capabilities, parsed);
        }
        continue;
      }

      if (line === 'uciok') {
        this.capabilities = {...this.capabilities, uciOkReceived: true};
        if (this.activeWaiter?.kind === 'uci') {
          const waiter = this.activeWaiter;
          this.activeWaiter = null;
          window.clearTimeout(waiter.timeoutId);
          waiter.resolve({ok: true, infoByRank: waiter.infoByRank});
        }
        continue;
      }

      if (line === 'readyok') {
        if (this.activeWaiter?.kind === 'ready') {
          const waiter = this.activeWaiter;
          this.activeWaiter = null;
          window.clearTimeout(waiter.timeoutId);
          waiter.resolve({ok: true, infoByRank: waiter.infoByRank});
        }
        continue;
      }

      if (line.startsWith('info ')) {
        const waiter = this.activeWaiter;
        if (waiter && waiter.kind === 'go') {
          const info = parseUciInfoLine(line);
          if (info && info.multipv <= (waiter.maxMultiPv ?? 3)) {
            const existing = waiter.infoByRank.get(info.multipv);
            // Prefer deeper or non-bound lines over shallower bound estimates
            if (
              !existing ||
              info.depth > existing.depth ||
              (info.depth === existing.depth && !info.isBound)
            ) {
              waiter.infoByRank.set(info.multipv, info);
            }
          }
        }
        continue;
      }

      if (line.startsWith('bestmove ')) {
        const parsed = parseBestMoveLine(line);
        const waiter = this.activeWaiter;
        if (waiter && waiter.kind === 'go') {
          this.activeWaiter = null;
          window.clearTimeout(waiter.timeoutId);
          waiter.resolve({
            ok: true,
            bestMove: parsed?.bestMove ?? null,
            infoByRank: waiter.infoByRank,
          });
        }
      }
    }
  }

  private waitForResponse(
    kind: 'uci' | 'ready' | 'go',
    timeoutMs: number,
    options?: {readonly fen?: string; readonly maxMultiPv?: number; readonly stopOnTimeout?: boolean},
  ): Promise<{
    readonly ok: boolean;
    readonly bestMove?: string | null;
    readonly infoByRank: Map<number, ParsedUciInfo>;
    readonly error?: string;
  }> {
    return new Promise((resolve) => {
      const infoByRank = new Map<number, ParsedUciInfo>();
      const timeoutId = window.setTimeout(() => {
        if (this.activeWaiter) {
          const timedOut = this.activeWaiter;
          this.activeWaiter = null;
          if (options?.stopOnTimeout && this.worker && timedOut.infoByRank.size > 0) {
            try {
              this.worker.postMessage('stop');
            } catch {
              // Ignore post-terminate errors
            }
            const topPv = timedOut.infoByRank.get(1)?.pvUci[0] ?? null;
            resolve({ok: true, bestMove: topPv, infoByRank: timedOut.infoByRank});
            return;
          }
          resolve({
            ok: false,
            infoByRank: timedOut.infoByRank,
            error: `Stockfish 19 timed out waiting for ${kind}.`,
          });
        }
      }, timeoutMs);

      this.activeWaiter = {
        kind,
        fen: options?.fen,
        maxMultiPv: options?.maxMultiPv,
        infoByRank,
        resolve,
        timeoutId,
      };
    });
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private enqueue<T>(task: () => Promise<Result<T>>): Promise<Result<T>> {
    const run = this.commandQueue.then(task, task);
    this.commandQueue = run.catch(() => undefined);
    return run;
  }

  async ensureReady(signal?: AbortSignal): Promise<Result<StockfishCapabilities>> {
    if (this.disposed) {
      return err(makeAppError('UNKNOWN_ERROR', 'Stockfish engine client has been disposed.', false));
    }
    if (signal?.aborted) {
      return err(makeAppError('ABORTED', 'Engine initialization cancelled.', true));
    }
    if (packManager.getState('stockfish-19-lite').status !== 'installed') {
      const activated = await packManager.ensureStockfishActive();
      if (!activated.ok) {
        this.lastError = activated.error.message;
        this.resetWorker();
        return activated;
      }
      if (signal?.aborted || this.disposed) {
        return err(makeAppError('ABORTED', 'Engine initialization cancelled.', true));
      }
    }
    if (this.worker && this.capabilities.uciOkReceived) {
      return ok(this.capabilities);
    }
    if (this.bootingPromise) {
      return this.bootingPromise;
    }

    this.bootingPromise = (async (): Promise<Result<StockfishCapabilities>> => {
      const blobsRes = await packManager.openVerifiedStockfishBlobs();
      if (!blobsRes.ok) {
        this.lastError = blobsRes.error.message;
        return blobsRes;
      }

      if (this.disposed || signal?.aborted) {
        blobsRes.value.revoke();
        return err(makeAppError('ABORTED', 'Stockfish boot aborted.', true));
      }

      this.resetWorker();
      this.lastError = null;
      this.capabilities = DEFAULT_STOCKFISH_CAPABILITIES;
      this.revokeBlobs = blobsRes.value.revoke;

      try {
        // Classic external worker; wasmUrl stays in self.location.hash per stockfish.js 19 loader
        const workerUrl = `${blobsRes.value.jsUrl}#${encodeURIComponent(blobsRes.value.wasmUrl)}`;
        const worker = new Worker(workerUrl);
        worker.onmessage = (event) => {
          this.handleWorkerLine(event.data);
        };
        worker.onerror = (event) => {
          this.lastError = event.message || 'Stockfish worker error';
          this.resetWorker();
        };
        this.worker = worker;

        const uciWait = this.waitForResponse('uci', 12_000);
        this.send('uci');
        const uciRes = await uciWait;
        if (!uciRes.ok) {
          this.lastError = uciRes.error ?? 'Stockfish UCI handshake failed.';
          this.resetWorker();
          return err(makeAppError('UNKNOWN_ERROR', this.lastError, true));
        }

        this.send('setoption name Threads value 1');
        this.send('setoption name Hash value 16');
        const readyWait = this.waitForResponse('ready', 8_000);
        this.send('isready');
        const readyRes = await readyWait;
        if (!readyRes.ok) {
          this.lastError = readyRes.error ?? 'Stockfish readiness check failed.';
          this.resetWorker();
          return err(makeAppError('UNKNOWN_ERROR', this.lastError, true));
        }

        return ok(this.capabilities);
      } catch (cause) {
        const msg = cause instanceof Error ? cause.message : 'Failed to start Stockfish 19 worker.';
        this.lastError = msg;
        this.resetWorker();
        return err(makeAppError('UNKNOWN_ERROR', msg, true));
      } finally {
        this.bootingPromise = null;
      }
    })();

    return this.bootingPromise;
  }

  async chooseMove(
    request: EngineMoveRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineMoveResult | null>> {
    return this.enqueue(async () => {
      if (signal?.aborted) {
        return err(makeAppError('ABORTED', 'Stockfish search cancelled.', true));
      }

      const ready = await this.ensureReady(signal);
      if (!ready.ok) return ready;

      const onAbort = () => {
        try {
          this.send('stop');
        } catch {
          // Ignore abort post errors
        }
      };
      signal?.addEventListener('abort', onAbort, {once: true});

      try {
        const chess = new Chess(request.fen);
        if (chess.isGameOver()) {
          return ok(null);
        }

        const caps = ready.value;
        if (request.uncapped) {
          this.send('setoption name UCI_LimitStrength value false');
        } else {
          const desired = request.targetElo ?? 1500;
          const clampedElo = Math.max(caps.eloMin, Math.min(caps.eloMax, Math.round(desired)));
          this.send('setoption name UCI_LimitStrength value true');
          this.send(`setoption name UCI_Elo value ${clampedElo}`);
        }
        this.send('setoption name MultiPV value 1');

        const readyWait = this.waitForResponse('ready', 5_000);
        this.send('isready');
        const isReady = await readyWait;
        if (!isReady.ok) {
          this.resetWorker();
          return err(makeAppError('TIMEOUT', isReady.error ?? 'Stockfish did not respond.', true));
        }

        if (signal?.aborted) {
          return err(makeAppError('ABORTED', 'Stockfish search cancelled.', true));
        }

        const movetimeMs = Math.max(
          120,
          Math.min(8_000, request.movetimeMs ?? request.moveTimeMs ?? (request.uncapped ? 900 : 650)),
        );
        this.send(`position fen ${request.fen}`);
        const goWait = this.waitForResponse('go', movetimeMs + 5_000, {
          fen: request.fen,
          maxMultiPv: 1,
          stopOnTimeout: true,
        });
        this.send(`go movetime ${movetimeMs}`);
        const goRes = await goWait;

        if (signal?.aborted) {
          return err(makeAppError('ABORTED', 'Stockfish search cancelled.', true));
        }
        if (!goRes.ok || !goRes.bestMove) {
          if (!goRes.ok) {
            this.resetWorker();
            return err(makeAppError('TIMEOUT', goRes.error ?? 'Stockfish move search timed out.', true));
          }
          return ok(null);
        }

        const uci = goRes.bestMove;
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promoRaw = uci.length >= 5 ? uci[4] : undefined;
        const promotion =
          promoRaw === 'q' || promoRaw === 'r' || promoRaw === 'b' || promoRaw === 'n'
            ? promoRaw
            : undefined;
        const moveObj = chess.move({from, to, ...(promotion ? {promotion} : {})});
        if (!moveObj) {
          return err(
            makeAppError('UNKNOWN_ERROR', `Stockfish returned illegal move ${uci}.`, true),
          );
        }

        const topInfo = goRes.infoByRank.get(1);
        const turn = chess.turn() === 'w' ? 'b' : 'w'; // turn before moveObj was original mover
        const norm = normalizeUciScoreToWhite(
          turn,
          topInfo?.scoreCp ?? 0,
          topInfo?.scoreMate ?? null,
        );

        return ok({
          uci,
          san: moveObj.san,
          from,
          to,
          ...(promotion ? {promotion} : {}),
          scoreCp: norm.scoreCp,
          mate: norm.mate,
          depth: topInfo?.depth ?? 1,
          engineKind: 'stockfish-19',
        });
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    });
  }

  async evaluatePosition(
    request: EngineEvalRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineEvalResult>> {
    return this.enqueue<EngineEvalResult>(async () => {
      if (signal?.aborted) {
        return err(makeAppError('ABORTED', 'Stockfish evaluation cancelled.', true));
      }

      const ready = await this.ensureReady(signal);
      if (!ready.ok) return ready;

      const onAbort = () => {
        try {
          this.send('stop');
        } catch {
          // Ignore post errors on abort
        }
      };
      signal?.addEventListener('abort', onAbort, {once: true});

      try {
        const chess = new Chess(request.fen);
        if (chess.isCheckmate()) {
          const whiteMated = chess.turn() === 'w';
          return ok({
            scoreCp: whiteMated ? -90_000 : 90_000,
            mate: whiteMated ? 0 : 0,
            depth: 0,
            bestMoveUci: null,
            bestMoveSan: null,
            lines: [],
            engineKind: 'stockfish-19',
          });
        }
        if (chess.isDraw() || chess.moves().length === 0) {
          return ok({
            scoreCp: 0,
            mate: null,
            depth: 0,
            bestMoveUci: null,
            bestMoveSan: null,
            lines: [],
            engineKind: 'stockfish-19',
          });
        }

        const multiPv = Math.max(1, Math.min(5, request.multiPv ?? 3));
        const targetDepth = Math.max(4, Math.min(18, request.depth ?? 12));
        const timeoutMs = Math.max(500, Math.min(12_000, request.timeoutMs ?? 4_500));

        this.send('setoption name UCI_LimitStrength value false');
        this.send(`setoption name MultiPV value ${multiPv}`);
        const readyWait = this.waitForResponse('ready', 5_000);
        this.send('isready');
        const isReady = await readyWait;
        if (!isReady.ok) {
          this.resetWorker();
          return err(makeAppError('TIMEOUT', isReady.error ?? 'Stockfish engine timeout.', true));
        }

        if (signal?.aborted) {
          return err(makeAppError('ABORTED', 'Stockfish evaluation cancelled.', true));
        }

        this.send(`position fen ${request.fen}`);
        const goWait = this.waitForResponse('go', timeoutMs, {
          fen: request.fen,
          maxMultiPv: multiPv,
          stopOnTimeout: true,
        });
        if (request.movetimeMs) {
          this.send(`go movetime ${Math.max(100, Math.min(8_000, request.movetimeMs))}`);
        } else {
          this.send(`go depth ${targetDepth}`);
        }
        const goRes = await goWait;

        if (signal?.aborted) {
          return err(makeAppError('ABORTED', 'Stockfish evaluation cancelled.', true));
        }
        if (!goRes.ok && goRes.infoByRank.size === 0) {
          this.resetWorker();
          return err(makeAppError('TIMEOUT', goRes.error ?? 'Stockfish evaluation failed.', true));
        }

        const lines = buildMultiPvLines(request.fen, goRes.infoByRank, multiPv);
        const primary = lines[0];
        if (!primary) {
          if (goRes.bestMove) {
            const from = goRes.bestMove.slice(0, 2);
            const to = goRes.bestMove.slice(2, 4);
            const promotion = goRes.bestMove.length >= 5 ? (goRes.bestMove[4] as 'q' | 'r' | 'b' | 'n') : undefined;
            const mv = chess.move({from, to, ...(promotion ? {promotion} : {})});
            return ok({
              scoreCp: 0,
              mate: null,
              depth: 1,
              bestMoveUci: goRes.bestMove,
              bestMoveSan: mv?.san ?? goRes.bestMove,
              lines: [],
              engineKind: 'stockfish-19',
            });
          }
          return err(makeAppError('UNKNOWN_ERROR', 'Stockfish returned no analysis lines.', true));
        }

        return ok({
          scoreCp: primary.scoreCp,
          mate: primary.mate,
          depth: primary.depth,
          ...(primary.nodes !== undefined ? {nodes: primary.nodes} : {}),
          ...(primary.nps !== undefined ? {nps: primary.nps} : {}),
          bestMoveUci: primary.uci,
          bestMoveSan: primary.san,
          lines,
          engineKind: 'stockfish-19',
        });
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    });
  }

  dispose(): void {
    this.disposed = true;
    this.resetWorker();
  }
}
