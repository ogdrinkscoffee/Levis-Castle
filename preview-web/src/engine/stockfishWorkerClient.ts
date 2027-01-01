import { Chess } from 'chess.js';
import {
  buildStockfishStrengthCommands,
  parseUciBestMoveLine,
  parseUciInfoLine,
  type StrengthSelection,
} from '../core/parlorData';
import {
  classifyMove,
  computeAccuracyPercent,
  effectiveCentipawns,
  normalizeScoreToWhiteCp,
} from '../core/reviewAndTraining';
import type { PlayedMoveRecord } from '../core/chessEngine';
import type { GameReviewSummary, PlyReviewAnnotation } from '../core/storage';

export type EngineStatus = 'idle' | 'initializing' | 'ready' | 'searching' | 'error';

export interface EngineStatusSnapshot {
  status: EngineStatus;
  error: string | null;
}

export interface MultiPvLine {
  rank: number;
  scoreCp: number | null;
  mateIn: number | null;
  depth: number;
  pvUci: string[];
  pvSan: string[];
}

export interface PositionEvalResult {
  pv1ScoreCp: number;
  pv1MateIn: number | null;
  bestMoveUci: string;
  lines: MultiPvLine[];
}

const KNOWN_OPENING_PREFIXES = new Set([
  'e2e4',
  'e2e4 e7e5',
  'e2e4 e7e5 g1f3',
  'e2e4 e7e5 g1f3 b8c6',
  'e2e4 e7e5 g1f3 b8c6 f1b5',
  'e2e4 e7e5 g1f3 b8c6 f1c4',
  'e2e4 c7c5',
  'e2e4 c7c5 g1f3',
  'e2e4 e7e6',
  'e2e4 c7c6',
  'd2d4',
  'd2d4 d7d5',
  'd2d4 d7d5 c2c4',
  'd2d4 g8f6',
  'd2d4 g8f6 c2c4',
  'c2c4',
  'g1f3',
]);

function uciLineToSan(fen: string, pvUci: string[], maxPlies = 6): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    for (let i = 0; i < pvUci.length && i < maxPlies; i += 1) {
      const uci = pvUci[i];
      if (!uci || uci.length < 4) break;
      const mv = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
      });
      result.push(mv.san);
    }
  } catch (err) {
    console.warn('[stockfishClient] Stopped converting PV line to SAN:', err);
    return result;
  }
  return result;
}

function estimateMaterialScore(fen: string, color: 'w' | 'b'): number {
  const placement = fen.split(' ')[0] ?? '';
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let total = 0;
  for (const ch of placement) {
    const lower = ch.toLowerCase();
    const val = values[lower];
    if (!val) continue;
    const isWhite = ch === ch.toUpperCase();
    if ((color === 'w' && isWhite) || (color === 'b' && !isWhite)) {
      total += val;
    }
  }
  return total;
}

class StockfishWorkerClient {
  private worker: Worker | null = null;
  private status: EngineStatus = 'idle';
  private lastError: string | null = null;
  private listeners = new Set<(snap: EngineStatusSnapshot) => void>();
  private lineListeners = new Set<(line: string) => void>();
  private initPromise: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private activeAbortController: AbortController | null = null;
  private lifecycleGeneration = 0;
  private pendingWaiters = new Set<(err: Error) => void>();

  private emitStatus(status: EngineStatus, error: string | null = null): void {
    this.status = status;
    this.lastError = error;
    const snap: EngineStatusSnapshot = { status, error };
    this.listeners.forEach((cb) => cb(snap));
  }

  subscribeStatus(cb: (snap: EngineStatusSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb({ status: this.status, error: this.lastError });
    return () => {
      this.listeners.delete(cb);
    };
  }

  getSnapshot(): EngineStatusSnapshot {
    return { status: this.status, error: this.lastError };
  }

  private postCommand(cmd: string): void {
    if (!this.worker) {
      throw new Error('Stockfish worker is not running.');
    }
    this.worker.postMessage(cmd);
  }

  private waitForLine(
    predicate: (line: string) => boolean,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException('Engine search aborted', 'AbortError'));
        return;
      }

      let settled = false;
      const cleanup = () => {
        this.lineListeners.delete(onLine);
        this.pendingWaiters.delete(onDispose);
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };

      const onLine = (line: string) => {
        if (settled) return;
        if (predicate(line)) {
          settled = true;
          cleanup();
          resolve(line);
        }
      };

