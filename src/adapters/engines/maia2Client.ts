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
  type MultiPvLine,
  type Result,
} from '../../../packages/contracts/src/index.ts';
import type {
  Maia2CandidateMove,
  Maia2WorkerRequest,
  Maia2WorkerResponse,
} from '../../workers/maia2Worker.ts';
import {packManager} from '../packManager.ts';

interface PendingWaiter {
  readonly requestId: number;
  readonly resolve: (resp: Maia2WorkerResponse) => void;
  readonly timeoutId: number;
}

/**
 * Isolated Maia-2 ONNX neural engine provider (MIT policy only; Maia-3 AGPL excluded).
 * Fails closed with ENGINE_NOT_INSTALLED when no local .onnx model is imported (RULE-03 / RULE-09).
 */
export class Maia2EngineClient implements EngineProvider {
  readonly kind = 'maia-2' as const;
  readonly label = 'Maia-2 Neural (MIT)';

  private worker: Worker | null = null;
  private initializedForVerifiedAt: number | null = null;
  private nextRequestId = 1;
  private pending: PendingWaiter | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private lastError: string | null = null;
  private disposed = false;

  getLifecycleState(): EngineLifecycleState {
    const pack = packManager.getState('maia-2-blitz');
    if (this.lastError && pack.status === 'installed') return 'error';
    if (pack.status === 'installed') return 'ready';
    if (pack.status === 'downloading') return 'downloading';
    if (pack.status === 'installing') return 'installing';
    if (pack.status === 'verifying') return 'verifying';
    if (pack.status === 'error') return 'error';
    return 'not_installed';
  }

  private resetWorker(): void {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      window.clearTimeout(p.timeoutId);
      p.resolve({
        type: 'error',
        requestId: p.requestId,
        error: makeAppError('ABORTED', 'Maia-2 worker reset.', true),
      });
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.initializedForVerifiedAt = null;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('../../workers/maia2Worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<Maia2WorkerResponse>) => {
      const msg = event.data;
      if (!this.pending || msg.requestId !== this.pending.requestId) return;
      const waiter = this.pending;
      this.pending = null;
      window.clearTimeout(waiter.timeoutId);
      waiter.resolve(msg);
    };
    worker.onerror = (event) => {
      this.lastError = event.message || 'Maia-2 worker crashed.';
      this.resetWorker();
    };
    this.worker = worker;
    return worker;
  }

  private sendRequest(
    payload:
      | {readonly type: 'init_model'; readonly modelBuffer: ArrayBuffer}
      | {readonly type: 'predict'; readonly fen: string; readonly targetElo: number; readonly modelBuffer?: ArrayBuffer}
      | {readonly type: 'dispose'},
    timeoutMs: number,
    transfer?: Transferable[],
  ): Promise<Maia2WorkerResponse> {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise((resolve) => {
      const worker = this.ensureWorker();
      const timeoutId = window.setTimeout(() => {
        if (this.pending && this.pending.requestId === requestId) {
          this.pending = null;
          this.resetWorker();
          resolve({
            type: 'error',
            requestId,
            error: makeAppError('TIMEOUT', 'Maia-2 inference timed out.', true),
          });
        }
      }, timeoutMs);

      this.pending = {requestId, resolve, timeoutId};
      const message = {...payload, requestId} as Maia2WorkerRequest;
      if (transfer && transfer.length > 0) {
        worker.postMessage(message, transfer);
      } else {
        worker.postMessage(message);
      }
    });
  }

