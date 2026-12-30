import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Lock,
  Moon,
  Scale,
  ShieldAlert,
  Sun,
  Trash2,
} from 'lucide-react';
import { BOARD_THEMES, type BoardPalette } from '../adapters/boardExport';
import { exportPgnSevenTagRoster } from '../core/chessEngine';
import {
  EU_AI_ACT_DISCLOSURE,
  getMaia3PackStatus,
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
import type { EngineStatus } from '../engine/stockfishWorkerClient';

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
  const s = workspace.settings;
  const maiaPack = getMaia3PackStatus();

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
          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Parlor theme</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Switch between Parlor Dark and Parlor Light</p>
            </div>
            <div className="flex items-center gap-1">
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

          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Animation speed</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">2D piece motion duration</p>
            </div>
            <div className="flex items-center gap-1">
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

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Low Battery and reduced motion</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Forces instant UI updates and disables animations</p>
            </div>
            <input
              type="checkbox"
              checked={s.lowBatteryMode}
              onChange={(e) => onUpdateSettings({ ...s, lowBatteryMode: e.target.checked })}
              className="h-4 w-4 accent-[var(--color-brass)]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Board coordinates (a–h, 1–8)</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Show edge rank and file labels inside squares</p>
            </div>
            <input
              type="checkbox"
              checked={s.showCoordinates}
              onChange={(e) => onUpdateSettings({ ...s, showCoordinates: e.target.checked })}
              className="h-4 w-4 accent-[var(--color-brass)]"
            />
          </label>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Subtle parlor audio</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Gentle Web Audio clicks on moves, captures, and check</p>
            </div>
            <input
              type="checkbox"
              checked={s.soundEnabled}
              onChange={(e) => onUpdateSettings({ ...s, soundEnabled: e.target.checked })}
              className="h-4 w-4 accent-[var(--color-brass)]"
            />
          </label>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div>
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Stockfish review depth</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Depth budget per ply during Game Review</p>
            </div>
            <input
              type="number"
              min={8}
              max={16}
              value={s.stockfishReviewDepth}
              onChange={(e) =>
                onUpdateSettings({
                  ...s,
                  stockfishReviewDepth: Math.max(8, Math.min(16, Number(e.target.value) || 12)),
                })
              }
              className="font-mono-tabular w-16 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2 py-1 text-center text-xs text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Model Pack Manager */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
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

          <div className="flex flex-col gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-ivory)]">
                Maia-3 (<code className="font-mono-tabular">{maiaPack.filename}</code>)
              </span>
              <span className="font-mono-tabular inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-brass-text)]">
                <Lock className="h-3.5 w-3.5" />
                LOCKED
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
              Expected size {maiaPack.expectedBytes.toLocaleString()} bytes. Status:{' '}
              <code className="font-mono-tabular">{maiaPack.status}</code>. Remains fail-closed until verified SHA-256 and weights license are pinned in the model manifest.
            </p>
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
      <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-4 sm:p-5">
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
