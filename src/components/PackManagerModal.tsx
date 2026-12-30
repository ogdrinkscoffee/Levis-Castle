import {useEffect, useRef, useState} from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Scale,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {PackId, PackRuntimeState} from '../../packages/contracts/src/index.ts';
import type {StockfishCapabilities} from '../../packages/core/src/uci.ts';
import type {EngineRegistry} from '../adapters/engines/engineRegistry.ts';
import {
  getStorageEstimate,
  packManager,
  type StorageEstimateSummary,
} from '../adapters/packManager.ts';

export interface PackManagerModalProps {
  readonly open: boolean;
  readonly engineRegistry: EngineRegistry;
  readonly onClose: () => void;
  readonly onOpenLicenses: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function PackManagerModal({
  open,
  engineRegistry,
  onClose,
  onOpenLicenses,
}: PackManagerModalProps) {
  const manifest = packManager.getManifest();
  const [packStates, setPackStates] = useState<Readonly<Record<PackId, PackRuntimeState>>>(() =>
    packManager.getAllStates(),
  );
  const [storage, setStorage] = useState<StorageEstimateSummary | null>(null);
  const [sfCaps, setSfCaps] = useState<StockfishCapabilities | null>(() => {
    const caps = engineRegistry.stockfish.getCapabilities();
    return caps.uciOkReceived ? caps : null;
  });
  const [probingSf, setProbingSf] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setPackStates(packManager.getAllStates());
    void getStorageEstimate().then(setStorage);

    const unsubscribe = packManager.subscribe(() => {
      setPackStates(packManager.getAllStates());
      void getStorageEstimate().then(setStorage);
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unsubscribe();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleInstallStockfish() {
    setActionError(null);
    const res = await packManager.ensureStockfishActive();
    if (!res.ok) {
      setActionError(res.error.message);
      return;
    }
    setProbingSf(true);
    const readyRes = await engineRegistry.stockfish.ensureReady();
    setProbingSf(false);
    if (readyRes.ok) {
      setSfCaps(readyRes.value);
    } else {
      setActionError(readyRes.error.message);
    }
  }

  async function handleProbeStockfish() {
    setActionError(null);
    setProbingSf(true);
    const res = await engineRegistry.stockfish.ensureReady();
    setProbingSf(false);
    if (res.ok) {
      setSfCaps(res.value);
    } else {
      setActionError(res.error.message);
    }
  }

  async function handleDeletePack(id: PackId) {
    setActionError(null);
    if (id === 'stockfish-19-lite') {
      engineRegistry.stockfish.dispose();
      setSfCaps(null);
    } else {
      engineRegistry.maia2.dispose();
    }
    await packManager.deletePack(id);
  }

  async function handleAutoLoadMaia() {
    setActionError(null);
    const res = await packManager.ensureMaia2Active();
    if (!res.ok && res.error.code !== 'ABORTED') {
      setActionError(res.error.message);
    }
  }

  async function handleOnnxUpload(file: File | undefined) {
    if (!file) return;
    setActionError(null);
    const res = await packManager.importLocalOnnxPack(file);
    if (!res.ok) {
      setActionError(res.error.message);
    }
  }

  const sfState = packStates['stockfish-19-lite'];
  const maiaState = packStates['maia-2-blitz'];
  const sfSpec = manifest.find((m) => m.id === 'stockfish-19-lite')!;
  const maiaSpec = manifest.find((m) => m.id === 'maia-2-blitz')!;
  const maiaLoading =
    maiaState.status === 'downloading' ||
    maiaState.status === 'verifying' ||
    maiaState.status === 'installing';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Engine Packs"
      data-testid="pack-manager-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lr-pb-safe flex max-h-[calc(var(--vvh,100svh)-24px)] w-full max-w-[640px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
              Offline Engine Packs
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pack manager"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="lr-scroll space-y-4 overflow-y-auto px-5 py-4 text-xs">
          <p className="leading-relaxed text-[var(--color-ivory-muted)]">
            Stockfish 19 Lite (1.87 MB) activates automatically and verifies SHA-256 digests in
            browser Cache API storage. Maia-2 Blitz auto-loads{' '}
            <code className="font-mono-tabular">/engines/maia-2/model.onnx</code> (or a configured
            URL) and also accepts local MIT <code className="font-mono-tabular">.onnx</code> imports.
          </p>

          {actionError && (
            <div
              role="alert"
              className="rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-3 py-2 text-[var(--color-ivory)]"
            >
              {actionError}
            </div>
          )}

          {/* Stockfish 19 Lite Card */}
          <section
            data-testid="pack-card-stockfish"
            className="space-y-3 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--color-ivory)]">
                    {sfSpec.name}
                  </h3>
                  <span className="font-mono-tabular rounded border border-[var(--color-parlor-border-strong)] px-1.5 py-0.5 text-[10px] text-[var(--color-brass)]">
                    {sfSpec.license}
                  </span>
                  {sfState.status === 'installed' && (
                    <span
                      data-testid="sf19-verified-badge"
                      className="inline-flex items-center gap-1 rounded border border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 px-2 py-0.5 text-[10px] font-semibold text-[var(--color-emerald-accent)]"
                    >
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {sfState.storageMode === 'memory'
                        ? 'Active (Session Memory) · SHA-256 Verified'
                        : 'Installed · SHA-256 Verified'}
                    </span>
                  )}
                  {sfState.status === 'not_installed' && (
                    <span
                      data-testid="sf19-status-badge"
                      className="rounded border border-[var(--color-parlor-border)] px-2 py-0.5 text-[10px] text-[var(--color-ivory-subtle)]"
                    >
                      Auto-loads on demand
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[var(--color-ivory-muted)]">
                  {sfSpec.description}. Runs inside an isolated external classic UCI Web Worker
                  without COOP/COEP headers.
                </p>
              </div>
              <span className="font-mono-tabular shrink-0 text-[11px] font-medium text-[var(--color-ivory-subtle)]">
                {formatBytes(sfSpec.totalBytes)}
              </span>
            </div>

            {(sfState.status === 'downloading' ||
              sfState.status === 'verifying' ||
              sfState.status === 'installing') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--color-brass)]">
                    {sfState.status === 'verifying'
                      ? 'Verifying SHA-256 digests…'
                      : 'Downloading Stockfish 19 Lite…'}
                  </span>
                  <span className="font-mono-tabular text-[var(--color-ivory)]">
                    {sfState.progressPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-surface)]">
                  <div
                    className="h-full origin-left bg-[var(--color-brass)] transition-transform duration-150 motion-reduce:transition-none"
                    style={{transform: `scaleX(${Math.max(0.03, sfState.progressPct / 100)})`}}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => packManager.cancelInstall('stockfish-19-lite')}
                  className="min-h-[34px] rounded border border-[var(--color-parlor-border)] px-3 text-[11px] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                >
                  Cancel Download
                </button>
              </div>
            )}