  private enqueue<T>(task: () => Promise<Result<T>>): Promise<Result<T>> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async ensureSessionLoaded(signal?: AbortSignal): Promise<Result<void>> {
    if (this.disposed) {
      return err(makeAppError('UNKNOWN_ERROR', 'Maia-2 client disposed.', false));
    }
    if (signal?.aborted) {
      return err(makeAppError('ABORTED', 'Maia-2 initialization cancelled.', true));
    }
    let packState = packManager.getState('maia-2-blitz');
    if (packState.status !== 'installed') {
      const activated = await packManager.ensureMaia2Active();
      if (!activated.ok) {
        this.lastError = activated.error.message;
        this.resetWorker();
        return activated;
      }
      packState = activated.value;
      if (signal?.aborted || this.disposed) {
        return err(makeAppError('ABORTED', 'Maia-2 initialization cancelled.', true));
      }
    }
    if (this.worker && this.initializedForVerifiedAt === packState.verifiedAtMs) {
      return ok(undefined);
    }

    const bufRes = await packManager.readVerifiedMaiaOnnxBuffer();
    if (!bufRes.ok) {
      this.lastError = bufRes.error.message;
      return bufRes;
    }

    const buffer = bufRes.value;
    const initResp = await this.sendRequest(
      {type: 'init_model', modelBuffer: buffer},
      20_000,
      [buffer],
    );
    if (initResp.type === 'error') {
      this.lastError = initResp.error.message;
      this.resetWorker();
      return err(initResp.error);
    }
    this.lastError = null;
    this.initializedForVerifiedAt = packState.verifiedAtMs;
    return ok(undefined);
  }

  private async runPredict(
    fen: string,
    targetElo: number,
    signal?: AbortSignal,
  ): Promise<Result<{readonly candidates: readonly Maia2CandidateMove[]; readonly valueScoreCp: number | null}>> {
    const ready = await this.ensureSessionLoaded(signal);
    if (!ready.ok) return ready;

    if (signal?.aborted) {
      return err(makeAppError('ABORTED', 'Maia-2 prediction cancelled.', true));
    }

    const resp = await this.sendRequest(
      {type: 'predict', fen, targetElo},
      10_000,
    );
    if (resp.type === 'error') {
      this.lastError = resp.error.message;
      return err(resp.error);
    }
    if (resp.type !== 'predict_ok') {
      return err(makeAppError('UNKNOWN_ERROR', 'Unexpected Maia-2 worker response.', false));
    }
    this.lastError = null;
    return ok({candidates: resp.candidates, valueScoreCp: resp.valueScoreCp});
  }

  async chooseMove(
    request: EngineMoveRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineMoveResult | null>> {
    return this.enqueue(async () => {
      const chess = new Chess(request.fen);
      if (chess.isGameOver()) {
        return ok(null);
      }
      const targetElo = request.targetElo ?? 1500;
      const pred = await this.runPredict(request.fen, targetElo, signal);
      if (!pred.ok) return pred;
      const best = pred.value.candidates[0];
      if (!best) return ok(null);

      return ok({
        uci: best.uci,
        san: best.san,
        from: best.from,
        to: best.to,
        ...(best.promotion ? {promotion: best.promotion} : {}),
        scoreCp: pred.value.valueScoreCp ?? 0,
        mate: null,
        depth: 1,
        engineKind: 'maia-2',
      });
    });
  }

  async evaluatePosition(
    request: EngineEvalRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineEvalResult>> {
    return this.enqueue(async () => {
      const pred = await this.runPredict(request.fen, 1500, signal);
      if (!pred.ok) return pred;

      const topLines: readonly MultiPvLine[] = pred.value.candidates.slice(0, 3).map((c, idx) => ({
        rank: (idx + 1) as 1 | 2 | 3,
        scoreCp: pred.value.valueScoreCp ?? 0,
        mate: null,
        depth: 1,
        uci: c.uci,
        san: `${c.san} (${Math.round(c.prob * 100)}%)`,
        pvUci: [c.uci],
        pvSan: [c.san],
      }));

      const first = pred.value.candidates[0] ?? null;
      return ok({
        scoreCp: pred.value.valueScoreCp ?? 0,
        mate: null,
        depth: 1,
        bestMoveUci: first?.uci ?? null,
        bestMoveSan: first?.san ?? null,
        lines: topLines,
        engineKind: 'maia-2',
      });
    });
  }

  dispose(): void {
    this.disposed = true;
    this.resetWorker();
  }
}