      const onDispose = (err: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          this.worker?.postMessage('stop');
        } catch (err) {
          console.warn('[stockfishClient] Stop on abort skipped:', err);
        }
        reject(new DOMException('Engine search aborted', 'AbortError'));
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          this.worker?.postMessage('stop');
        } catch (err) {
          console.warn('[stockfishClient] Stop on timeout skipped:', err);
        }
        reject(new Error('Stockfish engine timed out waiting for a reply.'));
      }, timeoutMs);

      this.pendingWaiters.add(onDispose);
      this.lineListeners.add(onLine);
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }

  async ensureReady(): Promise<void> {
    if (this.status === 'ready' || this.status === 'searching') {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    const gen = this.lifecycleGeneration;
    this.emitStatus('initializing', null);

    let pendingInit: Promise<void> | null = null;
    pendingInit = (async () => {
      try {
        if (typeof Worker === 'undefined') {
          throw new Error('Web Workers are unavailable in this browser.');
        }

        const workerUrl =
          '/engine/stockfish-19-lite-single.js#' +
          encodeURIComponent('/engine/stockfish-19-lite-single.wasm');

        const worker = new Worker(workerUrl);
        if (gen !== this.lifecycleGeneration) {
          worker.terminate();
          throw new DOMException('Stockfish worker disposed', 'AbortError');
        }
        this.worker = worker;

        worker.onmessage = (event: MessageEvent<unknown>) => {
          const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
          const lines = text.split(/\r?\n/);
          for (const raw of lines) {
            const line = raw.trim();
            if (line) {
              this.lineListeners.forEach((cb) => cb(line));
            }
          }
        };

        worker.onerror = (event: ErrorEvent) => {
          if (gen !== this.lifecycleGeneration) return;
          const msg = event.message || 'Stockfish worker failed to load.';
          this.emitStatus('error', msg);
        };

        const uciPromise = this.waitForLine((l) => l === 'uciok', 15_000);
        this.postCommand('uci');
        await uciPromise;

        if (gen !== this.lifecycleGeneration) {
          throw new DOMException('Stockfish worker disposed', 'AbortError');
        }

        const readyPromise = this.waitForLine((l) => l === 'readyok', 15_000);
        this.postCommand('isready');
        await readyPromise;

        if (gen !== this.lifecycleGeneration) {
          throw new DOMException('Stockfish worker disposed', 'AbortError');
        }

        this.emitStatus('ready', null);
      } catch (err) {
        if (gen !== this.lifecycleGeneration || (err instanceof DOMException && err.name === 'AbortError')) {
          throw err instanceof Error ? err : new DOMException('Stockfish worker disposed', 'AbortError');
        }
        const message = err instanceof Error ? err.message : 'Could not start Stockfish 19.';
        this.dispose();
        this.emitStatus('error', message);
        throw new Error(message);
      } finally {
        if (this.initPromise === pendingInit) {
          this.initPromise = null;
        }
      }
    })();

    this.initPromise = pendingInit;
    return this.initPromise;
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  stopCurrentSearch(): void {
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    try {
      this.worker?.postMessage('stop');
    } catch (err) {
      console.warn('[stockfishClient] Failed stopping active search:', err);
    }
  }

  async searchBestMove(params: {
    fen: string;
    strength: StrengthSelection;
    movetimeMs: number;
    signal?: AbortSignal;
  }): Promise<{ bestMoveUci: string; ponderUci: string | null }> {
    return this.runSerialized(async () => {
      await this.ensureReady();
      if (params.signal?.aborted) {
        throw new DOMException('Engine search aborted', 'AbortError');
      }

      const localController = new AbortController();
      this.activeAbortController = localController;
      const forwardAbort = () => localController.abort();
      params.signal?.addEventListener('abort', forwardAbort, { once: true });

      this.emitStatus('searching', null);
      try {
        this.postCommand('setoption name MultiPV value 1');
        for (const cmd of buildStockfishStrengthCommands(params.strength)) {
          this.postCommand(cmd);
        }
        const readyOk = this.waitForLine((l) => l === 'readyok', 8_000, localController.signal);
        this.postCommand('isready');
        await readyOk;

        this.postCommand(`position fen ${params.fen}`);
        const boundedMoveMs = Math.max(120, Math.min(5_000, Math.round(params.movetimeMs)));
        const bestPromise = this.waitForLine(
          (line) => Boolean(parseUciBestMoveLine(line)),
          boundedMoveMs + 10_000,
          localController.signal
        );
        this.postCommand(`go movetime ${boundedMoveMs}`);
        const bestLine = await bestPromise;
        const parsed = parseUciBestMoveLine(bestLine);

        if (!parsed) {
          throw new Error('Stockfish returned no legal move for this position.');
        }
        this.emitStatus('ready', null);
        return {
          bestMoveUci: parsed.bestMove,
          ponderUci: parsed.ponder,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          this.emitStatus('ready', null);
        } else {
          const message = err instanceof Error ? err.message : 'Stockfish search failed.';
          this.emitStatus('error', message);
        }
        throw err;
      } finally {
        params.signal?.removeEventListener('abort', forwardAbort);
        if (this.activeAbortController === localController) {
          this.activeAbortController = null;
        }
      }
    });
  }

  async evaluatePositionMultiPv(
    fen: string,
    depth: number,
    signal?: AbortSignal,
    multiPv = 2
  ): Promise<PositionEvalResult> {
    return this.runSerialized(async () => {
      await this.ensureReady();
      if (signal?.aborted) {
        throw new DOMException('Analysis aborted', 'AbortError');
      }

      const localController = new AbortController();
      this.activeAbortController = localController;
      const forwardAbort = () => localController.abort();
      signal?.addEventListener('abort', forwardAbort, { once: true });

      const clampedMultiPv = Math.max(1, Math.min(3, Math.round(multiPv)));
      const clampedDepth = Math.max(6, Math.min(18, Math.round(depth)));
      const pvMap = new Map<number, MultiPvLine>();
      let bestMoveUci = '';

      const onInfo = (line: string) => {
        const info = parseUciInfoLine(line);
        if (!info) return;
        const existing = pvMap.get(info.multipv);
        if (!existing || info.depth >= existing.depth) {
          pvMap.set(info.multipv, {
            rank: info.multipv,
            scoreCp: info.scoreCp,
            mateIn: info.mateIn,
            depth: info.depth,
            pvUci: info.pv,
            pvSan: uciLineToSan(fen, info.pv, 6),
          });
        }
      };

      this.lineListeners.add(onInfo);
      this.emitStatus('searching', null);

      try {
        this.postCommand('setoption name UCI_LimitStrength value false');
        this.postCommand('setoption name Skill Level value 20');
        this.postCommand(`setoption name MultiPV value ${clampedMultiPv}`);

        const readyOk = this.waitForLine((l) => l === 'readyok', 8_000, localController.signal);
        this.postCommand('isready');
        await readyOk;

        this.postCommand(`position fen ${fen}`);
        const bestPromise = this.waitForLine(
          (line) => {
            const parsed = parseUciBestMoveLine(line);
            if (parsed) {
              bestMoveUci = parsed.bestMove;
              return true;
            }
            // Terminal mate/stalemate position can emit `bestmove (none)`
            if (line.trim().startsWith('bestmove ')) {
              return true;
            }
            return false;
          },
          18_000,
          localController.signal
        );
        this.postCommand(`go depth ${clampedDepth}`);
        await bestPromise;

        const lines = Array.from(pvMap.values()).sort((a, b) => a.rank - b.rank);
        const pv1 = lines[0];
        const pv1ScoreCp = pv1
          ? effectiveCentipawns(pv1.scoreCp, pv1.mateIn)
          : 0;
        const pv1MateIn = pv1 ? pv1.mateIn : null;

        this.emitStatus('ready', null);
        return {
          pv1ScoreCp,
          pv1MateIn,
          bestMoveUci: bestMoveUci || pv1?.pvUci[0] || '',
          lines,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          this.emitStatus('ready', null);
        } else {
          const message = err instanceof Error ? err.message : 'Stockfish analysis failed.';
          this.emitStatus('error', message);
        }
        throw err;
      } finally {
        this.lineListeners.delete(onInfo);
        signal?.removeEventListener('abort', forwardAbort);
        if (this.activeAbortController === localController) {
          this.activeAbortController = null;
        }
      }
    });
  }

  async reviewGame(params: {
    initialFen: string;
    moves: PlayedMoveRecord[];
    depth: number;
    signal?: AbortSignal;
    onProgress?: (prog: { done: number; total: number }) => void;
  }): Promise<GameReviewSummary> {
    const total = params.moves.length;
    const plies: PlyReviewAnnotation[] = [];
    const whiteLosses: number[] = [];
    const blackLosses: number[] = [];
    const reviewDepth = Math.max(8, Math.min(14, Math.round(params.depth)));

    const positionEvals: PositionEvalResult[] = [];
    // Evaluate initial position plus each post-move position sequentially.
    const fens = [params.initialFen, ...params.moves.map((m) => m.afterFen)];
    for (let i = 0; i < fens.length; i += 1) {
      if (params.signal?.aborted) {
        throw new DOMException('Game review aborted', 'AbortError');
      }
      const ev = await this.evaluatePositionMultiPv(fens[i], reviewDepth, params.signal, 2);
      positionEvals.push(ev);
      if (i > 0) {
        params.onProgress?.({ done: i, total });
      }
    }

    const uciHistory: string[] = [];
    for (let idx = 0; idx < params.moves.length; idx += 1) {
      const move = params.moves[idx];
      uciHistory.push(move.uci);
      const beforeEval = positionEvals[idx];
      const afterEval = positionEvals[idx + 1];
      const mover: 'w' | 'b' = move.beforeFen.split(' ')[1] === 'b' ? 'b' : 'w';
      const afterTurn: 'w' | 'b' = move.afterFen.split(' ')[1] === 'b' ? 'b' : 'w';

      // beforeEval.pv1ScoreCp is in mover's perspective already
      const evalBeforeMoverCp = beforeEval.pv1ScoreCp;
      const pv2Line = beforeEval.lines.find((l) => l.rank === 2);
      const secondBestMoverCp = pv2Line
        ? effectiveCentipawns(pv2Line.scoreCp, pv2Line.mateIn)
        : null;

      // Normalize post-move evaluation cleanly to White & mover perspective
      const afterWhite = normalizeScoreToWhiteCp(afterEval.pv1ScoreCp, afterEval.pv1MateIn, afterTurn);
      const evalAfterMoverCp = mover === 'w' ? afterWhite.whiteCp : -afterWhite.whiteCp;

      // Check mate-delivery special case on final move
      const isMateDelivered = new Chess(move.afterFen).isCheckmate();
      const effectiveAfterMoverCp = isMateDelivered ? 9990 : evalAfterMoverCp;

      const uciPrefix = uciHistory.join(' ');
      const isBook =
        idx < 5 &&
        KNOWN_OPENING_PREFIXES.has(uciPrefix) &&
        evalBeforeMoverCp - effectiveAfterMoverCp <= 40;

      const matBefore = estimateMaterialScore(move.beforeFen, mover);
      const oppMatBefore = estimateMaterialScore(move.beforeFen, mover === 'w' ? 'b' : 'w');
      const matAfter = estimateMaterialScore(move.afterFen, mover);
      const oppMatAfter = estimateMaterialScore(move.afterFen, mover === 'w' ? 'b' : 'w');
      const netBefore = matBefore - oppMatBefore;
      const netAfter = matAfter - oppMatAfter;
      // Sacrifice hint: played move placed piece on attacked square / lost material or gave up net material soon,
      // fallback check if the move didn't win material immediately while staying best.
      const isSacrifice = netAfter < netBefore;

      const classification = classifyMove({
        evalBeforeCp: evalBeforeMoverCp,
        evalAfterCp: effectiveAfterMoverCp,
        secondBestCp: secondBestMoverCp,
        isBook,
        isBestMove: move.uci === beforeEval.bestMoveUci || isMateDelivered,
        isPieceSacrifice: isSacrifice,
      });

      if (mover === 'w') {
        whiteLosses.push(classification.winProbLoss);
      } else {
        blackLosses.push(classification.winProbLoss);
      }

      plies.push({
        plyIndex: idx,
        san: move.san,
        mover,
        evalAfterWhiteCp: isMateDelivered ? (mover === 'w' ? 9990 : -9990) : afterWhite.whiteCp,
        evalAfterWhiteMate: isMateDelivered ? (mover === 'w' ? 1 : -1) : afterWhite.whiteMate,
        bestMoveUci: beforeEval.bestMoveUci,
        tier: classification.tier,
        glyph: classification.glyph,
        winProbLoss: classification.winProbLoss,
      });
    }

    return {
      whiteAccuracy: computeAccuracyPercent(whiteLosses),
      blackAccuracy: computeAccuracyPercent(blackLosses),
      depth: reviewDepth,
      analyzedAtIso: new Date().toISOString(),
      plies,
    };
  }

  dispose(): void {
    this.lifecycleGeneration += 1;
    this.stopCurrentSearch();
    const err = new DOMException('Stockfish worker disposed', 'AbortError');
    for (const rejectWaiter of Array.from(this.pendingWaiters)) {
      rejectWaiter(err);
    }
    this.pendingWaiters.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initPromise = null;
    this.emitStatus('idle', null);
  }
}

export const sharedStockfish = new StockfishWorkerClient();
