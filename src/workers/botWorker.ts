import type {AppError, BotDifficulty, PlayerColor} from '../../packages/contracts/src/index.ts';
import {
  chooseBotMove,
  chooseBotMoveForProfile,
  evaluatePosition,
  suggestHintMove,
  type BotMoveChoice,
  type PositionEvaluation,
} from '../../packages/core/src/bot.ts';
import {
  resolveOpponentProfile,
  type BotPlaystyle,
} from '../../packages/core/src/botProfiles.ts';
import {
  evaluateDrawOffer,
  reviewGame,
  type DrawOfferVerdict,
  type GameReviewReport,
} from '../../packages/core/src/review.ts';

export type BotWorkerRequest =
  | {
      readonly type: 'choose_bot';
      readonly requestId: number;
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
      readonly requestId: number;
      readonly fen: string;
      readonly historyPgn?: string;
    }
  | {
      readonly type: 'evaluate_position';
      readonly requestId: number;
      readonly fen: string;
      readonly historyPgn?: string;
    }
  | {
      readonly type: 'evaluate_draw';
      readonly requestId: number;
      readonly fen: string;
      readonly historyPgn: string;
      readonly botColor: PlayerColor;
    }
  | {
      readonly type: 'review_game';
      readonly requestId: number;
      readonly pgn: string;
      readonly maxPlies?: number;
    };

export type BotWorkerResponse =
  | {
      readonly type: 'result';
      readonly requestId: number;
      readonly fen: string;
      readonly choice: BotMoveChoice | null;
    }
  | {
      readonly type: 'eval_result';
      readonly requestId: number;
      readonly fen: string;
      readonly evaluation: PositionEvaluation;
    }
  | {
      readonly type: 'draw_result';
      readonly requestId: number;
      readonly fen: string;
      readonly verdict: DrawOfferVerdict;
    }
  | {
      readonly type: 'review_progress';
      readonly requestId: number;
      readonly done: number;
      readonly total: number;
    }
  | {
      readonly type: 'review_result';
      readonly requestId: number;
      readonly report: GameReviewReport;
    }
  | {
      readonly type: 'error';
      readonly requestId: number;
      readonly fen: string;
      readonly error: AppError;
    };

self.onmessage = (event: MessageEvent<BotWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === 'choose_bot' || req.type === 'suggest_hint') {
      let choice: BotMoveChoice | null;
      if (req.type === 'choose_bot') {
        if (req.botProfileId || req.targetElo != null || req.playstyle) {
          const profile = resolveOpponentProfile({
            botProfileId: req.botProfileId,
            difficulty: req.difficulty,
            targetElo: req.targetElo,
            playstyle: req.playstyle,
          });
          choice = chooseBotMoveForProfile(req.fen, profile, req.seed, {
            historyPgn: req.historyPgn,
          });
        } else {
          choice = chooseBotMove(req.fen, req.difficulty, req.seed, {
            historyPgn: req.historyPgn,
          });
        }
      } else {
        choice = suggestHintMove(req.fen, {
          historyPgn: req.historyPgn,
        });
      }

      const response: BotWorkerResponse = {
        type: 'result',
        requestId: req.requestId,
        fen: req.fen,
        choice,
      };
      self.postMessage(response);
      return;
    }

    if (req.type === 'evaluate_position') {
      const evaluation = evaluatePosition(req.fen, {
        historyPgn: req.historyPgn,
      });
      const response: BotWorkerResponse = {
        type: 'eval_result',
        requestId: req.requestId,
        fen: req.fen,
        evaluation,
      };
      self.postMessage(response);
      return;
    }

    if (req.type === 'evaluate_draw') {
      const verdict = evaluateDrawOffer(req.fen, req.historyPgn, req.botColor);
      const response: BotWorkerResponse = {
        type: 'draw_result',
        requestId: req.requestId,
        fen: req.fen,
        verdict,
      };
      self.postMessage(response);
      return;
    }

    if (req.type === 'review_game') {
      const report = reviewGame(req.pgn, {
        maxPlies: req.maxPlies,
        onProgress: (done, total) => {
          const prog: BotWorkerResponse = {
            type: 'review_progress',
            requestId: req.requestId,
            done,
            total,
          };
          self.postMessage(prog);
        },
      });
      const response: BotWorkerResponse = {
        type: 'review_result',
        requestId: req.requestId,
        report,
      };
      self.postMessage(response);
      return;
    }
  } catch (cause) {
    const response: BotWorkerResponse = {
      type: 'error',
      requestId: req.requestId,
      fen: 'fen' in req ? req.fen : '',
      error: {
        code: 'UNKNOWN_ERROR',
        message: 'Chess engine failed while analyzing the position.',
        retryable: true,
        detail: cause instanceof Error ? cause.message : String(cause),
      },
    };
    self.postMessage(response);
  }
};
