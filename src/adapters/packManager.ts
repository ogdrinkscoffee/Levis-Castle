import {
  err,
  makeAppError,
  ok,
  type PackId,
  type PackManifestEntry,
  type PackRuntimeState,
  type Result,
} from '../../packages/contracts/src/index.ts';

export const PACK_CACHE_NAME = 'levis-rook-packs-v1';
export const DEFAULT_MAIA2_MODEL_PATH = '/engines/maia-2/model.onnx';
const PACK_META_STORAGE_KEY = 'levis_rook_pack_meta_v1';
const MIN_PERSIST_HEADROOM_BYTES = 16 * 1024 * 1024;
const ESTIMATED_MAIA2_ONNX_BYTES = 23 * 1024 * 1024;
const MAX_LOCAL_ONNX_BYTES = 150 * 1024 * 1024;

export const PACK_MANIFEST: readonly PackManifestEntry[] = [
  {
    id: 'stockfish-19-lite',
    name: 'Stockfish 19 Lite',
    version: '19.0.2 (sf_19)',
    license: 'GPL-3.0',
    sourceUrl: 'https://github.com/nmrugg/stockfish.js',
    totalBytes: 1_874_331,
    description: 'Single-thread UCI WASM engine (1320–3190 Elo + Max)',
    availability: 'bundled_fetch',
    assets: [
      {
        path: '/engines/stockfish-19/stockfish-19-lite-single.js',
        sha256: '2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c',
        bytes: 28_360,
        contentType: 'application/javascript',
      },
      {
        path: '/engines/stockfish-19/stockfish-19-lite-single.wasm',
        sha256: 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de',
        bytes: 1_845_971,
        contentType: 'application/wasm',
      },
    ],
  },
  {
    id: 'maia-2-blitz',
    name: 'Maia-2 Blitz',
    version: 'MIT ONNX',
    license: 'MIT',
    sourceUrl: 'https://github.com/CSSLab/maia2',
    totalBytes: 0,
    description: 'Human-like rating-conditioned ONNX model (auto-load or local .onnx import)',
    availability: 'auto_or_import',
    assets: [],
  },
];

interface StoredPackMeta {
  readonly id: PackId;
  readonly version: string;
  readonly installedBytes: number;
  readonly verifiedAtMs: number;
  readonly customFileName?: string | null;
  readonly customSha256?: string | null;
}

export interface StorageEstimateSummary {
  readonly supported: boolean;
  readonly usageBytes: number;
  readonly quotaBytes: number;
  readonly availableBytes: number;
}

function defaultStateFor(id: PackId): PackRuntimeState {
  return {
    id,
    status: 'not_installed',
    progressPct: 0,
    installedBytes: 0,
    verifiedAtMs: null,
    version: null,
    customFileName: null,
    storageMode: null,
    errorMessage: null,
  };
}

function buildCacheRequestKey(packId: PackId, assetName: string): string {
  return `${window.location.origin}/__pack_cache__/${packId}/${assetName}`;
}

function resolvePublicAssetUrl(path: string): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

export function resolveMaia2ModelSource():
  | {readonly url: string; readonly label: string; readonly expectedSha256: string | null}
  | {readonly error: string} {
  const envUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_MAIA2_MODEL_URL === 'string'
      ? import.meta.env.VITE_MAIA2_MODEL_URL.trim()
      : '';
  const envSha =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_MAIA2_MODEL_SHA256 === 'string'
      ? import.meta.env.VITE_MAIA2_MODEL_SHA256.trim().toLowerCase()
      : '';
  const expectedSha256 = /^[0-9a-f]{64}$/.test(envSha) ? envSha : null;

  if (!envUrl) {
    return {
      url: resolvePublicAssetUrl(DEFAULT_MAIA2_MODEL_PATH),
      label: 'model.onnx',
      expectedSha256,
    };
  }

  if (envUrl.startsWith('/')) {
    if (envUrl.startsWith('//')) {
      return {error: 'Invalid VITE_MAIA2_MODEL_URL: protocol-relative URLs are blocked.'};
    }
    const fileLabel = envUrl.split('/').pop() || 'model.onnx';
    return {url: resolvePublicAssetUrl(envUrl), label: fileLabel, expectedSha256};
  }

  try {
    const parsed = new URL(envUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {error: `Unsupported Maia-2 model URL protocol (${parsed.protocol}).`};
    }
    const fileLabel = parsed.pathname.split('/').pop() || 'model.onnx';
    return {url: parsed.toString(), label: fileLabel, expectedSha256};
  } catch {
    return {error: 'Invalid VITE_MAIA2_MODEL_URL setting.'};
  }
}

