import { useState } from 'react';
import {
  Check,
  Minus,
  Moon,
  Plus,
  Scale,
  ShieldAlert,
  Sun,
  Trash2,
} from 'lucide-react';
import { BOARD_THEMES } from '../adapters/boardExport';
import { ChessPiece } from '../components/ChessPiece';
import { ThemeEditorPanel } from '../components/ThemeEditorPanel';
import {
  PIECE_STYLES,
  WIPE_CONFIRMATION_PHRASE,
  type AnimationSpeed,
  type AppSettings,
  type PersistedWorkspace,
} from '../core/storage';
import {
  cloneDualModeOverrides,
  emptyDualModeOverrides,
  type SavedThemePreset,
} from '../core/themeEditor';
import {
  THEME_FAMILIES,
  getThemeTriad,
  getThemeTriadId,
  resolveEffectiveBoardPalette,
  resolveThemeFamilyAndMode,
  type ColorMode,
  type ThemeFamily,
} from '../core/themeTriads';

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
              ? 'translate-x-[22px] bg-[var(--color-brass-ink)] shadow-[0_1px_3px_rgba(0,0,0,0.4)]'
              : 'translate-x-[2px] bg-[var(--color-ivory-muted)] shadow-[0_1px_2px_rgba(0,0,0,0.35)]'
          }`}
        />
      </button>
    </div>
  );
}

export interface SettingsScreenProps {
  workspace: PersistedWorkspace;
  onUpdateSettings: (next: AppSettings) => void;
  onOpenLicenses: () => void;
  onWipeAllData: () => void;
  onNotify: (msg: string) => void;
}

export function SettingsScreen({
  workspace,
  onUpdateSettings,
  onOpenLicenses,
  onWipeAllData,
  onNotify,
}: SettingsScreenProps) {
  const [wipeInput, setWipeInput] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const s = workspace.settings;

  const currentFamily: ThemeFamily =
    s.themeFamily ?? resolveThemeFamilyAndMode(s.theme).family;
  const currentMode: ColorMode =
    s.colorMode ?? (s.theme ? resolveThemeFamilyAndMode(s.theme).mode : 'dark');
  const activeTriad = getThemeTriad(currentFamily, currentMode);
  const effectiveBoardPalette = resolveEffectiveBoardPalette(
    currentFamily,
    s.boardPalette,
    currentMode
  );
  const effectiveBoardColors =
    BOARD_THEMES.find((b) => b.id === effectiveBoardPalette) ?? BOARD_THEMES[0];
  const customOverrides = s.customThemeOverrides ?? emptyDualModeOverrides();
  const customPresets = s.customThemePresets ?? [];

  return (
    <div className="flex flex-col gap-6" data-testid="settings-screen">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
          Settings
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)]">
          Customize your board, appearance, sound, and preferences.
        </p>
      </div>

      {/* Unified Parlor Theme Selector (Theme Family + Dedicated Dark/Light Mode) */}
      <section className="lr-bevel-card flex flex-col gap-3.5 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
              Parlor theme
            </h2>
            <p className="text-xs text-[var(--color-ivory-muted)]">
              Each theme features its own dedicated Dark and Light presentation.
            </p>
          </div>

          {/* Dedicated Mode Switcher: Dark / Light */}
          <div
            className="inline-flex self-start sm:self-auto rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] p-1 gap-1"
            role="group"
            aria-label="Color mode"
          >
            <button
              type="button"
              data-testid="settings-mode-dark"
              onClick={() => {
                const nextTriadId = getThemeTriadId(currentFamily, 'dark');
                onUpdateSettings({
                  ...s,
                  theme: nextTriadId,
                  themeFamily: currentFamily,
                  colorMode: 'dark',
                });
              }}
              className={`lr-press inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all ${
                currentMode === 'dark'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)] shadow-sm'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dark mode</span>
            </button>
            <button
              type="button"
              data-testid="settings-mode-light"
              onClick={() => {
                const nextTriadId = getThemeTriadId(currentFamily, 'light');
                onUpdateSettings({
                  ...s,
                  theme: nextTriadId,
                  themeFamily: currentFamily,
                  colorMode: 'light',
                });
              }}
              className={`lr-press inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-all ${
                currentMode === 'light'
                  ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)] shadow-sm'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Light mode</span>
            </button>
          </div>
        </div>

        <div
          className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7"
          role="radiogroup"
          aria-label="Parlor theme"
        >
          {THEME_FAMILIES.map((familyMeta) => {
            const active = !s.customThemeActive && currentFamily === familyMeta.id;
            const triad = getThemeTriad(familyMeta.id, currentMode);
            const pairedBoard =
              BOARD_THEMES.find((b) => b.id === triad.defaultBoard) ?? BOARD_THEMES[0];
            return (
              <button
                key={familyMeta.id}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={triad.label}
                title={triad.label}
                data-testid={`theme-card-${familyMeta.id}`}
                onClick={() => {
                  const nextTriadId = getThemeTriadId(familyMeta.id, currentMode);
                  onUpdateSettings({
                    ...s,
                    theme: nextTriadId,
                    themeFamily: familyMeta.id,
                    colorMode: currentMode,
                    customThemeActive: false,
                  });
                }}
                className={`lr-press relative flex flex-col rounded-xl border p-2.5 text-left transition-all ${
                  active
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-2 ring-[var(--color-brass)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-brass)]'
                }`}
              >
                {/* Mini Chrome + Paired 2x2 Board + Piece Preview */}
                <div
                  className="flex items-center justify-between gap-2 rounded-lg border p-2"
                  style={{
                    backgroundColor: triad.chromePreview.bg,
                    borderColor: active ? triad.chromePreview.accent : 'rgba(128,128,128,0.28)',
                  }}
                >
                  <div
                    className="grid h-11 w-11 shrink-0 grid-cols-2 overflow-hidden rounded border"
                    style={{
                      borderColor: pairedBoard.frame,
                      backgroundColor: pairedBoard.frame,
                    }}
                  >
                    <span
                      className="flex items-center justify-center"
                      style={{ backgroundColor: pairedBoard.light }}
                    >
                      <ChessPiece type="k" color="w" className="h-4 w-4" palette={triad.pieces} />
                    </span>
                    <span
                      className="flex items-center justify-center"
                      style={{ backgroundColor: pairedBoard.dark }}
                    >
                      <ChessPiece type="q" color="b" className="h-4 w-4" palette={triad.pieces} />
                    </span>
                    <span
                      className="flex items-center justify-center"
                      style={{ backgroundColor: pairedBoard.dark }}
                    >
                      <ChessPiece type="n" color="w" className="h-4 w-4" palette={triad.pieces} />
                    </span>
                    <span
                      className="flex items-center justify-center"
                      style={{ backgroundColor: pairedBoard.light }}
                    >
                      <ChessPiece type="k" color="b" className="h-4 w-4" palette={triad.pieces} />
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span
                      className="h-2.5 w-full rounded-sm"
                      style={{
                        backgroundColor: triad.chromePreview.surface,
                        border: '1px solid rgba(128,128,128,0.22)',
                      }}
                    />
                    <span
                      className="h-2 w-2/3 rounded-sm"
                      style={{ backgroundColor: triad.chromePreview.accent }}
                    />
                  </div>
                </div>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-brass)] text-[var(--color-brass-ink)] shadow-sm"
                  >
                    <Check className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <ThemeEditorPanel
        currentFamily={currentFamily}
        currentMode={currentMode}
        boardPalette={s.boardPalette}
        baseChrome={{
          bg: activeTriad.chromePreview.bg,
          surface: activeTriad.chromePreview.surface,
          elevated: activeTriad.chromePreview.elevated,
          text: activeTriad.chromePreview.text,
          accent: activeTriad.chromePreview.accent,
        }}
        baseBoard={{
          light: effectiveBoardColors.light,
          dark: effectiveBoardColors.dark,
          frame: effectiveBoardColors.frame,
        }}
        basePieces={{
          whiteFill: activeTriad.pieces.white.fill,
          whiteStroke: activeTriad.pieces.white.stroke,
          blackFill: activeTriad.pieces.black.fill,
          blackStroke: activeTriad.pieces.black.stroke,
        }}
        customThemeOverrides={customOverrides}
        customThemePresets={customPresets}
        activePresetId={s.activePresetId ?? null}
        customThemeActive={Boolean(s.customThemeActive)}
        onToggleCustomActive={(nextActive: boolean) => {
          onUpdateSettings({
            ...s,
            customThemeActive: nextActive,
          });
          onNotify(nextActive ? 'Custom theme enabled' : `Switched back to ${activeTriad.label}`);
        }}
        onUpdateOverrides={(nextOverrides, nextActivePresetId, nextCustomActive) => {
          onUpdateSettings({
            ...s,
            customThemeOverrides: nextOverrides,
            activePresetId:
              nextActivePresetId !== undefined ? nextActivePresetId : s.activePresetId,
            customThemeActive:
              nextCustomActive !== undefined ? nextCustomActive : true,
          });
        }}
        onSavePreset={(preset: SavedThemePreset) => {
          onUpdateSettings({
            ...s,
            customThemePresets: [preset, ...customPresets].slice(0, 32),
            activePresetId: preset.id,
            customThemeActive: true,
          });
          onNotify(`Saved preset "${preset.name}"`);
        }}
        onApplyPreset={(preset: SavedThemePreset) => {
          onUpdateSettings({
            ...s,
            themeFamily: preset.baseFamily,
            theme: getThemeTriadId(preset.baseFamily, currentMode),
            boardPalette: preset.boardPalette,
            customThemeOverrides: cloneDualModeOverrides(preset.overrides),
            activePresetId: preset.id,
            customThemeActive: true,
          });
          onNotify(`Applied preset "${preset.name}"`);
        }}
        onUpdatePreset={(presetId: string) => {
          const target = customPresets.find((p) => p.id === presetId);
          if (!target) return;
          const nextList = customPresets.map((p) =>
            p.id === presetId
              ? {
                  ...p,
                  baseFamily: currentFamily,
                  boardPalette: s.boardPalette,
                  overrides: cloneDualModeOverrides(customOverrides),
                  updatedAt: Date.now(),
                }
              : p
          );
          onUpdateSettings({
            ...s,
            customThemePresets: nextList,
          });
          onNotify(`Updated preset "${target.name}"`);
        }}
        onDeletePreset={(presetId: string) => {
          const target = customPresets.find((p) => p.id === presetId);
          onUpdateSettings({
            ...s,
            customThemePresets: customPresets.filter((p) => p.id !== presetId),
            activePresetId: s.activePresetId === presetId ? null : s.activePresetId,
          });
          if (target) onNotify(`Deleted preset "${target.name}"`);
        }}
        onNotify={onNotify}
      />

      {/* Chessboard Swatches (Match theme button + manual palette grid) */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
              Chessboard palette
            </h2>
            <p className="text-xs text-[var(--color-ivory-muted)]">
              Keep the board paired with your Parlor theme or choose any wood or mineral surface.
            </p>
          </div>
          {(() => {
            const isMatch = !s.boardPalette || s.boardPalette === 'match';
            return (
              <button
                type="button"
                aria-pressed={isMatch}
                data-testid="board-choice-match"
                onClick={() => onUpdateSettings({ ...s, boardPalette: 'match' })}
                className={`lr-press inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  isMatch
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                    : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                }`}
              >
                Match theme
              </button>
            );
          })()}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 md:grid-cols-5" role="radiogroup" aria-label="Chessboard palette">
          {BOARD_THEMES.map((theme) => {
            const active = s.boardPalette === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`board-choice-${theme.id}`}
                onClick={() => onUpdateSettings({ ...s, boardPalette: theme.id })}
                className={`lr-press flex flex-col items-center gap-1.5 rounded-lg border p-2 transition-all ${
                  active
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-2 ring-[var(--color-brass)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-brass)]'
                }`}
              >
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

      {/* Piece Style Selector */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div>
          <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
            Piece style
          </h2>
          <p className="text-xs text-[var(--color-ivory-muted)]">
            Choose the chess piece artwork; all styles follow your active theme colors.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label="Piece style">
          {PIECE_STYLES.map((style) => {
            const active = (s.pieceStyle ?? 'classic') === style.id;
            return (
              <button
                key={style.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-testid={`piece-style-${style.id}`}
                onClick={() => onUpdateSettings({ ...s, pieceStyle: style.id })}
                className={`lr-press relative flex flex-col gap-2.5 rounded-xl border p-3 text-left transition-all ${
                  active
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-2 ring-[var(--color-brass)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-brass)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[var(--color-ivory)]">
                    {style.label}
                  </span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-brass)] text-[var(--color-brass-ink)] shadow-sm"
                    >
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div
                  className="grid grid-cols-6 overflow-hidden rounded-lg border"
                  style={{ borderColor: effectiveBoardColors.frame }}
                >
                  {(
                    [
                      { type: 'k', color: 'w', light: true },
                      { type: 'q', color: 'b', light: false },
                      { type: 'r', color: 'w', light: true },
                      { type: 'b', color: 'b', light: false },
                      { type: 'n', color: 'w', light: true },
                      { type: 'p', color: 'b', light: false },
                    ] as const
                  ).map((piece) => (
                    <span
                      key={`${piece.color}-${piece.type}`}
                      className="flex aspect-square items-center justify-center p-1"
                      style={{
                        backgroundColor: piece.light
                          ? 'var(--board-light-custom, ' + effectiveBoardColors.light + ')'
                          : 'var(--board-dark-custom, ' + effectiveBoardColors.dark + ')',
                      }}
                    >
                      <ChessPiece
                        type={piece.type}
                        color={piece.color}
                        pieceStyle={style.id}
                        className="h-full w-full"
                      />
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Appearance & Accessibility */}
      <section className="lr-bevel-card flex flex-col gap-4 rounded-xl p-4 sm:p-5">
        <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
          Preferences and accessibility
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5 md:col-span-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Animation speed</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">Piece move animation speed</p>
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
            description="Soft sound effects on moves, captures, and check"
            testId="switch-sound"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--color-ivory)]">Analysis depth</p>
              <p className="text-[11px] text-[var(--color-ivory-muted)]">How deeply moves are checked during Game Review</p>
            </div>
            <div
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-1"
              data-testid="review-depth-stepper"
            >
              <button
                type="button"
                aria-label="Decrease analysis depth"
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
                aria-label="Increase analysis depth"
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

      {/* About & Notices + Reset game data */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
              About &amp; Notices
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-ivory-muted)]">
              Credits and third-party notices.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenLicenses}
              className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-elevated)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
            >
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              About &amp; Notices
            </button>
            <button
              type="button"
              onClick={() => setResetOpen((prev) => !prev)}
              className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Reset game data
            </button>
          </div>
        </div>

        {resetOpen && (
          <div className="mt-1 flex flex-col gap-2.5 rounded-lg border border-[var(--color-crimson-accent)]/50 bg-[var(--color-parlor-bg)] p-4">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-crimson-accent)]" aria-hidden="true" />
              <p className="text-xs text-[var(--color-ivory)]">
                Type <code className="font-mono-tabular font-bold text-[var(--color-brass-text)]">{WIPE_CONFIRMATION_PHRASE}</code> to permanently erase all saved games, reviews, ratings, and settings.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={wipeInput}
                onChange={(e) => setWipeInput(e.target.value)}
                placeholder={WIPE_CONFIRMATION_PHRASE}
                aria-label="Confirmation phrase to reset game data"
                className="font-mono-tabular min-h-[40px] min-w-[220px] flex-1 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-crimson-accent)] focus:outline-none"
              />
              <button
                type="button"
                disabled={wipeInput.trim() !== WIPE_CONFIRMATION_PHRASE}
                onClick={() => {
                  setWipeInput('');
                  setResetOpen(false);
                  onWipeAllData();
                }}
                className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--color-crimson-accent)] px-4 text-xs font-semibold text-white disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Reset game data
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
