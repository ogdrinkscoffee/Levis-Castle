import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { MoveCandidate, MoveWdl } from 'maia3-js/web';
import { getMaia3PackStatus } from '../core/parlorData';
import type { Maia3WorkerInbound, Maia3WorkerOutbound } from './maia3Worker';

export type Maia3RuntimeStatus =
  | 'idle'
  | 'loading'
  | 'verifying'
  | 'initializing'
  | 'ready'
  | 'error';

export interface Maia3ProgressInfo {
  phase: 'fetching' | 'verifying' | 'initializing';
  loaded: number;
  total: number;
  percent: number;
  message: string;
}

export interface Maia3Snapshot {
  status: Maia3RuntimeStatus;
  progress: Maia3ProgressInfo | null;
  verifiedBytes: number | null;
  verifiedSha256: string | null;
  error: string | null;
}

export interface Maia3Prediction {
  bestMoveUci: string;
  winProbability: number;
  wdl: MoveWdl;
  candidates: MoveCandidate[];
}

export interface Maia3PredictRequest {
  fen: string;
  priorMoves?: string[];
  priorFens?: string[];
  baseFen?: string;
  selfElo: number;
  oppoElo?: number;
  temperature?: number;
  topK?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}

const DEFAULT_LOAD_TIMEOUT_MS = 90_000;
const DEFAULT_PREDICT_TIMEOUT_MS = 25_000;
const LOCAL_MODEL_URL = '/models/maia3_5m.onnx';
const LOCAL_ORT_WASM_PATH = '/models/ort/';

interface PendingRequest {
  resolve: (value: Maia3WorkerOutbound) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  onAbort?: () => void;
  signal?: AbortSignal;
}

