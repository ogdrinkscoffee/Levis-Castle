/// <reference lib="webworker" />
import { Chess, type PieceSymbol, type Square } from 'chess.js';
import * as ort from 'onnxruntime-web';
import {
  NUM_MOVES,
  clamp,
  getMoveToIndex,
  mirrorMove,
  sampleIndex,
  softmax,
  tokenizeBoard,
  wdlFromValueLogits,
  winProbabilityFromWdl,
  type MoveCandidate,
  type MoveWdl,
} from 'maia3-js/web';

export type Maia3ModelSource = 'cache' | 'local' | 'cdn' | 'custom';

export type Maia3WorkerInbound =
  | {
      type: 'load';
      id: number;
      modelUrl: string;
      fallbackUrls?: string[];
      expectedBytes: number;
      expectedSha256: string;
      customBytes?: ArrayBuffer;
      wasmPaths?: string;
      cdnWasmUrl?: string;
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
      variant: '5m-fp16';
      source: Maia3ModelSource;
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

const CACHE_NAME = 'levis-castle-maia3-v2';
const MIN_VALID_MODEL_BYTES = 1_000_000;
const STARTPOS_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const DEFAULT_CDN_WASM_URL =
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.jsep.wasm';

let session: ort.InferenceSession | null = null;
let loadedSha256: string | null = null;
let loadedBytes = 0;
let loadedSource: Maia3ModelSource = 'local';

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

function isLikelyHtmlOrLfsPointer(bytes: ArrayBuffer): string | null {
  const headLen = Math.min(bytes.byteLength, 256);
  const head = new TextDecoder('utf-8', { fatal: false })
    .decode(new Uint8Array(bytes, 0, headLen))
    .trimStart()
    .toLowerCase();
  if (head.startsWith('<!doctype html') || head.startsWith('<html')) {
    return 'Received HTML page instead of binary ONNX weights.';
  }
  if (head.startsWith('version https://git-lfs')) {
    return 'Received a Git LFS pointer text file instead of binary ONNX weights.';
  }
  return null;
}

function assertValidModelBytes(bytes: ArrayBuffer, expectedBytes: number, sourceLabel: string): void {
  if (bytes.byteLength < MIN_VALID_MODEL_BYTES) {
    const snippetReason = isLikelyHtmlOrLfsPointer(bytes);
    if (snippetReason) {
      throw new Error(`${sourceLabel}: ${snippetReason}`);
    }
    throw new Error(
      `${sourceLabel}: File too small (${bytes.byteLength.toLocaleString()} bytes; minimum ${MIN_VALID_MODEL_BYTES.toLocaleString()} bytes).`
    );
  }
  if (bytes.byteLength !== expectedBytes) {
    const snippetReason = isLikelyHtmlOrLfsPointer(bytes);
    if (snippetReason) {
      throw new Error(`${sourceLabel}: ${snippetReason}`);
    }
    throw new Error(
      `${sourceLabel}: Byte count mismatch (expected ${expectedBytes.toLocaleString()}, got ${bytes.byteLength.toLocaleString()}).`
    );
  }
}

async function verifyBytesAndSha(
  id: number,
  bytes: ArrayBuffer,
  expectedBytes: number,
  expectedSha256: string,
  sourceLabel: string
): Promise<string> {
  assertValidModelBytes(bytes, expectedBytes, sourceLabel);
  post({
    type: 'progress',
    id,
    phase: 'verifying',
    loaded: bytes.byteLength,
    total: expectedBytes,
    message: 'Verifying Maia-3 model integrity...',
  });
  const actualSha = await computeSha256Hex(bytes);
  const expectedSha = expectedSha256.trim().toLowerCase();
  if (!expectedSha || actualSha !== expectedSha) {
    throw new Error(
      `${sourceLabel}: SHA-256 mismatch (got ${actualSha.slice(0, 12)}..., expected ${expectedSha.slice(0, 12)}...).`
    );
  }
  return actualSha;
}

async function openModelCache(): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined') return null;
    return await caches.open(CACHE_NAME);
  } catch (err) {
    console.warn('[maia3Worker] CacheStorage unavailable:', err);
    return null;
  }
}

function getCacheKeyUrl(expectedSha256: string): string {
  return `https://maia3.cache.local/maia3-5m.fp16-${expectedSha256.toLowerCase()}.onnx`;
}