            {sfState.status === 'error' && sfState.errorMessage && (
              <p className="text-[11px] text-[var(--color-crimson-accent)]">{sfState.errorMessage}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {(sfState.status === 'not_installed' || sfState.status === 'error') && (
                <button
                  type="button"
                  data-testid="install-sf19-btn"
                  onClick={() => void handleInstallStockfish()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Activate Now (1.87 MB)
                </button>
              )}

              {sfState.status === 'installed' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="probe-sf19-btn"
                    disabled={probingSf}
                    onClick={() => void handleProbeStockfish()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
                    {probingSf ? 'Probing UCI…' : sfCaps ? 'Re-verify UCI' : 'Verify & Probe UCI'}
                  </button>
                  <button
                    type="button"
                    data-testid="delete-sf19-btn"
                    onClick={() => void handleDeletePack('stockfish-19-lite')}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[var(--color-crimson-accent)]/40 px-3 text-xs font-medium text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Remove Pack
                  </button>
                </div>
              )}

              {sfCaps && sfState.status === 'installed' && (
                <span
                  data-testid="sf19-uci-caps"
                  className="font-mono-tabular text-[11px] text-[var(--color-emerald-accent)]"
                >
                  UCI_Elo {sfCaps.eloMin}–{sfCaps.eloMax} + Max (Uncapped)
                </span>
              )}
            </div>
          </section>

          {/* Maia-2 Blitz ONNX Card */}
          <section
            data-testid="pack-card-maia2"
            className="space-y-3 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--color-ivory)]">
                    {maiaSpec.name}
                  </h3>
                  <span className="font-mono-tabular rounded border border-[var(--color-parlor-border-strong)] px-1.5 py-0.5 text-[10px] text-[var(--color-brass)]">
                    MIT Policy Only
                  </span>
                  {maiaState.status === 'installed' ? (
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--color-emerald-accent)]/50 bg-[var(--color-emerald-accent)]/12 px-2 py-0.5 text-[10px] font-semibold text-[var(--color-emerald-accent)]">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      {maiaState.storageMode === 'memory'
                        ? `Loaded (Memory) · ${formatBytes(maiaState.installedBytes)}`
                        : `Loaded · ${formatBytes(maiaState.installedBytes)}`}
                    </span>
                  ) : (
                    <span
                      data-testid="maia2-status-badge"
                      className="rounded border border-[var(--color-parlor-border)] px-2 py-0.5 text-[10px] text-[var(--color-ivory-subtle)]"
                    >
                      {maiaLoading ? 'Loading…' : 'Not loaded'}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-[var(--color-ivory-muted)]">
                  Human-like rating-conditioned ONNX inference via single-thread{' '}
                  <code className="font-mono-tabular">onnxruntime-web</code>. Lazily loads{' '}
                  <code className="font-mono-tabular">/engines/maia-2/model.onnx</code> (or{' '}
                  <code className="font-mono-tabular">VITE_MAIA2_MODEL_URL</code>) or accepts a local
                  MIT <code className="font-mono-tabular">.onnx</code> file.{' '}
                  <strong>Maia-3 (AGPL-3.0) is not supported.</strong>
                </p>
              </div>
            </div>

            {maiaLoading && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--color-brass)]">
                    {maiaState.status === 'verifying'
                      ? 'Verifying SHA-256 digest…'
                      : 'Downloading Maia-2 model…'}
                  </span>
                  <span className="font-mono-tabular text-[var(--color-ivory)]">
                    {maiaState.progressPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-surface)]">
                  <div
                    className="h-full origin-left bg-[var(--color-brass)] transition-transform duration-150 motion-reduce:transition-none"
                    style={{transform: `scaleX(${Math.max(0.03, maiaState.progressPct / 100)})`}}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => packManager.cancelInstall('maia-2-blitz')}
                  className="min-h-[34px] rounded border border-[var(--color-parlor-border)] px-3 text-[11px] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                >
                  Cancel Download
                </button>
              </div>
            )}

            {maiaState.status === 'error' && maiaState.errorMessage && (
              <p className="text-[11px] text-[var(--color-crimson-accent)]">
                {maiaState.errorMessage}
              </p>
            )}

            {maiaState.customFileName && (
              <p className="font-mono-tabular text-[11px] text-[var(--color-ivory)]">
                Loaded file: {maiaState.customFileName}
              </p>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".onnx"
              className="hidden"
              aria-label="Choose MIT Maia-2 .onnx model file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleOnnxUpload(file);
              }}
            />

            <div className="flex flex-wrap items-center gap-2">
              {maiaState.status !== 'installed' && !maiaLoading && (
                <button
                  type="button"
                  data-testid="autoload-maia2-btn"
                  onClick={() => void handleAutoLoadMaia()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {maiaState.status === 'error' ? 'Retry Auto-Load .onnx' : 'Auto-Load Default .onnx'}
                </button>
              )}

              <button
                type="button"
                data-testid="import-maia2-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
                {maiaState.status === 'installed' ? 'Replace .onnx Model' : 'Import .onnx Model'}
              </button>

              {maiaState.status === 'installed' && (
                <button
                  type="button"
                  onClick={() => void handleDeletePack('maia-2-blitz')}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[var(--color-crimson-accent)]/40 px-3 text-xs font-medium text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove Model
                </button>
              )}
            </div>
          </section>

          {/* Storage Estimate & License Link */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-parlor-border)] pt-3 text-[11px] text-[var(--color-ivory-subtle)]">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
              <HardDrive className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
              {storage?.supported
                ? `Browser Cache: ${formatBytes(storage.usageBytes)} used · ${formatBytes(storage.availableBytes)} free`
                : 'Browser storage estimate unavailable'}
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenLicenses();
              }}
              className="inline-flex min-h-[34px] items-center gap-1 text-[var(--color-brass)] underline underline-offset-2 hover:text-[var(--color-brass-hover)]"
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              View GPL-3.0 &amp; Third-Party Licenses
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