function looksLikeHtmlDocument(bytes: Uint8Array): boolean {
  const sample = bytes.subarray(0, Math.min(64, bytes.byteLength));
  let idx = 0;
  while (idx < sample.length && (sample[idx] === 32 || sample[idx] === 9 || sample[idx] === 10 || sample[idx] === 13)) {
    idx += 1;
  }
  return idx < sample.length && sample[idx] === 60; // '<'
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw makeAppError(
      'PACK_INTEGRITY_ERROR',
      'Web Crypto SHA-256 verification is unavailable in this browser context.',
      false,
    );
  }
  const digest = await subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function readStoredMetaMap(): Partial<Record<PackId, StoredPackMeta>> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(PACK_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Partial<Record<PackId, StoredPackMeta>>;
  } catch (cause) {
    console.warn('Pack metadata read failed; resetting cached metadata.', cause);
    return {};
  }
}

function writeStoredMetaMap(map: Partial<Record<PackId, StoredPackMeta>>): Result<void> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return err(makeAppError('STORAGE_QUOTA_EXCEEDED', 'Local storage unavailable.', false));
  }
  try {
    window.localStorage.setItem(PACK_META_STORAGE_KEY, JSON.stringify(map));
    return ok(undefined);
  } catch (cause) {
    return err(
      makeAppError(
        'STORAGE_QUOTA_EXCEEDED',
        'Could not save pack metadata to browser storage.',
        false,
        cause instanceof Error ? cause.message : String(cause),
      ),
    );
  }
}

export async function getStorageEstimate(): Promise<StorageEstimateSummary> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
    };
  }
  try {
    const est = await navigator.storage.estimate();
    const usageBytes = typeof est.usage === 'number' ? est.usage : 0;
    const quotaBytes = typeof est.quota === 'number' ? est.quota : 0;
    return {
      supported: true,
      usageBytes,
      quotaBytes,
      availableBytes: Math.max(0, quotaBytes - usageBytes),
    };
  } catch (cause) {
    console.warn('navigator.storage.estimate failed.', cause);
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      availableBytes: 0,
    };
  }
}

export class OfflinePackManager {
  private states: Record<PackId, PackRuntimeState> = {
    'stockfish-19-lite': defaultStateFor('stockfish-19-lite'),
    'maia-2-blitz': defaultStateFor('maia-2-blitz'),
  };
  private readonly listeners = new Set<() => void>();
  private readonly abortControllers = new Map<PackId, AbortController>();
  private readonly inFlightActivations = new Map<PackId, Promise<Result<PackRuntimeState>>>();
  private readonly memoryAssets = new Map<
    PackId,
    Map<string, {readonly contentType: string; readonly bytes: Uint8Array; readonly sha256: string}>
  >();

  constructor() {
    this.syncStatesFromMetaSync();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private setPackState(id: PackId, next: PackRuntimeState): void {
    this.states = {
      ...this.states,
      [id]: next,
    };
    this.emit();
  }

  getManifest(): readonly PackManifestEntry[] {
    return PACK_MANIFEST;
  }

  getState(id: PackId): PackRuntimeState {
    return this.states[id];
  }

  getAllStates(): Readonly<Record<PackId, PackRuntimeState>> {
    return this.states;
  }

  private syncStatesFromMetaSync(): void {
    const meta = readStoredMetaMap();
    const next: Record<PackId, PackRuntimeState> = {
      'stockfish-19-lite': defaultStateFor('stockfish-19-lite'),
      'maia-2-blitz': defaultStateFor('maia-2-blitz'),
    };
    for (const entry of PACK_MANIFEST) {
      const m = meta[entry.id];
      if (m && m.verifiedAtMs > 0 && m.installedBytes > 0) {
        next[entry.id] = {
          id: entry.id,
          status: 'installed',
          progressPct: 100,
          installedBytes: m.installedBytes,
          verifiedAtMs: m.verifiedAtMs,
          version: m.version,
          customFileName: m.customFileName ?? null,
          storageMode: 'cache',
          errorMessage: null,
        };
      }
    }
    this.states = next;
  }

  /**
   * Reconciles local metadata with actual Cache API entries on boot.
   * If a cached binary is missing or unreadable, resets pack state fail-closed.
   */
  async hydrate(): Promise<void> {
    if (typeof window === 'undefined' || typeof caches === 'undefined') {
      return;
    }
    const meta = readStoredMetaMap();
    let changed = false;
    try {
      const cache = await caches.open(PACK_CACHE_NAME);
      for (const entry of PACK_MANIFEST) {
        const stored = meta[entry.id];
        if (!stored) {
          continue;
        }
        if (entry.id === 'stockfish-19-lite') {
          const allPresent = await Promise.all(
            entry.assets.map(async (asset: {readonly path: string}) => {
              const filename = asset.path.split('/').pop() ?? asset.path;
              const hit = await cache.match(buildCacheRequestKey(entry.id, filename));
              return Boolean(hit);
            }),
          );
          if (allPresent.some((present: boolean) => !present)) {
            delete meta[entry.id];
            changed = true;
            if (!this.memoryAssets.has(entry.id)) {
              this.setPackState(entry.id, defaultStateFor(entry.id));
            }
          }
        } else if (entry.id === 'maia-2-blitz') {
          const hit = await cache.match(buildCacheRequestKey('maia-2-blitz', 'model.onnx'));
          if (!hit) {
            delete meta[entry.id];
            changed = true;
            if (!this.memoryAssets.has('maia-2-blitz')) {
              this.setPackState('maia-2-blitz', defaultStateFor('maia-2-blitz'));
            }
          }
        }
      }
      if (changed) {
        writeStoredMetaMap(meta);
      }
    } catch (cause) {
      console.warn('Cache API hydration failed; keeping session state.', cause);
    }
  }

  cancelInstall(id: PackId): void {
    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
      this.abortControllers.delete(id);
    }
  }