async function readCachedModel(
  id: number,
  expectedBytes: number,
  expectedSha256: string
): Promise<{ bytes: ArrayBuffer; sha256: string } | null> {
  const cache = await openModelCache();
  if (!cache) return null;
  const key = getCacheKeyUrl(expectedSha256);
  try {
    const hit = await cache.match(key);
    if (!hit) return null;
    const buf = await hit.arrayBuffer();
    const sha256 = await verifyBytesAndSha(id, buf, expectedBytes, expectedSha256, 'CacheStorage');
    return { bytes: buf, sha256 };
  } catch (err) {
    console.warn('[maia3Worker] Cached model verification failed; evicting entry:', err);
    try {
      await cache.delete(key);
    } catch (deleteErr) {
      console.warn('[maia3Worker] Cache delete failed:', deleteErr);
    }
    return null;
  }
}

async function writeCachedModel(bytes: ArrayBuffer, expectedSha256: string): Promise<void> {
  const cache = await openModelCache();
  if (!cache) return;
  try {
    const copy = bytes.slice(0);
    await cache.put(
      getCacheKeyUrl(expectedSha256),
      new Response(copy, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(copy.byteLength),
        },
      })
    );
  } catch (err) {
    console.warn('[maia3Worker] Could not cache model weights:', err);
  }
}

