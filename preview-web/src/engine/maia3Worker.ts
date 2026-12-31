/// <reference lib="webworker" />
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import { Maia3, type MoveCandidate, type MoveWdl } from 'maia3-js/web';

export type Maia3WorkerInbound =
  | {
      type: 'load';
      id: number;
      modelUrl: string;
      expectedBytes: number;
      expectedSha256: string;
      customBytes?: ArrayBuffer;
      wasmPaths?: string;
    }
  | {
      type: 'predict';
      id: number;
      fen: string;
      priorFens?: string[];
      priorMoves?: string[];
      baseFen?: string;
      selfElo: number;
      oppoElo: number;
      temperature?: number;
      topK?: number;
    }
  | {
      type: 'close';
      id: number;
    };

export type Maia3WorkerOutbound =
  | {
      type: 'progress';
      id: number;
      phase: 'fetching' | 'verifying' | 'initializing';
      loaded: number;
      total: number;
      message: string;
    }
  | {
      type: 'loaded';
      id: number;
      bytes: number;
      sha256: string;
      variant: '5m';
    }
  | {
      type: 'prediction';
      id: number;
      bestMoveUci: string;
      winProbability: number;
      wdl: MoveWdl;
      candidates: MoveCandidate[];
    }
  | {
      type: 'closed';
      id: number;
    }
  | {
      type: 'error';
      id: number;
      code: string;
      message: string;
    };

let maiaInstance: Maia3 | null = null;
let loadedSha256: string | null = null;
let loadedBytes = 0;