function validateLegalMoveUci(fen: string, uci: string): boolean {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false;
  try {
    const c = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = (uci[4] || undefined) as PieceSymbol | undefined;
    return Boolean(c.move({ from, to, promotion }));
  } catch {
    return false;
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type Maia3WorkerRequest = DistributiveOmit<Maia3WorkerInbound, 'id'> & { id?: number };

export class Maia3WorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private listeners = new Set<(snap: Maia3Snapshot) => void>();
  private inFlightLoad: Promise<Maia3Snapshot> | null = null;
  private snapshot: Maia3Snapshot = {
    status: 'idle',
    progress: null,
    verifiedBytes: null,
    verifiedSha256: null,
    error: null,
  };

  getSnapshot(): Maia3Snapshot {
    return this.snapshot;
  }

  subscribe(listener: (snap: Maia3Snapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<Maia3Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./maia3Worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<Maia3WorkerOutbound>) => this.handleMessage(ev.data);
    w.onerror = (ev) => {
      const msg = ev.message || 'Maia-3 Web Worker crashed unexpectedly.';
      this.emit({ status: 'error', error: msg, progress: null });
      this.rejectAll(new Error(msg));
      this.dispose();
    };
    this.worker = w;
    return w;
  }

  private handleMessage(msg: Maia3WorkerOutbound): void {
    if (msg.type === 'progress') {
      const percent = msg.total > 0 ? Math.min(100, Math.round((msg.loaded / msg.total) * 100)) : 0;
      const status: Maia3RuntimeStatus =
        msg.phase === 'verifying'
          ? 'verifying'
          : msg.phase === 'initializing'
          ? 'initializing'
          : 'loading';
      this.emit({
        status,
        error: null,
        progress: {
          phase: msg.phase,
          loaded: msg.loaded,
          total: msg.total,
          percent,
          message: msg.message,
        },
      });
      return;
    }

    const req = this.pending.get(msg.id);
    if (!req) return;
    this.cleanupPending(msg.id);

    if (msg.type === 'error') {
      req.reject(new Error(msg.message));
      return;
    }
    req.resolve(msg);
  }

  private cleanupPending(id: number): void {
    const req = this.pending.get(id);
    if (!req) return;
    clearTimeout(req.timer);
    if (req.signal && req.onAbort) {
      req.signal.removeEventListener('abort', req.onAbort);
    }
    this.pending.delete(id);
  }

  private rejectAll(err: Error): void {
    for (const [id, req] of Array.from(this.pending.entries())) {
      this.cleanupPending(id);
      req.reject(err);
    }
  }

  private sendRequest(
    payload: Maia3WorkerRequest,
    timeoutMs: number,
    signal?: AbortSignal,
    transfer: Transferable[] = []
  ): Promise<Maia3WorkerOutbound> {
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Operation aborted', 'AbortError'));
    }
    const w = this.ensureWorker();
    const id = this.nextId++;

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.cleanupPending(id);
        reject(new Error('Maia-3 request timed out. Please retry or check Pack Manager.'));
      }, timeoutMs);

      const onAbort = signal
        ? () => {
            this.cleanupPending(id);
            reject(new DOMException('Operation aborted', 'AbortError'));
          }
        : undefined;

      if (signal && onAbort) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.pending.set(id, { resolve, reject, timer, onAbort, signal });
      const msg = { ...payload, id } as Maia3WorkerInbound;
      w.postMessage(msg, transfer);
    });
  }

  async ensureLoaded(opts?: { signal?: AbortSignal; customBytes?: ArrayBuffer }): Promise<Maia3Snapshot> {
    const pack = getMaia3PackStatus();
    if (!pack.enabled || !pack.sha256) {
      const errMsg = 'Maia-3 manifest is locked (missing verified SHA-256 checksum or license).';
      this.emit({ status: 'error', error: errMsg, progress: null });
      throw new Error(errMsg);
    }

    if (this.snapshot.status === 'ready' && !opts?.customBytes) {
      return this.snapshot;
    }
    if (this.inFlightLoad && !opts?.customBytes) {
      return this.inFlightLoad;
    }

    const run = async (): Promise<Maia3Snapshot> => {
      this.emit({
        status: 'loading',
        error: null,
        progress: {
          phase: 'fetching',
          loaded: 0,
          total: pack.expectedBytes,
          percent: 0,
          message: opts?.customBytes
            ? 'Inspecting selected .onnx file...'
            : 'Loading local Maia-3 weights...',
        },
      });

      try {
        const transfer = opts?.customBytes ? [opts.customBytes] : [];
        const reply = await this.sendRequest(
          {
            type: 'load',
            modelUrl: LOCAL_MODEL_URL,
            expectedBytes: pack.expectedBytes,
            expectedSha256: pack.sha256!,
            ...(opts?.customBytes ? { customBytes: opts.customBytes } : {}),
            wasmPaths: LOCAL_ORT_WASM_PATH,
          },
          DEFAULT_LOAD_TIMEOUT_MS,
          opts?.signal,
          transfer
        );
        if (reply.type !== 'loaded') {
          throw new Error('Unexpected response while initializing Maia-3.');
        }
        this.emit({
          status: 'ready',
          progress: null,
          verifiedBytes: reply.bytes,
          verifiedSha256: reply.sha256,
          error: null,
        });
        return this.snapshot;
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        if (isAbort) {
          this.dispose();
          this.emit({ status: 'idle', progress: null, error: null });
          throw err;
        }
        const message = err instanceof Error ? err.message : 'Failed to initialize Maia-3.';
        this.emit({ status: 'error', progress: null, error: message });
        throw err instanceof Error ? err : new Error(message);
      } finally {
        this.inFlightLoad = null;
      }
    };

    const promise = run();
    if (!opts?.customBytes) {
      this.inFlightLoad = promise;
    }
    return promise;
  }

  async verifyCustomFile(file: File, signal?: AbortSignal): Promise<Maia3Snapshot> {
    const pack = getMaia3PackStatus();
    if (!file.name.toLowerCase().endsWith('.onnx')) {
      const msg = 'Please select a valid .onnx model file.';
      this.emit({ status: 'error', error: msg });
      throw new Error(msg);
    }
    if (file.size !== pack.expectedBytes) {
      const msg = `File size mismatch: expected ${pack.expectedBytes.toLocaleString()} bytes, got ${file.size.toLocaleString()} bytes.`;
      this.emit({ status: 'error', error: msg });
      throw new Error(msg);
    }
    const bytes = await file.arrayBuffer();
    return this.ensureLoaded({ signal, customBytes: bytes });
  }

  async predictMove(req: Maia3PredictRequest): Promise<Maia3Prediction> {
    await this.ensureLoaded({ signal: req.signal });

    const reply = await this.sendRequest(
      {
        type: 'predict',
        fen: req.fen,
        priorMoves: req.priorMoves,
        priorFens: req.priorFens,
        baseFen: req.baseFen,
        selfElo: req.selfElo,
        oppoElo: req.oppoElo ?? req.selfElo,
        temperature: req.temperature ?? 0,
        topK: req.topK ?? 5,
      },
      req.timeoutMs ?? DEFAULT_PREDICT_TIMEOUT_MS,
      req.signal
    );

    if (reply.type !== 'prediction') {
      throw new Error('Unexpected Maia-3 worker response.');
    }
    if (!validateLegalMoveUci(req.fen, reply.bestMoveUci)) {
      throw new Error(`Maia-3 proposed an illegal move (${reply.bestMoveUci}).`);
    }
    return {
      bestMoveUci: reply.bestMoveUci,
      winProbability: reply.winProbability,
      wdl: reply.wdl,
      candidates: reply.candidates,
    };
  }

  cancelLoading(): void {
    this.dispose();
    this.emit({ status: 'idle', progress: null, error: null });
  }

  dispose(): void {
    this.inFlightLoad = null;
    this.rejectAll(new DOMException('Maia-3 worker terminated', 'AbortError'));
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

export const sharedMaia3 = new Maia3WorkerClient();