async function fetchModelBytesWithProgress(
  id: number,
  url: string,
  expectedBytes: number,
  label: string,
  isRemote: boolean
): Promise<ArrayBuffer> {
  const res = await fetch(url, {
    credentials: isRemote ? 'omit' : 'same-origin',
    mode: isRemote ? 'cors' : 'same-origin',
  });
  if (!res.ok) {
    throw new Error(`${label}: HTTP ${res.status} ${res.statusText || 'request failed'}.`);
  }
  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/json')) {
    throw new Error(`${label}: Server returned ${contentType} instead of binary ONNX weights.`);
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
      total: Math.max(total, buf.byteLength),
      message: isRemote ? 'Downloaded Maia-3 neural network (100%)' : 'Loaded local Maia-3 weights',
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
          const pct = Math.min(100, Math.round((loaded / Math.max(1, total)) * 100));
          post({
            type: 'progress',
            id,
            phase: 'fetching',
            loaded,
            total,
            message: isRemote
              ? `Downloading Maia-3 neural network (${pct}%)...`
              : `Loading Maia-3 neural network (${pct}%)...`,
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

async function resolveWasmBinaryUrl(wasmBase: string, cdnFallbackUrl: string): Promise<string> {
  const localUrl = wasmBase.endsWith('.wasm')
    ? wasmBase
    : `${wasmBase.replace(/\/?$/, '/')}ort-wasm-simd-threaded.jsep.wasm`;

  if (/^https?:\/\//i.test(localUrl)) {
    return localUrl;
  }

  try {
    const res = await fetch(localUrl, { method: 'HEAD', credentials: 'same-origin' });
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (res.ok && !ct.includes('text/html')) {
      return localUrl;
    }
  } catch (err) {
    console.warn('[maia3Worker] Local ORT WASM check failed, using CDN fallback:', err);
  }

  return cdnFallbackUrl;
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
    return Boolean(chess.move({ from, to, promotion }));
  } catch (err) {
    console.warn('[maia3Worker] UCI legality check failed:', err);
    return false;
  }
}

function disposeTensorMap(map: Record<string, ort.Tensor | undefined> | null): void {
  if (!map) return;
  for (const tensor of Object.values(map)) {
    if (tensor && typeof tensor.dispose === 'function') {
      try {
        tensor.dispose();
      } catch (err) {
        console.warn('[maia3Worker] Failed to dispose tensor:', err);
      }
    }
  }
}

async function runFp16Inference(
  activeSession: ort.InferenceSession,
  fen: string,
  selfElo: number,
  oppoElo: number,
  temperature: number,
  topK: number
): Promise<{
  bestMoveUci: string;
  winProbability: number;
  wdl: MoveWdl;
  candidates: MoveCandidate[];
}> {
  const chess = new Chess(fen);
  const mirrored = chess.turn() === 'b';
  const tokens = tokenizeBoard(chess);
  if (tokens.length !== 64 * 12) {
    throw new Error(`Unexpected board token length: ${tokens.length}`);
  }

  const feeds: Record<string, ort.Tensor> = {
    tokens: new ort.Tensor('float32', tokens, [1, 64, 12]),
    elo_self: new ort.Tensor('float32', Float32Array.from([clamp(selfElo, 0, 5000)]), [1]),
    elo_oppo: new ort.Tensor('float32', Float32Array.from([clamp(oppoElo, 0, 5000)]), [1]),
  };

  let outputs: Record<string, ort.Tensor> | null = null;
  try {
    outputs = await activeSession.run(feeds);
    const moveTensor = outputs.logits_move;
    const valueTensor = outputs.logits_value;
    if (!moveTensor || !valueTensor) {
      throw new Error('Maia-3 model output is missing logits_move or logits_value.');
    }

    const moveLogits = moveTensor.data as Float32Array;
    const valueLogits = valueTensor.data as Float32Array;
    if (moveLogits.length < NUM_MOVES || valueLogits.length < 3) {
      throw new Error(
        `Maia-3 returned unexpected logit dimensions (${moveLogits.length}, ${valueLogits.length}).`
      );
    }

    const moveToIndex = getMoveToIndex();
    const legal = chess.moves({ verbose: true });
    const mask = new Uint8Array(NUM_MOVES);
    const legalEntries: Array<{ uci: string; index: number }> = [];
    for (const m of legal) {
      const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
      const lookup = mirrored ? mirrorMove(uci) : uci;
      const idx = moveToIndex.get(lookup);
      if (idx === undefined) continue;
      if (!Number.isFinite(moveLogits[idx])) {
        throw new Error(`Maia-3 returned a non-finite logit for move ${uci}.`);
      }
      mask[idx] = 1;
      legalEntries.push({ uci, index: idx });
    }
    if (legalEntries.length === 0) {
      throw new Error(`No legal moves available at FEN ${fen}.`);
    }

    const t = Math.max(temperature, 1e-9);
    const scale = temperature > 0 ? 1 / t : 1;
    const scaled = new Float64Array(NUM_MOVES);
    for (let i = 0; i < NUM_MOVES; i += 1) {
      scaled[i] = mask[i] ? moveLogits[i] * scale : -Infinity;
    }
    const probs = softmax(Array.from(scaled), mask);

    let bestMoveUci: string;
    if (temperature === 0) {
      let bestEntry = legalEntries[0];
      let bestScore = -Infinity;
      for (const entry of legalEntries) {
        const score = moveLogits[entry.index];
        if (score > bestScore) {
          bestScore = score;
          bestEntry = entry;
        }
      }
      bestMoveUci = bestEntry.uci;
    } else {
      const legalProbs = legalEntries.map((e) => probs[e.index]);
      const choice = sampleIndex(legalProbs, 1.0);
      bestMoveUci = legalEntries[choice]?.uci ?? legalEntries[0].uci;
    }

    const wdl = wdlFromValueLogits([valueLogits[0], valueLogits[1], valueLogits[2]]);
    const winProbability = winProbabilityFromWdl(wdl);

    const ranked = legalEntries
      .map((entry) => ({
        uci: entry.uci,
        probability: probs[entry.index],
        wdl,
        winProbability,
      }))
      .sort((a, b) => b.probability - a.probability);

    const candidates: MoveCandidate[] = ranked.slice(0, Math.max(1, topK));

    if (!validateLegalMoveUci(fen, bestMoveUci)) {
      const safeCandidate = candidates.find((c) => validateLegalMoveUci(fen, c.uci));
      if (!safeCandidate) {
        throw new Error(`Maia-3 returned an illegal move (${bestMoveUci}).`);
      }
      bestMoveUci = safeCandidate.uci;
    }

    return {
      bestMoveUci,
      winProbability,
      wdl,
      candidates,
    };
  } finally {
    disposeTensorMap(feeds);
    disposeTensorMap(outputs);
  }
}

async function warmupSession(activeSession: ort.InferenceSession): Promise<void> {
  const chess = new Chess(STARTPOS_FEN);
  const tokens = tokenizeBoard(chess);
  const feeds: Record<string, ort.Tensor> = {
    tokens: new ort.Tensor('float32', tokens, [1, 64, 12]),
    elo_self: new ort.Tensor('float32', Float32Array.from([1500]), [1]),
    elo_oppo: new ort.Tensor('float32', Float32Array.from([1500]), [1]),
  };
  let outputs: Record<string, ort.Tensor> | null = null;
  try {
    outputs = await activeSession.run(feeds);
  } finally {
    disposeTensorMap(feeds);
    disposeTensorMap(outputs);
  }
}

self.onmessage = async (ev: MessageEvent<Maia3WorkerInbound>) => {
  const msg = ev.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'close') {
    try {
      if (session) {
        await session.release();
        session = null;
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
        session &&
        !msg.customBytes &&
        loadedSha256 === msg.expectedSha256.toLowerCase() &&
        loadedBytes === msg.expectedBytes
      ) {
        post({
          type: 'loaded',
          id: msg.id,
          bytes: loadedBytes,
          sha256: loadedSha256,
          variant: '5m-fp16',
          source: loadedSource,
        });
        return;
      }

      if (session) {
        await session.release();
        session = null;
        loadedSha256 = null;
        loadedBytes = 0;
      }

      let verifiedBytes: ArrayBuffer | null = null;
      let actualSha = '';
      let source: Maia3ModelSource = 'local';
      const attemptErrors: string[] = [];

      if (msg.customBytes) {
        actualSha = await verifyBytesAndSha(
          msg.id,
          msg.customBytes,
          msg.expectedBytes,
          msg.expectedSha256,
          'Custom file'
        );
        verifiedBytes = msg.customBytes;
        source = 'custom';
      } else {
        // 1. Check CacheStorage first for instant zero-network repeat visits.
        const cached = await readCachedModel(msg.id, msg.expectedBytes, msg.expectedSha256);
        if (cached) {
          verifiedBytes = cached.bytes;
          actualSha = cached.sha256;
          source = 'cache';
        }

        // 2. Try local bundled fp16 model URL (respects BASE_URL).
        if (!verifiedBytes) {
          try {
            const localBuf = await fetchModelBytesWithProgress(
              msg.id,
              msg.modelUrl,
              msg.expectedBytes,
              'Local model',
              false
            );
            actualSha = await verifyBytesAndSha(
              msg.id,
              localBuf,
              msg.expectedBytes,
              msg.expectedSha256,
              'Local model'
            );
            verifiedBytes = localBuf;
            source = 'local';
            await writeCachedModel(localBuf, actualSha);
          } catch (err) {
            attemptErrors.push(err instanceof Error ? err.message : 'Local model unavailable');
          }
        }

        // 3. Try verified CORS-enabled Hugging Face HTTPS fallback URL(s).
        if (!verifiedBytes && msg.fallbackUrls && msg.fallbackUrls.length > 0) {
          for (const remoteUrl of msg.fallbackUrls) {
            try {
              const remoteBuf = await fetchModelBytesWithProgress(
                msg.id,
                remoteUrl,
                msg.expectedBytes,
                'Hugging Face CDN',
                true
              );
              actualSha = await verifyBytesAndSha(
                msg.id,
                remoteBuf,
                msg.expectedBytes,
                msg.expectedSha256,
                'Hugging Face CDN'
              );
              verifiedBytes = remoteBuf;
              source = 'cdn';
              await writeCachedModel(remoteBuf, actualSha);
              break;
            } catch (err) {
              attemptErrors.push(err instanceof Error ? err.message : 'Remote download failed');
            }
          }
        }
      }

      if (!verifiedBytes) {
        throw new Error(
          `Unable to load Maia-3 weights. ${attemptErrors.join(' | ') || 'No valid model source available.'}`
        );
      }

      post({
        type: 'progress',
        id: msg.id,
        phase: 'initializing',
        loaded: verifiedBytes.byteLength,
        total: msg.expectedBytes,
        message: 'Initializing Maia-3 WASM runtime...',
      });

      const wasmBase = msg.wasmPaths ?? '/models/ort/';
      const cdnWasmUrl = msg.cdnWasmUrl ?? DEFAULT_CDN_WASM_URL;
      const wasmBinaryUrl = await resolveWasmBinaryUrl(wasmBase, cdnWasmUrl);
      const isCrossOriginIsolated = self.crossOriginIsolated === true;

      ort.env.wasm.simd = true;
      ort.env.wasm.numThreads = isCrossOriginIsolated ? 1 : 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = { wasm: wasmBinaryUrl };

      // graphOptimizationLevel: 'basic' is required for fp16 cast boundaries across ORT versions.
      const nextSession = await ort.InferenceSession.create(new Uint8Array(verifiedBytes), {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'basic',
      });

      // Pre-warm WASM kernels in the background so the player's first move replies immediately.
      await warmupSession(nextSession);

      session = nextSession;
      loadedSha256 = actualSha;
      loadedBytes = verifiedBytes.byteLength;
      loadedSource = source;

      post({
        type: 'loaded',
        id: msg.id,
        bytes: loadedBytes,
        sha256: loadedSha256,
        variant: '5m-fp16',
        source,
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
      if (!session) {
        throw new Error('Maia-3 model is not loaded yet.');
      }

      const selfElo = clampMaiaElo(msg.selfElo);
      const oppoElo = clampMaiaElo(msg.oppoElo);
      const result = await runFp16Inference(
        session,
        msg.fen,
        selfElo,
        oppoElo,
        msg.temperature ?? 0,
        msg.topK ?? 5
      );

      post({
        type: 'prediction',
        id: msg.id,
        bestMoveUci: result.bestMoveUci,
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
