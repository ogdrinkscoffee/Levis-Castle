import {
  err,
  makeAppError,
  ok,
  type BotDifficulty,
  type PlayerColor,
  type Result,
} from '../../packages/contracts/src/index.ts';
import type {BotMoveChoice, BotPlaystyle, PositionEvaluation} from '../../packages/core/src/index.ts';
import type {DrawOfferVerdict, GameReviewReport} from '../../packages/core/src/review.ts';
import type {BotWorkerRequest, BotWorkerResponse} from '../workers/botWorker.ts';

type PlayWorkerPayload =
  | {
      readonly type: 'choose_bot';
      readonly fen: string;
      readonly difficulty: BotDifficulty;
      readonly botProfileId?: string;
      readonly targetElo?: number;
      readonly playstyle?: BotPlaystyle;
      readonly seed: number;
      readonly historyPgn?: string;
    }
  | {
      readonly type: 'suggest_hint';
      readonly fen: string;
      readonly historyPgn?: string;
    };

interface PendingPlayRequest {
  readonly requestId: number;
  readonly expectedFen: string;
  readonly resolve: (result: Result<BotMoveChoice | null>) => void;
}

interface PendingEvalRequest {
  readonly requestId: number;
  readonly expectedFen: string;
  readonly resolve: (result: Result<PositionEvaluation | null>) => void;
}

interface PendingDrawRequest {
  readonly requestId: number;
  readonly expectedFen: string;
  readonly resolve: (result: Result<DrawOfferVerdict | null>) => void;
}

interface PendingReviewRequest {
  readonly requestId: number;
  readonly onProgress?: (done: number, total: number) => void;
  readonly resolve: (result: Result<GameReviewReport | null>) => void;
}

/**
 * Off-thread chess engine client wrapping typed module Web Workers.
 * Uses separate worker lanes for active play vs. long-running review/eval
 * so cancelling a review or requesting a live eval never interrupts moves.
 */
export class BotWorkerClient {
  private playWorker: Worker | null = null;
  private reviewWorker: Worker | null = null;
  private evalWorker: Worker | null = null;

  private nextRequestId = 1;
  private activePlay: PendingPlayRequest | null = null;
  private activeEval: PendingEvalRequest | null = null;
  private activeDraw: PendingDrawRequest | null = null;
  private activeReview: PendingReviewRequest | null = null;
  private disposed = false;

  private createWorker(): Worker {
    return new Worker(new URL('../workers/botWorker.ts', import.meta.url), {
      type: 'module',
    });
  }

