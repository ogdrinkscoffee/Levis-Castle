import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import type {AppError} from '../../packages/contracts/src/index.ts';
import {
  encodeMaia2BoardTensor,
  mapEloToMaia2Bin,
  selectLegalMaia2Moves,
} from '../../packages/core/src/maia2Codec.ts';

export type Maia2WorkerRequest =
  | {
      readonly type: 'init_model';
      readonly requestId: number;
      readonly modelBuffer: ArrayBuffer;
    }
  | {
      readonly type: 'predict';
      readonly requestId: number;
      readonly fen: string;
      readonly targetElo: number;
      readonly modelBuffer?: ArrayBuffer;
    }
  | {
      readonly type: 'dispose';
      readonly requestId: number;
    };

export interface Maia2CandidateMove {
  readonly uci: string;
  readonly san: string;
  readonly from: string;
  readonly to: string;
  readonly promotion?: 'q' | 'r' | 'b' | 'n';
  readonly prob: number;
}

export type Maia2WorkerResponse =
  | {
      readonly type: 'init_ok';
      readonly requestId: number;
      readonly inputNames: readonly string[];
      readonly outputNames: readonly string[];
    }
  | {
      readonly type: 'predict_ok';
      readonly requestId: number;
      readonly fen: string;
      readonly candidates: readonly Maia2CandidateMove[];
      readonly valueScoreCp: number | null;
    }
  | {
      readonly type: 'dispose_ok';
      readonly requestId: number;
    }
  | {
      readonly type: 'error';
      readonly requestId: number;
      readonly error: AppError;
    };

type OrtModule = typeof import('onnxruntime-web/wasm');
type OrtSession = Awaited<ReturnType<OrtModule['InferenceSession']['create']>>;
type OrtTensor = InstanceType<OrtModule['Tensor']>;

let ortRef: OrtModule | null = null;
let activeSession: OrtSession | null = null;

async function ensureOrt(): Promise<OrtModule> {
  if (ortRef) return ortRef;
  // Dynamically import onnxruntime-web strictly inside the dedicated Worker (split into ort-vendor chunk).
  // Force single-threaded execution so SharedArrayBuffer / COOP / COEP are never required.
  const ort = await import('onnxruntime-web/wasm');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = {
    wasm: ortWasmUrl,
    mjs: ortMjsUrl,
  };
  ortRef = ort;
  return ort;
}

async function releaseActiveSession(): Promise<void> {
  if (!activeSession) return;
  const session = activeSession;
  activeSession = null;
  try {
    await session.release();
  } catch (cause) {
    console.warn('Maia-2 ONNX session release failed:', cause);
  }
}

async function initSession(modelBuffer: ArrayBuffer): Promise<OrtSession> {
  const ort = await ensureOrt();
  await releaseActiveSession();
  const bytes = new Uint8Array(modelBuffer);
  activeSession = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  });
  return activeSession;
}

function disposeTensorMap(map: Record<string, {dispose?: () => void}> | null | undefined): void {
  if (!map) return;
  for (const tensor of Object.values(map)) {
    try {
      tensor?.dispose?.();
    } catch (cause) {
      console.warn('Maia-2 ONNX tensor dispose failed:', cause);
    }
  }
}