  /**
   * Deduplicated entry point to ensure Stockfish 19 Lite is downloaded, SHA-256 verified,
   * and ready either in persistent Cache API or verified session memory.
   */
  async ensureStockfishActive(): Promise<Result<PackRuntimeState>> {
    const existingState = this.states['stockfish-19-lite'];
    if (existingState.status === 'installed') {
      if (this.memoryAssets.has('stockfish-19-lite')) {
        return ok(existingState);
      }
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(PACK_CACHE_NAME);
          const entry = PACK_MANIFEST.find((item) => item.id === 'stockfish-19-lite')!;
          const hits = await Promise.all(
            entry.assets.map((asset) => {
              const filename = asset.path.split('/').pop() ?? asset.path;
              return cache.match(buildCacheRequestKey('stockfish-19-lite', filename));
            }),
          );
          if (hits.every(Boolean)) {
            return ok(existingState);
          }
        } catch (cause) {
          console.warn('Cache check failed before Stockfish activation; re-verifying:', cause);
        }
      }
    }

    const inFlight = this.inFlightActivations.get('stockfish-19-lite');
    if (inFlight) {
      return inFlight;
    }

    const task = this.installPack('stockfish-19-lite').finally(() => {
      if (this.inFlightActivations.get('stockfish-19-lite') === task) {
        this.inFlightActivations.delete('stockfish-19-lite');
      }
    });
    this.inFlightActivations.set('stockfish-19-lite', task);
    return task;
  }

  /**
   * Deduplicated entry point to lazily fetch, SHA-256 verify, and cache the default
   * MIT Maia-2 .onnx model from /engines/maia-2/model.onnx or VITE_MAIA2_MODEL_URL.
   */
  async ensureMaia2Active(): Promise<Result<PackRuntimeState>> {
    const existingState = this.states['maia-2-blitz'];
    if (existingState.status === 'installed') {
      if (this.memoryAssets.has('maia-2-blitz')) {
        return ok(existingState);
      }
      if (typeof caches !== 'undefined') {
        try {
          const cache = await caches.open(PACK_CACHE_NAME);
          const hit = await cache.match(buildCacheRequestKey('maia-2-blitz', 'model.onnx'));
          if (hit) {
            return ok(existingState);
          }
        } catch (cause) {
          console.warn('Cache check failed before Maia-2 activation; re-fetching:', cause);
        }
      }
    }

    const inFlight = this.inFlightActivations.get('maia-2-blitz');
    if (inFlight) {
      return inFlight;
    }

    const task = this.fetchDefaultMaia2Onnx().finally(() => {
      if (this.inFlightActivations.get('maia-2-blitz') === task) {
        this.inFlightActivations.delete('maia-2-blitz');
      }
    });
    this.inFlightActivations.set('maia-2-blitz', task);
    return task;
  }

  private async fetchDefaultMaia2Onnx(): Promise<Result<PackRuntimeState>> {
    const id: PackId = 'maia-2-blitz';
    if (typeof window === 'undefined') {
      return err(makeAppError('ENGINE_NOT_INSTALLED', 'Browser runtime unavailable.', false));
    }
    const source = resolveMaia2ModelSource();
    if ('error' in source) {
      const appErr = makeAppError('VALIDATION_ERROR', source.error, false);
      this.setPackState(id, {
        ...defaultStateFor(id),
        status: 'error',
        errorMessage: appErr.message,
      });
      return err(appErr);
    }

    this.cancelInstall(id);
    const controller = new AbortController();
    this.abortControllers.set(id, controller);

    const storage = await getStorageEstimate();
    const canPersistToCache =
      typeof caches !== 'undefined' &&
      (!storage.supported ||
        storage.quotaBytes === 0 ||
        storage.availableBytes >= ESTIMATED_MAIA2_ONNX_BYTES + MIN_PERSIST_HEADROOM_BYTES);

    this.setPackState(id, {
      id,
      status: 'downloading',
      progressPct: 2,
      installedBytes: 0,
      verifiedAtMs: null,
      version: 'MIT ONNX',
      customFileName: source.label,
      storageMode: canPersistToCache ? 'cache' : 'memory',
      errorMessage: null,
    });

    try {
      const response = await fetch(source.url, {
        credentials: 'same-origin',
        signal: controller.signal,
      });
      if (!response.ok) {
        const msg =
          response.status === 404
            ? `Maia-2 default model not found at ${DEFAULT_MAIA2_MODEL_PATH}. Import a MIT .onnx file or set VITE_MAIA2_MODEL_URL.`
            : `Could not download Maia-2 model (HTTP ${response.status}).`;
        throw makeAppError('ENGINE_NOT_INSTALLED', msg, true);
      }

      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (
        contentType.includes('text/html') ||
        contentType.includes('application/xhtml') ||
        contentType.includes('text/plain')
      ) {
        throw makeAppError(
          'ENGINE_NOT_INSTALLED',
          `Maia-2 default model is not bundled at ${DEFAULT_MAIA2_MODEL_PATH}. Import a MIT .onnx file in Offline Packs.`,
          false,
        );
      }

      const declaredLengthHeader = response.headers.get('content-length');
      const declaredLength = declaredLengthHeader ? Number.parseInt(declaredLengthHeader, 10) : NaN;
      const expectedTotal =
        Number.isFinite(declaredLength) && declaredLength > 0
          ? declaredLength
          : ESTIMATED_MAIA2_ONNX_BYTES;

      if (Number.isFinite(declaredLength) && declaredLength > MAX_LOCAL_ONNX_BYTES) {
        throw makeAppError(
          'VALIDATION_ERROR',
          `Remote Maia-2 model exceeds ${Math.round(MAX_LOCAL_ONNX_BYTES / (1024 * 1024))} MB limit.`,
          false,
        );
      }

      let modelBytes: Uint8Array;
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;

        while (true) {
          const {done, value} = await reader.read();
          if (done) break;
          if (!value) continue;
          received += value.byteLength;
          if (received > MAX_LOCAL_ONNX_BYTES) {
            await reader.cancel();
            throw makeAppError(
              'PACK_INTEGRITY_ERROR',
              'Maia-2 model exceeded maximum supported byte size.',
              false,
            );
          }
          if (chunks.length === 0 && looksLikeHtmlDocument(value)) {
            await reader.cancel();
            throw makeAppError(
              'ENGINE_NOT_INSTALLED',
              `Maia-2 default model is not bundled at ${DEFAULT_MAIA2_MODEL_PATH}. Import a MIT .onnx file in Offline Packs.`,
              false,
            );
          }
          chunks.push(value);
          const pct = Math.min(92, Math.max(4, Math.round((received / expectedTotal) * 90)));
          this.setPackState(id, {
            id,
            status: 'downloading',
            progressPct: pct,
            installedBytes: received,
            verifiedAtMs: null,
            version: 'MIT ONNX',
            customFileName: source.label,
            storageMode: canPersistToCache ? 'cache' : 'memory',
            errorMessage: null,
          });
        }

        modelBytes = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          modelBytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const ab = await response.arrayBuffer();
        modelBytes = new Uint8Array(ab);
      }

      if (modelBytes.byteLength < 1024 || looksLikeHtmlDocument(modelBytes)) {
        throw makeAppError(
          'ENGINE_NOT_INSTALLED',
          `Maia-2 default model is missing or invalid at ${DEFAULT_MAIA2_MODEL_PATH}. Import a MIT .onnx file in Offline Packs.`,
          false,
        );
      }

      this.setPackState(id, {
        id,
        status: 'verifying',
        progressPct: 95,
        installedBytes: modelBytes.byteLength,
        verifiedAtMs: null,
        version: 'MIT ONNX',
        customFileName: source.label,
        storageMode: canPersistToCache ? 'cache' : 'memory',
        errorMessage: null,
      });

      const hashCopy = new Uint8Array(modelBytes.byteLength);
      hashCopy.set(modelBytes);
      const actualSha256 = await computeSha256Hex(hashCopy.buffer);
      if (source.expectedSha256 && actualSha256 !== source.expectedSha256) {
        throw makeAppError(
          'PACK_INTEGRITY_ERROR',
          'Maia-2 model failed SHA-256 verification and was purged.',
          false,
        );
      }

      let storedMode: 'cache' | 'memory' = 'memory';
      if (typeof caches !== 'undefined' && canPersistToCache) {
        try {
          const cacheCopy = new Uint8Array(modelBytes.byteLength);
          cacheCopy.set(modelBytes);
          const cache = await caches.open(PACK_CACHE_NAME);
          const cacheResp = new Response(cacheCopy.buffer, {
            status: 200,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(modelBytes.byteLength),
            },
          });
          await cache.put(buildCacheRequestKey(id, 'model.onnx'), cacheResp);
          const meta = readStoredMetaMap();
          meta[id] = {
            id,
            version: 'MIT ONNX',
            installedBytes: modelBytes.byteLength,
            verifiedAtMs: Date.now(),
            customFileName: source.label,
            customSha256: actualSha256,
          };
          const saved = writeStoredMetaMap(meta);
          if (saved.ok) {
            storedMode = 'cache';
          }
        } catch (cause) {
          console.warn('Cache write failed for Maia-2; keeping verified session memory fallback.', cause);
          await this.purgeCacheOnly(id);
        }
      }

      if (storedMode === 'memory') {
        const assetMap = new Map<
          string,
          {readonly contentType: string; readonly bytes: Uint8Array; readonly sha256: string}
        >();
        assetMap.set('model.onnx', {
          contentType: 'application/octet-stream',
          bytes: modelBytes,
          sha256: actualSha256,
        });
        this.memoryAssets.set(id, assetMap);
      } else {
        this.memoryAssets.delete(id);
      }

      const installedState: PackRuntimeState = {
        id,
        status: 'installed',
        progressPct: 100,
        installedBytes: modelBytes.byteLength,
        verifiedAtMs: Date.now(),
        version: 'MIT ONNX',
        customFileName: source.label,
        storageMode: storedMode,
        errorMessage: null,
      };
      this.abortControllers.delete(id);
      this.setPackState(id, installedState);
      return ok(installedState);
    } catch (cause) {
      this.abortControllers.delete(id);
      await this.purgePackStorage(id);
      const isAbort = cause instanceof DOMException && cause.name === 'AbortError';
      if (isAbort) {
        const cancelled = defaultStateFor(id);
        this.setPackState(id, cancelled);
        return err(makeAppError('ABORTED', 'Maia-2 model download cancelled.', true));
      }
      const appErr =
        cause && typeof cause === 'object' && 'code' in cause && 'message' in cause
          ? (cause as ReturnType<typeof makeAppError>)
          : makeAppError(
              'NETWORK_ERROR',
              cause instanceof Error ? cause.message : 'Failed to load Maia-2 ONNX model.',
              true,
            );
      this.setPackState(id, {
        ...defaultStateFor(id),
        status: 'error',
        errorMessage: appErr.message,
      });
      return err(appErr);
    }
  }

  async installPack(id: PackId): Promise<Result<PackRuntimeState>> {
    const entry = PACK_MANIFEST.find((item) => item.id === id);
    if (!entry) {
      return err(makeAppError('VALIDATION_ERROR', `Unknown pack: ${id}`, false));
    }
    if (id === 'maia-2-blitz') {
      return this.ensureMaia2Active();
    }
    if (typeof window === 'undefined') {
      const msg = 'Browser environment unavailable.';
      this.setPackState(id, {
        ...defaultStateFor(id),
        status: 'error',
        errorMessage: msg,
      });
      return err(makeAppError('UNKNOWN_ERROR', msg, false));
    }

    this.cancelInstall(id);
    const controller = new AbortController();
    this.abortControllers.set(id, controller);

    const storage = await getStorageEstimate();
    const canPersistToCache =
      typeof caches !== 'undefined' &&
      (!storage.supported ||
        storage.quotaBytes === 0 ||
        storage.availableBytes >= entry.totalBytes + MIN_PERSIST_HEADROOM_BYTES);

    this.setPackState(id, {
      id,
      status: 'downloading',
      progressPct: 1,
      installedBytes: 0,
      verifiedAtMs: null,
      version: entry.version,
      storageMode: canPersistToCache ? 'cache' : 'memory',
      errorMessage: null,
    });

    const fetchedAssets: Array<{
      readonly filename: string;
      readonly contentType: string;
      readonly sha256: string;
      readonly bytes: Uint8Array;
    }> = [];

    let downloadedTotal = 0;

    try {
      for (const asset of entry.assets) {
        const url = resolvePublicAssetUrl(asset.path);
        const response = await fetch(url, {
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) {
          throw makeAppError(
            'NETWORK_ERROR',
            `Could not download ${asset.path} (HTTP ${response.status}).`,
            true,
          );
        }

        let assetBytes: Uint8Array;
        if (response.body) {
          const reader = response.body.getReader();
          const chunks: Uint8Array[] = [];
          let received = 0;
          const maxAllowed = asset.bytes * 2 + 65_536;

          while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            if (!value) continue;
            received += value.byteLength;
            if (received > maxAllowed) {
              await reader.cancel();
              throw makeAppError(
                'PACK_INTEGRITY_ERROR',
                `Asset ${asset.path} exceeded expected download size.`,
                false,
              );
            }
            chunks.push(value);
            downloadedTotal += value.byteLength;
            const pct = Math.min(92, Math.max(2, Math.round((downloadedTotal / entry.totalBytes) * 90)));
            this.setPackState(id, {
              id,
              status: 'downloading',
              progressPct: pct,
              installedBytes: downloadedTotal,
              verifiedAtMs: null,
              version: entry.version,
              storageMode: canPersistToCache ? 'cache' : 'memory',
              errorMessage: null,
            });
          }

          assetBytes = new Uint8Array(received);
          let offset = 0;
          for (const chunk of chunks) {
            assetBytes.set(chunk, offset);
            offset += chunk.byteLength;
          }
        } else {
          const ab = await response.arrayBuffer();
          assetBytes = new Uint8Array(ab);
          downloadedTotal += assetBytes.byteLength;
        }

        this.setPackState(id, {
          id,
          status: 'verifying',
          progressPct: 95,
          installedBytes: downloadedTotal,
          verifiedAtMs: null,
          version: entry.version,
          storageMode: canPersistToCache ? 'cache' : 'memory',
          errorMessage: null,
        });

        if (assetBytes.byteLength !== asset.bytes) {
          throw makeAppError(
            'PACK_INTEGRITY_ERROR',
            `Byte size check failed for ${asset.path}.`,
            false,
          );
        }

        const copy = new Uint8Array(assetBytes.byteLength);
        copy.set(assetBytes);
        const actualHash = await computeSha256Hex(copy.buffer);
        if (actualHash !== asset.sha256) {
          throw makeAppError(
            'PACK_INTEGRITY_ERROR',
            `SHA-256 verification failed for ${asset.path}. Partial files removed.`,
            false,
          );
        }

        const filename = asset.path.split('/').pop() ?? asset.path;
        fetchedAssets.push({
          filename,
          contentType: asset.contentType,
          sha256: actualHash,
          bytes: assetBytes,
        });
      }

      let storedMode: 'cache' | 'memory' = 'memory';
      const verifiedAtMs = Date.now();

      if (typeof caches !== 'undefined' && canPersistToCache) {
        try {
          const cache = await caches.open(PACK_CACHE_NAME);
          for (const item of fetchedAssets) {
            const bufferCopy = new Uint8Array(item.bytes.byteLength);
            bufferCopy.set(item.bytes);
            const cacheResp = new Response(bufferCopy.buffer, {
              status: 200,
              headers: {
                'Content-Type': item.contentType,
                'Content-Length': String(item.bytes.byteLength),
              },
            });
            await cache.put(buildCacheRequestKey(id, item.filename), cacheResp);
          }
          const meta = readStoredMetaMap();
          meta[id] = {
            id,
            version: entry.version,
            installedBytes: entry.totalBytes,
            verifiedAtMs,
          };
          const metaSave = writeStoredMetaMap(meta);
          if (metaSave.ok) {
            storedMode = 'cache';
          }
        } catch (cause) {
          console.warn(`Cache persistence unavailable for ${id}; keeping verified session memory.`, cause);
          await this.purgeCacheOnly(id);
        }
      }

      if (storedMode === 'memory') {
        const assetMap = new Map<
          string,
          {readonly contentType: string; readonly bytes: Uint8Array; readonly sha256: string}
        >();
        for (const item of fetchedAssets) {
          assetMap.set(item.filename, {
            contentType: item.contentType,
            bytes: item.bytes,
            sha256: item.sha256,
          });
        }
        this.memoryAssets.set(id, assetMap);
      } else {
        this.memoryAssets.delete(id);
      }

      const installedState: PackRuntimeState = {
        id,
        status: 'installed',
        progressPct: 100,
        installedBytes: entry.totalBytes,
        verifiedAtMs,
        version: entry.version,
        storageMode: storedMode,
        errorMessage: null,
      };
      this.abortControllers.delete(id);
      this.setPackState(id, installedState);
      return ok(installedState);
    } catch (cause) {
      this.abortControllers.delete(id);
      await this.purgePackStorage(id);
      const isAbort = cause instanceof DOMException && cause.name === 'AbortError';
      if (isAbort) {
        const cancelled = defaultStateFor(id);
        this.setPackState(id, cancelled);
        return err(makeAppError('ABORTED', `${entry.name} download cancelled.`, true));
      }
      const appErr =
        cause && typeof cause === 'object' && 'code' in cause && 'message' in cause
          ? (cause as ReturnType<typeof makeAppError>)
          : makeAppError(
              'UNKNOWN_ERROR',
              cause instanceof Error ? cause.message : `Failed to install ${entry.name}.`,
              true,
            );
      this.setPackState(id, {
        ...defaultStateFor(id),
        status: 'error',
        errorMessage: appErr.message,
      });
      return err(appErr);
    }
  }

  async importLocalOnnxPack(file: File): Promise<Result<PackRuntimeState>> {
    const id: PackId = 'maia-2-blitz';
    if (typeof window === 'undefined') {
      return err(makeAppError('STORAGE_QUOTA_EXCEEDED', 'Browser environment unavailable.', false));
    }
    const lowerName = file.name.trim().toLowerCase();
    if (!lowerName.endsWith('.onnx')) {
      return err(
        makeAppError('VALIDATION_ERROR', 'Choose a .onnx model file for Maia-2.', false),
      );
    }
    if (file.size < 1024 || file.size > MAX_LOCAL_ONNX_BYTES) {
      return err(
        makeAppError(
          'VALIDATION_ERROR',
          `Model size must be between 1 KB and ${Math.round(MAX_LOCAL_ONNX_BYTES / (1024 * 1024))} MB.`,
          false,
        ),
      );
    }

    const storage = await getStorageEstimate();
    const canPersistToCache =
      typeof caches !== 'undefined' &&
      (!storage.supported ||
        storage.quotaBytes === 0 ||
        storage.availableBytes >= file.size + MIN_PERSIST_HEADROOM_BYTES);

    this.setPackState(id, {
      id,
      status: 'verifying',
      progressPct: 60,
      installedBytes: file.size,
      verifiedAtMs: null,
      version: 'Local ONNX',
      customFileName: file.name,
      storageMode: canPersistToCache ? 'cache' : 'memory',
      errorMessage: null,
    });

    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      if (looksLikeHtmlDocument(bytes)) {
        throw makeAppError('VALIDATION_ERROR', 'Selected file appears to be HTML, not an ONNX model.', false);
      }
      const sha256 = await computeSha256Hex(ab);
      const verifiedAtMs = Date.now();
      let storedMode: 'cache' | 'memory' = 'memory';

      if (typeof caches !== 'undefined' && canPersistToCache) {
        try {
          const cache = await caches.open(PACK_CACHE_NAME);
          const cacheCopy = new Uint8Array(bytes.byteLength);
          cacheCopy.set(bytes);
          const resp = new Response(cacheCopy.buffer, {
            status: 200,
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(ab.byteLength),
            },
          });
          await cache.put(buildCacheRequestKey(id, 'model.onnx'), resp);

          const meta = readStoredMetaMap();
          meta[id] = {
            id,
            version: 'Local ONNX',
            installedBytes: ab.byteLength,
            verifiedAtMs,
            customFileName: file.name.slice(0, 80),
            customSha256: sha256,
          };
          const metaSave = writeStoredMetaMap(meta);
          if (metaSave.ok) {
            storedMode = 'cache';
          }
        } catch (cause) {
          console.warn('Cache write failed for local .onnx import; using verified session memory.', cause);
          await this.purgeCacheOnly(id);
        }
      }

      if (storedMode === 'memory') {
        const assetMap = new Map<
          string,
          {readonly contentType: string; readonly bytes: Uint8Array; readonly sha256: string}
        >();
        assetMap.set('model.onnx', {
          contentType: 'application/octet-stream',
          bytes,
          sha256,
        });
        this.memoryAssets.set(id, assetMap);
      } else {
        this.memoryAssets.delete(id);
      }

      const installed: PackRuntimeState = {
        id,
        status: 'installed',
        progressPct: 100,
        installedBytes: ab.byteLength,
        verifiedAtMs,
        version: 'Local ONNX',
        customFileName: file.name.slice(0, 80),
        storageMode: storedMode,
        errorMessage: null,
      };
      this.setPackState(id, installed);
      return ok(installed);
    } catch (cause) {
      await this.purgePackStorage(id);
      const msg = cause instanceof Error ? cause.message : 'Failed to store local ONNX file.';
      this.setPackState(id, {
        ...defaultStateFor(id),
        status: 'error',
        errorMessage: msg,
      });
      return err(makeAppError('PACK_INTEGRITY_ERROR', msg, false));
    }
  }

  private async purgeCacheOnly(id: PackId): Promise<void> {
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(PACK_CACHE_NAME);
        const entry = PACK_MANIFEST.find((item) => item.id === id);
        if (entry) {
          for (const asset of entry.assets) {
            const filename = asset.path.split('/').pop() ?? asset.path;
            await cache.delete(buildCacheRequestKey(id, filename));
          }
        }
        await cache.delete(buildCacheRequestKey(id, 'model.onnx'));
      } catch (cause) {
        console.warn(`Cache cleanup failed for pack ${id}:`, cause);
      }
    }
    const meta = readStoredMetaMap();
    if (meta[id]) {
      delete meta[id];
      writeStoredMetaMap(meta);
    }
  }

  private async purgePackStorage(id: PackId): Promise<void> {
    this.memoryAssets.delete(id);
    await this.purgeCacheOnly(id);
  }

  async deletePack(id: PackId): Promise<void> {
    this.cancelInstall(id);
    await this.purgePackStorage(id);
    this.setPackState(id, defaultStateFor(id));
  }

  async openVerifiedStockfishBlobs(): Promise<
    Result<{readonly jsUrl: string; readonly wasmUrl: string; readonly revoke: () => void}>
  > {
    const entry = PACK_MANIFEST.find((item) => item.id === 'stockfish-19-lite');
    if (!entry) {
      return err(makeAppError('ENGINE_NOT_INSTALLED', 'Stockfish 19 manifest missing.', false));
    }
    if (this.states['stockfish-19-lite'].status !== 'installed') {
      const activated = await this.ensureStockfishActive();
      if (!activated.ok) {
        return activated;
      }
    }

    const jsSpec = entry.assets[0];
    const wasmSpec = entry.assets[1];
    const jsName = jsSpec.path.split('/').pop() ?? jsSpec.path;
    const wasmName = wasmSpec.path.split('/').pop() ?? wasmSpec.path;

    try {
      let jsAb: ArrayBuffer | null = null;
      let wasmAb: ArrayBuffer | null = null;

      const memMap = this.memoryAssets.get('stockfish-19-lite');
      if (memMap) {
        const jsItem = memMap.get(jsName);
        const wasmItem = memMap.get(wasmName);
        if (jsItem && wasmItem) {
          const jsCopy = new Uint8Array(jsItem.bytes.byteLength);
          jsCopy.set(jsItem.bytes);
          const wasmCopy = new Uint8Array(wasmItem.bytes.byteLength);
          wasmCopy.set(wasmItem.bytes);
          jsAb = jsCopy.buffer;
          wasmAb = wasmCopy.buffer;
        }
      }

      if ((!jsAb || !wasmAb) && typeof caches !== 'undefined') {
        const cache = await caches.open(PACK_CACHE_NAME);
        const [jsResp, wasmResp] = await Promise.all([
          cache.match(buildCacheRequestKey('stockfish-19-lite', jsName)),
          cache.match(buildCacheRequestKey('stockfish-19-lite', wasmName)),
        ]);
        if (jsResp && wasmResp) {
          [jsAb, wasmAb] = await Promise.all([jsResp.arrayBuffer(), wasmResp.arrayBuffer()]);
        }
      }

      if (!jsAb || !wasmAb) {
        await this.deletePack('stockfish-19-lite');
        const reActivated = await this.ensureStockfishActive();
        if (!reActivated.ok) {
          return reActivated;
        }
        return this.openVerifiedStockfishBlobs();
      }

      const [jsHash, wasmHash] = await Promise.all([computeSha256Hex(jsAb), computeSha256Hex(wasmAb)]);
      if (jsHash !== jsSpec.sha256 || wasmHash !== wasmSpec.sha256) {
        await this.deletePack('stockfish-19-lite');
        return err(
          makeAppError(
            'PACK_INTEGRITY_ERROR',
            'Stockfish 19 files failed SHA-256 verification and were purged.',
            false,
          ),
        );
      }
      const jsUrl = URL.createObjectURL(new Blob([jsAb], {type: 'application/javascript'}));
      const wasmUrl = URL.createObjectURL(new Blob([wasmAb], {type: 'application/wasm'}));
      return ok({
        jsUrl,
        wasmUrl,
        revoke: () => {
          URL.revokeObjectURL(jsUrl);
          URL.revokeObjectURL(wasmUrl);
        },
      });
    } catch (cause) {
      return err(
        makeAppError(
          'PACK_INTEGRITY_ERROR',
          cause instanceof Error ? cause.message : 'Failed to open Stockfish 19 engine.',
          false,
        ),
      );
    }
  }

  async readVerifiedMaiaOnnxBuffer(): Promise<Result<ArrayBuffer>> {
    if (this.states['maia-2-blitz'].status !== 'installed') {
      const activated = await this.ensureMaia2Active();
      if (!activated.ok) {
        return activated;
      }
    }
    try {
      const memItem = this.memoryAssets.get('maia-2-blitz')?.get('model.onnx');
      if (memItem) {
        const copy = new Uint8Array(memItem.bytes.byteLength);
        copy.set(memItem.bytes);
        const hash = await computeSha256Hex(copy.buffer);
        if (hash !== memItem.sha256) {
          await this.deletePack('maia-2-blitz');
          return err(
            makeAppError(
              'PACK_INTEGRITY_ERROR',
              'Maia-2 ONNX buffer failed integrity check and was removed.',
              false,
            ),
          );
        }
        const out = new Uint8Array(memItem.bytes.byteLength);
        out.set(memItem.bytes);
        return ok(out.buffer);
      }

      if (typeof caches === 'undefined') {
        await this.deletePack('maia-2-blitz');
        return err(
          makeAppError(
            'ENGINE_NOT_INSTALLED',
            'Maia-2 ONNX model is unavailable. Import a MIT .onnx model in Offline Packs.',
            false,
          ),
        );
      }

      const cache = await caches.open(PACK_CACHE_NAME);
      const hit = await cache.match(buildCacheRequestKey('maia-2-blitz', 'model.onnx'));
      if (!hit) {
        await this.deletePack('maia-2-blitz');
        return err(makeAppError('ENGINE_NOT_INSTALLED', 'Maia-2 ONNX file missing from cache.', false));
      }
      const ab = await hit.arrayBuffer();
      const meta = readStoredMetaMap()['maia-2-blitz'];
      if (meta?.customSha256) {
        const hash = await computeSha256Hex(ab);
        if (hash !== meta.customSha256) {
          await this.deletePack('maia-2-blitz');
          return err(
            makeAppError(
              'PACK_INTEGRITY_ERROR',
              'Maia-2 ONNX file failed integrity check and was removed.',
              false,
            ),
          );
        }
      }
      return ok(ab);
    } catch (cause) {
      return err(
        makeAppError(
          'PACK_INTEGRITY_ERROR',
          cause instanceof Error ? cause.message : 'Could not read Maia-2 ONNX model.',
          false,
        ),
      );
    }
  }
}

export const packManager = new OfflinePackManager();