  private ensurePlayWorker(): Worker {
    if (this.playWorker) {
      return this.playWorker;
    }
    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<BotWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'result') {
        const pending = this.activePlay;
        if (!pending || msg.requestId !== pending.requestId || msg.fen !== pending.expectedFen) {
          return;
        }
        this.activePlay = null;
        pending.resolve(ok(msg.choice));
      } else if (msg.type === 'draw_result') {
        const pending = this.activeDraw;
        if (!pending || msg.requestId !== pending.requestId || msg.fen !== pending.expectedFen) {
          return;
        }
        this.activeDraw = null;
        pending.resolve(ok(msg.verdict));
      } else if (msg.type === 'error') {
        if (this.activePlay && msg.requestId === this.activePlay.requestId) {
          const pending = this.activePlay;
          this.activePlay = null;
          pending.resolve(err(msg.error));
        } else if (this.activeDraw && msg.requestId === this.activeDraw.requestId) {
          const pending = this.activeDraw;
          this.activeDraw = null;
          pending.resolve(err(msg.error));
        }
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      const pPlay = this.activePlay;
      const pDraw = this.activeDraw;
      this.activePlay = null;
      this.activeDraw = null;
      this.resetPlayWorker();
      const errorObj = makeAppError(
        'UNKNOWN_ERROR',
        'Chess engine worker crashed while thinking.',
        true,
        event.message || 'Worker error',
      );
      if (pPlay) pPlay.resolve(err(errorObj));
      if (pDraw) pDraw.resolve(err(errorObj));
    };
    worker.onmessageerror = () => {
      const pPlay = this.activePlay;
      const pDraw = this.activeDraw;
      this.activePlay = null;
      this.activeDraw = null;
      this.resetPlayWorker();
      const errorObj = makeAppError(
        'UNKNOWN_ERROR',
        'Chess engine worker returned an unreadable message.',
        true,
      );
      if (pPlay) pPlay.resolve(err(errorObj));
      if (pDraw) pDraw.resolve(err(errorObj));
    };
    this.playWorker = worker;
    return worker;
  }

  private ensureEvalWorker(): Worker {
    if (this.evalWorker) {
      return this.evalWorker;
    }
    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<BotWorkerResponse>) => {
      const msg = event.data;
      const pending = this.activeEval;
      if (!pending || msg.requestId !== pending.requestId) {
        return;
      }
      if (msg.type === 'eval_result' && msg.fen === pending.expectedFen) {
        this.activeEval = null;
        pending.resolve(ok(msg.evaluation));
      } else if (msg.type === 'error') {
        this.activeEval = null;
        pending.resolve(err(msg.error));
      }
    };
    worker.onerror = () => {
      const pending = this.activeEval;
      this.activeEval = null;
      this.resetEvalWorker();
      if (pending) {
        pending.resolve(err(makeAppError('UNKNOWN_ERROR', 'Eval worker crashed.', true)));
      }
    };
    this.evalWorker = worker;
    return worker;
  }

  private ensureReviewWorker(): Worker {
    if (this.reviewWorker) {
      return this.reviewWorker;
    }
    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<BotWorkerResponse>) => {
      const msg = event.data;
      const pending = this.activeReview;
      if (!pending || msg.requestId !== pending.requestId) {
        return;
      }
      if (msg.type === 'review_progress') {
        pending.onProgress?.(msg.done, msg.total);
      } else if (msg.type === 'review_result') {
        this.activeReview = null;
        pending.resolve(ok(msg.report));
      } else if (msg.type === 'error') {
        this.activeReview = null;
        pending.resolve(err(msg.error));
      }
    };
    worker.onerror = (event: ErrorEvent) => {
      const pending = this.activeReview;
      this.activeReview = null;
      this.resetReviewWorker();
      if (pending) {
        pending.resolve(
          err(
            makeAppError(
              'UNKNOWN_ERROR',
              'Game review worker crashed.',
              true,
              event.message || 'Worker error',
            ),
          ),
        );
      }
    };
    this.reviewWorker = worker;
    return worker;
  }

  private resetPlayWorker(): void {
    if (this.playWorker) {
      this.playWorker.terminate();
      this.playWorker = null;
    }
  }

  private resetEvalWorker(): void {
    if (this.evalWorker) {
      this.evalWorker.terminate();
      this.evalWorker = null;
    }
  }

  private resetReviewWorker(): void {
    if (this.reviewWorker) {
      this.reviewWorker.terminate();
      this.reviewWorker = null;
    }
  }

  private dispatchPlay(payload: PlayWorkerPayload): Promise<Result<BotMoveChoice | null>> {
    if (this.disposed) {
      return Promise.resolve(
        err(makeAppError('UNKNOWN_ERROR', 'Engine worker has already been disposed.', false)),
      );
    }
    this.cancel();

    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise((resolve) => {
      let worker: Worker;
      try {
        worker = this.ensurePlayWorker();
      } catch (cause) {
        resolve(
          err(
            makeAppError(
              'UNKNOWN_ERROR',
              'Could not start chess engine worker in this browser.',
              false,
              cause instanceof Error ? cause.message : String(cause),
            ),
          ),
        );
        return;
      }
      this.activePlay = {requestId, expectedFen: payload.fen, resolve};
      worker.postMessage({...payload, requestId} as BotWorkerRequest);
    });
  }

  requestBotMove(
    fen: string,
    difficulty: BotDifficulty,
    seed: number,
    historyPgn?: string,
    profileSpec?: {
      readonly botProfileId?: string;
      readonly targetElo?: number;
      readonly playstyle?: BotPlaystyle;
    },
  ): Promise<Result<BotMoveChoice | null>> {
    return this.dispatchPlay({
      type: 'choose_bot',
      fen,
      difficulty,
      ...(profileSpec?.botProfileId ? {botProfileId: profileSpec.botProfileId} : {}),
      ...(profileSpec?.targetElo != null ? {targetElo: profileSpec.targetElo} : {}),
      ...(profileSpec?.playstyle ? {playstyle: profileSpec.playstyle} : {}),
      seed,
      ...(historyPgn ? {historyPgn} : {}),
    });
  }

  requestHintMove(fen: string, historyPgn?: string): Promise<Result<BotMoveChoice | null>> {
    return this.dispatchPlay({
      type: 'suggest_hint',
      fen,
      ...(historyPgn ? {historyPgn} : {}),
    });
  }

  requestDrawVerdict(
    fen: string,
    historyPgn: string,
    botColor: PlayerColor,
  ): Promise<Result<DrawOfferVerdict | null>> {
    if (this.disposed) {
      return Promise.resolve(
        err(makeAppError('UNKNOWN_ERROR', 'Engine worker has already been disposed.', false)),
      );
    }
    if (this.activeDraw) {
      const prev = this.activeDraw;
      this.activeDraw = null;
      prev.resolve(ok(null));
    }
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise((resolve) => {
      let worker: Worker;
      try {
        worker = this.ensurePlayWorker();
      } catch {
        resolve(err(makeAppError('UNKNOWN_ERROR', 'Could not start engine worker.', false)));
        return;
      }
      this.activeDraw = {requestId, expectedFen: fen, resolve};
      worker.postMessage({
        type: 'evaluate_draw',
        requestId,
        fen,
        historyPgn,
        botColor,
      } satisfies BotWorkerRequest);
    });
  }

  requestPositionEval(
    fen: string,
    historyPgn?: string,
  ): Promise<Result<PositionEvaluation | null>> {
    if (this.disposed) {
      return Promise.resolve(ok(null));
    }
    this.cancelEval();
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise((resolve) => {
      let worker: Worker;
      try {
        worker = this.ensureEvalWorker();
      } catch {
        resolve(err(makeAppError('UNKNOWN_ERROR', 'Eval worker unavailable.', false)));
        return;
      }
      this.activeEval = {requestId, expectedFen: fen, resolve};
      worker.postMessage({
        type: 'evaluate_position',
        requestId,
        fen,
        ...(historyPgn ? {historyPgn} : {}),
      } satisfies BotWorkerRequest);
    });
  }

  requestGameReview(
    pgn: string,
    onProgress?: (done: number, total: number) => void,
    maxPlies = 140,
  ): Promise<Result<GameReviewReport | null>> {
    if (this.disposed) {
      return Promise.resolve(ok(null));
    }
    this.cancelReview();
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;

    return new Promise((resolve) => {
      let worker: Worker;
      try {
        worker = this.ensureReviewWorker();
      } catch {
        resolve(
          err(makeAppError('UNKNOWN_ERROR', 'Could not start game review worker.', false)),
        );
        return;
      }
      this.activeReview = {requestId, onProgress, resolve};
      worker.postMessage({
        type: 'review_game',
        requestId,
        pgn,
        maxPlies,
      } satisfies BotWorkerRequest);
    });
  }

  cancel(): void {
    if (this.activePlay) {
      const pending = this.activePlay;
      this.activePlay = null;
      this.nextRequestId += 1;
      pending.resolve(ok(null));
      this.resetPlayWorker();
    }
    if (this.activeDraw) {
      const pending = this.activeDraw;
      this.activeDraw = null;
      pending.resolve(ok(null));
    }
  }

  cancelEval(): void {
    if (this.activeEval) {
      const pending = this.activeEval;
      this.activeEval = null;
      this.nextRequestId += 1;
      pending.resolve(ok(null));
      this.resetEvalWorker();
    }
  }

  cancelReview(): void {
    if (this.activeReview) {
      const pending = this.activeReview;
      this.activeReview = null;
      this.nextRequestId += 1;
      pending.resolve(ok(null));
      this.resetReviewWorker();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    this.cancelEval();
    this.cancelReview();
  }
}