self.onmessage = (event: MessageEvent<Maia2WorkerRequest>) => {
  const req = event.data;
  void (async () => {
    try {
      if (req.type === 'dispose') {
        await releaseActiveSession();
        const resp: Maia2WorkerResponse = {
          type: 'dispose_ok',
          requestId: req.requestId,
        };
        self.postMessage(resp);
        return;
      }

      if (req.type === 'init_model') {
        const session = await initSession(req.modelBuffer);
        const resp: Maia2WorkerResponse = {
          type: 'init_ok',
          requestId: req.requestId,
          inputNames: [...session.inputNames],
          outputNames: [...session.outputNames],
        };
        self.postMessage(resp);
        return;
      }

      if (req.type === 'predict') {
        if (!activeSession && req.modelBuffer) {
          await initSession(req.modelBuffer);
        }
        if (!activeSession) {
          throw new Error('Maia-2 ONNX session is not initialized.');
        }

        const ort = await ensureOrt();
        const encoded = encodeMaia2BoardTensor(req.fen);
        if (encoded.legalMovePairs.length === 0) {
          const resp: Maia2WorkerResponse = {
            type: 'predict_ok',
            requestId: req.requestId,
            fen: req.fen,
            candidates: [],
            valueScoreCp: null,
          };
          self.postMessage(resp);
          return;
        }

        const bin = mapEloToMaia2Bin(req.targetElo);
        const feeds: Record<string, OrtTensor> = {};
        let outputs: Record<string, OrtTensor> | null = null;
        try {
          const inputNames = activeSession.inputNames;
          const boardInputName =
            inputNames.find((n) => n.toLowerCase().includes('board')) ?? inputNames[0];
          feeds[boardInputName] = new ort.Tensor('float32', encoded.data, [1, 18, 8, 8]);

          const eloSelfName = inputNames.find((n) => n.toLowerCase().includes('self')) ?? inputNames[1];
          const eloOppoName = inputNames.find((n) => n.toLowerCase().includes('oppo')) ?? inputNames[2];
          if (eloSelfName) {
            feeds[eloSelfName] = new ort.Tensor('int64', BigInt64Array.from([BigInt(bin)]), [1]);
          }
          if (eloOppoName && eloOppoName !== eloSelfName) {
            feeds[eloOppoName] = new ort.Tensor('int64', BigInt64Array.from([BigInt(bin)]), [1]);
          }

          outputs = (await activeSession.run(feeds)) as Record<string, OrtTensor>;
          const outputNames = activeSession.outputNames;
          const policyName =
            outputNames.find((n) => n.toLowerCase().includes('maia') || n.toLowerCase().includes('policy')) ??
            outputNames[0];
          const policyTensor = outputs[policyName];
          if (!policyTensor) {
            throw new Error('Maia-2 ONNX model produced no policy output tensor.');
          }
          const rawPolicy = policyTensor.data;
          const logits =
            rawPolicy instanceof Float32Array
              ? rawPolicy
              : Float32Array.from(Array.from(rawPolicy as ArrayLike<number>, Number));

          const ranked = selectLegalMaia2Moves(logits, encoded.legalMovePairs).slice(0, 5);

          const valueName = outputNames.find((n) => n.toLowerCase().includes('value'));
          let valueScoreCp: number | null = null;
          if (valueName && outputs[valueName]?.data && outputs[valueName].data.length > 0) {
            const valRaw = Number(outputs[valueName].data[0]);
            if (Number.isFinite(valRaw)) {
              // Convert side-to-move value logit/win prob to rough White-perspective cp
              const prob = valRaw >= 0 && valRaw <= 1 ? valRaw : 1 / (1 + Math.exp(-valRaw));
              const moverCp = Math.round(400 * Math.log(Math.max(0.01, prob) / Math.max(0.01, 1 - prob)));
              valueScoreCp = encoded.mirrored ? -moverCp : moverCp;
            }
          }

          const resp: Maia2WorkerResponse = {
            type: 'predict_ok',
            requestId: req.requestId,
            fen: req.fen,
            candidates: ranked.map((c) => {
              const promo =
                c.promotion === 'q' || c.promotion === 'r' || c.promotion === 'b' || c.promotion === 'n'
                  ? c.promotion
                  : undefined;
              return {
                uci: c.uci,
                san: c.san,
                from: c.from,
                to: c.to,
                ...(promo ? {promotion: promo} : {}),
                prob: c.prob,
              };
            }),
            valueScoreCp,
          };
          self.postMessage(resp);
        } finally {
          disposeTensorMap(feeds as Record<string, {dispose?: () => void}>);
          disposeTensorMap(outputs as Record<string, {dispose?: () => void}> | null);
        }
      }
    } catch (cause) {
      const resp: Maia2WorkerResponse = {
        type: 'error',
        requestId: req.requestId,
        error: {
          code: 'UNKNOWN_ERROR',
          message: 'Maia-2 ONNX inference failed.',
          retryable: false,
          detail: cause instanceof Error ? cause.message : String(cause),
        },
      };
      self.postMessage(resp);
    }
  })();
};
