import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Minus,
  Moon,
  Plus,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { BOARD_THEMES } from '../adapters/boardExport';
import { exportPgnSevenTagRoster } from '../core/chessEngine';
import {
  EU_AI_ACT_DISCLOSURE,
  getMaia3PackStatus,
  MAIA3_JS_SOURCE_URL,
  MAIA3_SOURCE_URL,
  ORT_WEB_SOURCE_URL,
  REPO_SOURCE_URL,
  STOCKFISH_JS_SOURCE_URL,
} from '../core/parlorData';
import {
  buildRedactedDiagnostic,
  sha256Hex,
  WIPE_CONFIRMATION_PHRASE,
  type AnimationSpeed,
  type AppSettings,
  type PersistedWorkspace,
} from '../core/storage';
import { sharedMaia3, type Maia3Snapshot } from '../engine/maia3WorkerClient';
import type { EngineStatus } from '../engine/stockfishWorkerClient';

function ParlorSwitch({
  checked,
  onChange,
  label,
  description,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description: string;
  testId?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[var(--color-ivory)]">{label}</p>
        <p className="text-[11px] text-[var(--color-ivory-muted)]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brass)] ${
          checked
            ? 'border-[var(--color-brass)] bg-[var(--color-brass)] shadow-[inset_0_1px_1px_rgba(255,248,224,0.35),0_0_10px_var(--color-brass-glow)]'
            : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)]'
        }`}
      >
        <span
          aria-hidden="true"
          className={`inline-block h-[18px] w-[18px] rounded-full transition-transform duration-150 ${
            checked
              ? 'translate-x-[22px] bg-[#fffaf0] shadow-[0_1px_3px_rgba(0,0,0,0.4)]'
              : 'translate-x-[2px] bg-[var(--color-ivory-muted)] shadow-[0_1px_2px_rgba(0,0,0,0.35)]'
          }`}
        />
      </button>
    </div>
  );
}

export interface SettingsScreenProps {
  workspace: PersistedWorkspace;
  engineStatus: { status: EngineStatus; error: string | null };
  onUpdateSettings: (next: AppSettings) => void;
  onOpenLicenses: () => void;
  onWipeAllData: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsScreen({
  workspace,
  engineStatus,
  onUpdateSettings,
  onOpenLicenses,
  onWipeAllData,
  onNotify,
}: SettingsScreenProps) {
  const [wipeInput, setWipeInput] = useState('');
  const [diagnosticOpen, setDiagnosticOpen] = useState(false);
  const [diagnosticPreview, setDiagnosticPreview] = useState<string | null>(null);
  const [techDetailsOpen, setTechDetailsOpen] = useState(false);
  const [maiaState, setMaiaState] = useState<Maia3Snapshot>(() => sharedMaia3.getSnapshot());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const s = workspace.settings;
  const maiaPack = getMaia3PackStatus();

  useEffect(() => {
    return sharedMaia3.subscribe(setMaiaState);
  }, []);

  const isMaiaBusy =
    maiaState.status === 'loading' ||
    maiaState.status === 'verifying' ||
    maiaState.status === 'initializing';

  const handleVerifyMaia3 = async () => {
    try {
      await sharedMaia3.ensureLoaded();
      onNotify('Maia-3 (5M) verified and ready');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      onNotify(err instanceof Error ? err.message : 'Maia-3 verification failed');
    }
  };

  const handleCustomOnnxPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      await sharedMaia3.verifyCustomFile(file);
      onNotify(`Verified ${file.name}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Custom model verification failed');
    }
  };

  const handleExportFullBackup = async () => {
    const gamesPgn = workspace.completedGames
      .map((g) =>
        exportPgnSevenTagRoster({
          white: g.playerColor === 'w' ? 'Player' : g.opponentLabel,
          black: g.playerColor === 'b' ? 'Player' : g.opponentLabel,
          result: g.resultToken,
          initialFen: g.initialFen,
          moves: g.moves,
        })
      )
      .join('\n\n');

    const dataJson = JSON.stringify(workspace, null, 2);
    const manifest = {
      project: "Levi's Castle (Browser Preview)",
      exportedAtIso: new Date().toISOString(),
      files: {
        'games.pgn': { bytes: gamesPgn.length, sha256: await sha256Hex(gamesPgn) },
        'data.json': { bytes: dataJson.length, sha256: await sha256Hex(dataJson) },
      },
    };

    const bundle = {
      manifest,
      gamesPgn,
      data: workspace,
    };

    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-castle-backup-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify('Backup bundle exported');
  };

  const handleToggleDiagnostics = () => {
    if (!diagnosticOpen && !diagnosticPreview) {
      const report = buildRedactedDiagnostic({
        errorCode: engineStatus.error ? 'ENGINE_ERROR' : 'NONE',
        maia3Ready: maiaPack.enabled,
        stockfishReady: engineStatus.status !== 'error',
        savedGamesCount: workspace.completedGames.length,
      });
      setDiagnosticPreview(JSON.stringify(report, null, 2));
    }
    setDiagnosticOpen((o) => !o);
  };

  return (
    <div className="flex flex-col gap-6" data-testid="settings-screen">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
          Settings, Pack Manager and Legal
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)]">
          Configure parlor aesthetics, board palette, engine depth budgets, pack status, and local storage.
        </p>
      </div>

      {/* Board Theme Swatches (P0-03) */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
            Chessboard theme
          </h2>
          <p className="text-xs text-[var(--color-ivory-muted)]">
            Classic 2D parlor wood and mineral palettes applied to all boards across the app.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6" role="radiogroup" aria-label="Chessboard palette">
          {BOARD_THEMES.map((theme) => {
            const active = (s.boardPalette || 'walnut') === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onUpdateSettings({ ...s, boardPalette: theme.id })}
                className={`lr-press flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-all ${
                  active
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-2 ring-[var(--color-brass)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-brass)]'
                }`}
              >
                {/* 2x2 miniature square swatch */}
                <div
                  className="grid h-10 w-10 grid-cols-2 overflow-hidden rounded border border-black/30 shadow-inner"
                  style={{ backgroundColor: theme.frame }}
                >
                  <span style={{ backgroundColor: theme.light }} />
                  <span style={{ backgroundColor: theme.dark }} />
                  <span style={{ backgroundColor: theme.dark }} />
                  <span style={{ backgroundColor: theme.light }} />
                </div>
                <span className="text-xs font-semibold text-[var(--color-ivory)]">
                  {theme.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Appearance & Accessibility */}
      <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
          Appearance and accessibility
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Parlor theme</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Switch between Parlor Dark and Parlor Light</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...s, theme: 'dark' })}
                className={`lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold ${
                  s.theme === 'dark'
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...s, theme: 'light' })}
                className={`lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold ${
                  s.theme === 'light'
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Animation speed</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">2D piece motion duration</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {(['normal', 'fast', 'instant'] as AnimationSpeed[]).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onUpdateSettings({ ...s, animationSpeed: spd })}
                  className={`lr-press min-h-[34px] rounded-md border px-2 text-xs font-semibold capitalize ${
                    s.animationSpeed === spd
                      ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                      : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                  }`}
                >
                  {spd}
                </button>
              ))}
            </div>
          </div>

          <ParlorSwitch
            checked={s.lowBatteryMode}
            onChange={(next) => onUpdateSettings({ ...s, lowBatteryMode: next })}
            label="Low Battery and reduced motion"
            description="Forces instant UI updates and disables animations"
            testId="switch-low-battery"
          />

          <ParlorSwitch
            checked={s.showCoordinates}
            onChange={(next) => onUpdateSettings({ ...s, showCoordinates: next })}
            label="Board coordinates (a–h, 1–8)"
            description="Show edge rank and file labels inside squares"
            testId="switch-coordinates"
          />

          <ParlorSwitch
            checked={s.soundEnabled}
            onChange={(next) => onUpdateSettings({ ...s, soundEnabled: next })}
            label="Subtle parlor audio"
            description="Gentle Web Audio clicks on moves, captures, and check"
            testId="switch-sound"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Stockfish review depth</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Depth budget per ply during Game Review</p>
            </div>
            <div
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-1"
              data-testid="review-depth-stepper"
            >
              <button
                type="button"
                aria-label="Decrease review depth"
                disabled={s.stockfishReviewDepth <= 8}
                onClick={() =>
                  onUpdateSettings({
                    ...s,
                    stockfishReviewDepth: Math.max(8, s.stockfishReviewDepth - 1),
                  })
                }
                className="lr-press flex h-7 w-7 items-center justify-center rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-35"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span
                data-testid="review-depth-value"
                className="font-mono-tabular min-w-[28px] text-center text-xs font-bold text-[var(--color-brass-text)]"
              >
                {s.stockfishReviewDepth}
              </span>
              <button
                type="button"
                aria-label="Increase review depth"
                disabled={s.stockfishReviewDepth >= 16}
                onClick={() =>
                  onUpdateSettings({
                    ...s,
                    stockfishReviewDepth: Math.min(16, s.stockfishReviewDepth + 1),
                  })
                }
                className="lr-press flex h-7 w-7 items-center justify-center rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Model Pack Manager */}
      <section className="lr-bevel-card hidden flex-col gap-3 rounded-xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
          Model and engine pack manager
        </h2>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-ivory)]">
                Stockfish 19 Lite WASM
              </span>
              <span className="font-mono-tabular inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-emerald-accent)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {engineStatus.status === 'error' ? 'ERROR' : 'READY'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
              Single-threaded WebAssembly engine (<code className="font-mono-tabular">stockfish-19-lite-single.wasm</code>, ~1.8 MB) running inside an isolated Web Worker via UCI protocol. License: GPL-3.0.
            </p>
            {engineStatus.error && (
              <p className="text-xs text-[var(--color-crimson-accent)]">{engineStatus.error}</p>
            )}
          </div>

          <div
            data-testid="maia3-pack-card"
            className="flex flex-col gap-2.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--color-ivory)]">
                Maia-3 (5M)
              </span>
              {maiaState.status === 'ready' ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-emerald-accent)]/40 bg-[var(--color-emerald-accent)]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-emerald-accent)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Ready
                </span>
              ) : isMaiaBusy ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-brass)]/50 bg-[var(--color-brass-dim)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-brass-text)]">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {maiaState.status === 'verifying'
                    ? 'Verifying'
                    : maiaState.status === 'initializing'
                    ? 'Starting'
                    : `${maiaState.progress?.percent ?? 0}%`}
                </span>
              ) : maiaState.status === 'error' ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-crimson-accent)]">
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  Error
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-brass)]/45 bg-[var(--color-brass-dim)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-brass-text)]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Included · Click to verify
                </span>
              )}
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
              Human-like neural chess engine (600–2600 Elo) bundled locally with zero CDN download. Loads lazily on first Maia-3 match or when verified below. License: AGPL-3.0.
            </p>

            {isMaiaBusy && maiaState.progress && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--color-ivory-muted)]">
                  <span>{maiaState.progress.message}</span>
                  <span className="font-mono-tabular text-[var(--color-brass-text)]">
                    {maiaState.progress.percent}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-parlor-bg)]">
                  <div
                    className="h-full rounded-full bg-[var(--color-brass)] transition-[width] duration-150"
                    style={{ width: `${Math.max(4, maiaState.progress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            {maiaState.error && (
              <p role="alert" className="text-xs text-[var(--color-crimson-accent)]">
                {maiaState.error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {isMaiaBusy ? (
                <button
                  type="button"
                  onClick={() => sharedMaia3.cancelLoading()}
                  className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-semibold text-[var(--color-ivory)] hover:border-[var(--color-crimson-accent)]"
                >
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="verify-maia3-btn"
                  onClick={() => void handleVerifyMaia3()}
                  className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-brass)] bg-[var(--color-brass)] px-3 text-[11px] font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {maiaState.status === 'ready' ? 'Re-verify model' : 'Preload & verify'}
                </button>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".onnx"
                onChange={(e) => void handleCustomOnnxPicked(e)}
                className="hidden"
                aria-label="Inspect or import custom .onnx file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                Inspect / import custom .onnx
              </button>

              <button
                type="button"
                aria-expanded={techDetailsOpen}
                onClick={() => setTechDetailsOpen((v) => !v)}
                className="lr-press ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-md px-2 text-[11px] font-medium text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]"
              >
                Technical details
                {techDetailsOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {techDetailsOpen && (
              <dl
                data-testid="maia3-tech-details"
                className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 font-mono-tabular text-[10.5px] text-[var(--color-ivory-muted)]"
              >
                <dt className="text-[var(--color-ivory-subtle)]">File</dt>
                <dd>{maiaPack.filename}</dd>
                <dt className="text-[var(--color-ivory-subtle)]">Size</dt>
                <dd>{maiaPack.expectedBytes.toLocaleString()} bytes</dd>
                <dt className="text-[var(--color-ivory-subtle)]">SHA-256</dt>
                <dd className="break-all">{maiaPack.sha256 ?? 'unpinned'}</dd>
                <dt className="text-[var(--color-ivory-subtle)]">License</dt>
                <dd>{maiaPack.upstreamLicense ?? 'unknown'}</dd>
                <dt className="text-[var(--color-ivory-subtle)]">Policy</dt>
                <dd>Fail-closed (verified before ONNX session init)</dd>
                <dt className="text-[var(--color-ivory-subtle)]">Runtime</dt>
                <dd>Single-threaded WASM (no COOP/COEP required)</dd>
              </dl>
            )}
          </div>
        </div>
      </section>

      {/* Legal & Licenses */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
              Legal notices and open source
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-ivory-muted)]">
              Transparency details, source links, and third-party notices.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLicenses}
            className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--color-brass)] bg-[var(--color-brass-dim)] px-3 text-xs font-semibold text-[var(--color-ivory)] hover:bg-[var(--color-brass)] hover:text-[var(--color-brass-ink)]"
          >
            <Scale className="h-3.5 w-3.5" />
            View licenses
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[var(--color-ivory-subtle)]">
          {EU_AI_ACT_DISCLOSURE}
        </p>

        <div className="flex flex-wrap gap-2 pt-1">
          <a
            href={REPO_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            Source (AGPL-3.0-or-later)
          </a>
          <a
            href={STOCKFISH_JS_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            Stockfish.js (GPL-3.0)
          </a>
          <a
            href={MAIA3_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            Maia-3 (AGPL-3.0)
          </a>
          <a
            href={MAIA3_JS_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            maia3-js (MIT)
          </a>
          <a
            href={ORT_WEB_SOURCE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            onnxruntime-web (MIT)
          </a>
          <a
            href="/licenses/GPL-3.0.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="lr-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-[11px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <ExternalLink className="h-3 w-3 text-[var(--color-brass-text)]" />
            Stockfish GPL-3.0 text
          </a>
        </div>
      </section>

      {/* Backup, Collapsible Diagnostics & Local Wipe */}
      <section className="lr-bevel-card hidden flex-col gap-4 rounded-xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
          Data backup and local storage
        </h2>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportFullBackup}
            className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export full backup (PGN + JSON)
          </button>

          <button
            type="button"
            onClick={handleToggleDiagnostics}
            className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
          >
            {diagnosticOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            Redacted diagnostics
          </button>
        </div>

        {diagnosticOpen && diagnosticPreview && (
          <pre className="lr-scroll max-h-[220px] overflow-auto rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 font-mono-tabular text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
            {diagnosticPreview}
          </pre>
        )}

        <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--color-crimson-accent)]/50 bg-[var(--color-parlor-bg)] p-4">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-crimson-accent)]" />
            <p className="text-xs text-[var(--color-ivory)]">
              Type <code className="font-mono-tabular font-bold text-[var(--color-brass-text)]">{WIPE_CONFIRMATION_PHRASE}</code> to permanently erase all locally saved games, reviews, ratings, and settings from your browser.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={wipeInput}
              onChange={(e) => setWipeInput(e.target.value)}
              placeholder={WIPE_CONFIRMATION_PHRASE}
              aria-label="Confirmation phrase to erase local data"
              className="font-mono-tabular min-h-[40px] min-w-[220px] flex-1 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-crimson-accent)] focus:outline-none"
            />
            <button
              type="button"
              disabled={wipeInput.trim() !== WIPE_CONFIRMATION_PHRASE}
              onClick={() => {
                setWipeInput('');
                onWipeAllData();
              }}
              className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--color-crimson-accent)] px-4 text-xs font-semibold text-white disabled:opacity-30"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Wipe local data
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