function post(msg: Maia3WorkerOutbound): void {
  self.postMessage(msg);
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!self.crypto?.subtle) {
    throw new Error('Web Crypto SHA-256 verification is unavailable in this browser context.');
  }
  const digest = await self.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchModelBytesWithProgress(
  id: number,
  url: string,
  expectedBytes: number
): Promise<ArrayBuffer> {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Failed to fetch Maia-3 model (${res.status} ${res.statusText}).`);
  }
  const headerLen = Number(res.headers.get('content-length') ?? 0);
  const total = headerLen > 0 ? headerLen : expectedBytes;

  if (!res.body) {
    const buf = await res.arrayBuffer();
    post({
      type: 'progress',
      id,
      phase: 'fetching',
      loaded: buf.byteLength,
      total: buf.byteLength,
      message: 'Model downloaded',
    });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmit = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const now = performance.now();
        if (now - lastEmit >= 80 || loaded >= total) {
          lastEmit = now;
          post({
            type: 'progress',
            id,
            phase: 'fetching',
            loaded,
            total,
            message: `Loading local Maia-3 weights (${Math.round((loaded / Math.max(1, total)) * 100)}%)`,
          });
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged.buffer;
}

function clampMaiaElo(raw: number): number {
  return Math.max(600, Math.min(2600, Math.round(raw)));
}

function validateLegalMoveUci(fen: string, uci: string): boolean {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return false;
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = (uci[4] || undefined) as PieceSymbol | undefined;
    const moved = chess.move({ from, to, promotion });
    return Boolean(moved);
  } catch {
    return false;
  }
}

self.onmessage = async (ev: MessageEvent<Maia3WorkerInbound>) => {
  const msg = ev.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'close') {
    try {
      if (maiaInstance) {
        await maiaInstance.close();
        maiaInstance = null;
      }
      loadedSha256 = null;
      loadedBytes = 0;
      post({ type: 'closed', id: msg.id });
    } catch (err) {
      post({
        type: 'error',
        id: msg.id,
        code: 'CLOSE_FAILED',
        message: err instanceof Error ? err.message : 'Failed closing Maia-3 session.',
      });
    }
    return;
  }

  if (msg.type === 'load') {
    try {
      if (
        maiaInstance &&
        !msg.customBytes &&
        loadedSha256 === msg.expectedSha256.toLowerCase() &&
        loadedBytes === msg.expectedBytes
      ) {
        post({
          type: 'loaded',
          id: msg.id,
          bytes: loadedBytes,
          sha256: loadedSha256,
          variant: '5m',
        });
        return;
      }

      if (maiaInstance) {
        await maiaInstance.close();
        maiaInstance = null;
        loadedSha256 = null;
        loadedBytes = 0;
      }

      const bytes = msg.customBytes
        ? msg.customBytes
        : await fetchModelBytesWithProgress(msg.id, msg.modelUrl, msg.expectedBytes);

      if (bytes.byteLength !== msg.expectedBytes) {
        throw new Error(
          `Integrity check failed: expected ${msg.expectedBytes.toLocaleString()} bytes, received ${bytes.byteLength.toLocaleString()} bytes.`
        );
      }

      post({
        type: 'progress',
        id: msg.id,
        phase: 'verifying',
        loaded: bytes.byteLength,
        total: msg.expectedBytes,
        message: 'Verifying SHA-256 checksum...',
      });

      const actualSha = await computeSha256Hex(bytes);
      const expectedSha = msg.expectedSha256.trim().toLowerCase();
      if (!expectedSha || actualSha !== expectedSha) {
        throw new Error(
          `Integrity check failed: SHA-256 mismatch (got ${actualSha.slice(0, 12)}..., expected ${expectedSha.slice(0, 12)}...).`
        );
      }

      post({
        type: 'progress',
        id: msg.id,
        phase: 'initializing',
        loaded: bytes.byteLength,
        total: msg.expectedBytes,
        message: 'Initializing ONNX Runtime Web (single-threaded WASM)...',
      });

      const wasmBase = msg.wasmPaths ?? '/models/ort/';
      const wasmBinaryUrl = wasmBase.endsWith('.wasm')
        ? wasmBase
        : `${wasmBase.replace(/\/?$/, '/')}ort-wasm-simd-threaded.jsep.wasm`;

      const nextInstance = new Maia3({
        variant: '5m',
        modelBytes: bytes,
        executionProviders: ['wasm'],
        numThreads: 1,
        simd: true,
        proxy: false,
        wasmPaths: { wasm: wasmBinaryUrl } as unknown as string,
        temperature: 0,
        topK: 5,
      });

      await nextInstance.load();
      maiaInstance = nextInstance;
      loadedSha256 = actualSha;
      loadedBytes = bytes.byteLength;

      post({
        type: 'loaded',
        id: msg.id,
        bytes: loadedBytes,
        sha256: loadedSha256,
        variant: '5m',
      });
    } catch (err) {
      post({
        type: 'error',
        id: msg.id,
        code: 'LOAD_FAILED',
        message: err instanceof Error ? err.message : 'Failed loading Maia-3 neural model.',
      });
    }
    return;
  }

  if (msg.type === 'predict') {
    try {
      if (!maiaInstance || !maiaInstance.isLoaded()) {
        throw new Error('Maia-3 model is not loaded yet.');
      }

      const selfElo = clampMaiaElo(msg.selfElo);
      const oppoElo = clampMaiaElo(msg.oppoElo);

      // maia3-js throws if both priorFens and priorMoves are supplied.
      const input = msg.priorMoves && msg.priorMoves.length > 0
        ? {
            fen: msg.fen,
            priorMoves: msg.priorMoves,
            ...(msg.baseFen ? { baseFen: msg.baseFen } : {}),
            selfElo,
            oppoElo,
            temperature: msg.temperature ?? 0,
            topK: msg.topK ?? 5,
          }
        : msg.priorFens && msg.priorFens.length > 0
        ? {
            fen: msg.fen,
            priorFens: msg.priorFens,
            selfElo,
            oppoElo,
            temperature: msg.temperature ?? 0,
            topK: msg.topK ?? 5,
          }
        : {
            fen: msg.fen,
            selfElo,
            oppoElo,
            temperature: msg.temperature ?? 0,
            topK: msg.topK ?? 5,
          };

      const result = await maiaInstance.predict(input);

      if (!validateLegalMoveUci(msg.fen, result.bestMove)) {
        const fallbackCandidate = result.candidates.find((c) => validateLegalMoveUci(msg.fen, c.uci));
        if (!fallbackCandidate) {
          throw new Error(`Maia-3 returned an illegal move (${result.bestMove}).`);
        }
        post({
          type: 'prediction',
          id: msg.id,
          bestMoveUci: fallbackCandidate.uci,
          winProbability: result.winProbability,
          wdl: result.wdl,
          candidates: result.candidates,
        });
        return;
      }

      post({
        type: 'prediction',
        id: msg.id,
        bestMoveUci: result.bestMove,
        winProbability: result.winProbability,
        wdl: result.wdl,
        candidates: result.candidates,
      });
    } catch (err) {
      post({
        type: 'error',
        id: msg.id,
        code: 'PREDICT_FAILED',
        message: err instanceof Error ? err.message : 'Maia-3 failed to evaluate this position.',
      });
    }
  }
};
