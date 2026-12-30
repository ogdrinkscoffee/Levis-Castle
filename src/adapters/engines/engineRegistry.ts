import {
  err,
  makeAppError,
  ok,
  type EngineEvalRequest,
  type EngineEvalResult,
  type EngineKind,
  type EngineLifecycleState,
  type EngineMoveRequest,
  type EngineMoveResult,
  type EngineProvider,
  type Result,
} from '../../../packages/contracts/src/index.ts';
import {
  resolveOpponentProfile,
  type BotPlaystyle,
  type ExtendedBotProfile,
} from '../../../packages/core/src/index.ts';
import {BotWorkerClient} from '../botWorkerClient.ts';
import {packManager} from '../packManager.ts';
import {Maia2EngineClient} from './maia2Client.ts';
import {StockfishEngineClient} from './stockfishClient.ts';

export class PureTsEngineProvider implements EngineProvider {
  readonly kind = 'pure-ts' as const;
  readonly label = 'Pure-TS Engine';
  private readonly workerClient: BotWorkerClient;
  private readonly ownsClient: boolean;

  constructor(existingClient?: BotWorkerClient) {
    this.workerClient = existingClient ?? new BotWorkerClient();
    this.ownsClient = !existingClient;
  }

  getLifecycleState(): EngineLifecycleState {
    return 'ready';
  }

  async chooseMove(
    request: EngineMoveRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineMoveResult | null>> {
    if (signal?.aborted) {
      return err(makeAppError('ABORTED', 'Move search cancelled.', true));
    }
    const onAbort = () => this.workerClient.cancel();
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      const res = await this.workerClient.requestBotMove(
        request.fen,
        request.difficulty ?? 'casual',
        request.seed ?? Date.now(),
        request.historyPgn,
        {
          botProfileId: request.botProfileId ?? undefined,
          targetElo: request.targetElo ?? undefined,
          playstyle: request.playstyle as BotPlaystyle | undefined,
        },
      );
      if (!res.ok) return res;
      if (!res.value) return ok(null);
      const promo =
        res.value.promotion === 'q' ||
        res.value.promotion === 'r' ||
        res.value.promotion === 'b' ||
        res.value.promotion === 'n'
          ? res.value.promotion
          : undefined;
      return ok({
        uci: res.value.uci,
        san: res.value.san,
        from: res.value.from,
        to: res.value.to,
        ...(promo ? {promotion: promo} : {}),
        scoreCp: res.value.evaluation,
        mate: null,
        depth: res.value.completedDepth ?? 1,
        engineKind: 'pure-ts',
      });
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async evaluatePosition(
    request: EngineEvalRequest,
    signal?: AbortSignal,
  ): Promise<Result<EngineEvalResult>> {
    if (signal?.aborted) {
      return err(makeAppError('ABORTED', 'Evaluation cancelled.', true));
    }
    const onAbort = () => this.workerClient.cancelEval();
    signal?.addEventListener('abort', onAbort, {once: true});
    try {
      const res = await this.workerClient.requestPositionEval(request.fen, request.historyPgn);
      if (!res.ok) return res;
      const val = res.value;
      if (!val) {
        return err(makeAppError('ABORTED', 'Position evaluation cancelled.', true));
      }
      const bestUci = val.bestMove?.uci ?? null;
      const bestSan = val.bestMove?.san ?? bestUci;
      return ok({
        scoreCp: val.scoreCp,
        mate: val.mateIn,
        depth: val.completedDepth,
        bestMoveUci: bestUci,
        bestMoveSan: bestSan,
        lines: bestUci
          ? [
              {
                rank: 1,
                scoreCp: val.scoreCp,
                mate: val.mateIn,
                depth: val.completedDepth,
                uci: bestUci,
                san: bestSan ?? bestUci,
                pvUci: [bestUci],
                pvSan: [bestSan ?? bestUci],
              },
            ]
          : [],
        engineKind: 'pure-ts',
      });
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  dispose(): void {
    if (this.ownsClient) {
      this.workerClient.dispose();
    }
  }
}

export class EngineRegistry {
  readonly pureTs: PureTsEngineProvider;
  readonly stockfish: StockfishEngineClient;
  readonly maia2: Maia2EngineClient;

  constructor(botWorkerClient?: BotWorkerClient) {
    this.pureTs = new PureTsEngineProvider(botWorkerClient);
    this.stockfish = new StockfishEngineClient();
    this.maia2 = new Maia2EngineClient();
  }

  getProvider(kind: EngineKind): EngineProvider {
    switch (kind) {
      case 'stockfish-19':
        return this.stockfish;
      case 'maia-2':
        return this.maia2;
      default:
        return this.pureTs;
    }
  }

  isInstalled(kind: EngineKind): boolean {
    if (kind === 'pure-ts') return true;
    if (kind === 'stockfish-19') {
      return packManager.getState('stockfish-19-lite').status === 'installed';
    }
    return packManager.getState('maia-2-blitz').status === 'installed';
  }

  resolveProfileAndProvider(spec?: {
    readonly botProfileId?: string | null;
    readonly difficulty?: 'beginner' | 'casual' | 'club' | 'master' | null;
    readonly targetElo?: number | null;
    readonly playstyle?: BotPlaystyle | null;
    readonly engineKind?: EngineKind | null;
  }): {readonly profile: ExtendedBotProfile; readonly provider: EngineProvider; readonly installed: boolean} {
    const profile = resolveOpponentProfile({
      botProfileId: spec?.botProfileId,
      difficulty: spec?.difficulty,
      targetElo: spec?.targetElo,
      playstyle: spec?.playstyle,
    });
    const kind: EngineKind = spec?.engineKind ?? profile.engineKind ?? 'pure-ts';
    const provider = this.getProvider(kind);
    return {
      profile,
      provider,
      installed: this.isInstalled(kind),
    };
  }

  dispose(): void {
    this.pureTs.dispose();
    this.stockfish.dispose();
    this.maia2.dispose();
  }
}
