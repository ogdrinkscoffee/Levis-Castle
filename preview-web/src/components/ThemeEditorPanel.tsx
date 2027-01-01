import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { BoardPaletteChoice, ColorMode, ThemeFamily } from '../core/themeTriads';
import {
  CURATED_SEED_COLORS,
  GRADIENT_STYLES,
  WALLPAPER_STYLES,
  buildWallpaperCss,
  buildWallpaperSizeCss,
  cloneDualModeOverrides,
  computeContrastRatio,
  createPresetId,
  emptyDualModeOverrides,
  generatePaletteFromSeedColor,
  hasActiveModeOverrides,
  isValidHexColor,
  type DualModeThemeOverrides,
  type GradientStyle,
  type SavedThemePreset,
  type ThemeBoardOverride,
  type ThemeModeOverrides,
  type ThemePieceOverride,
  type WallpaperStyle,
} from '../core/themeEditor';

interface ColorFieldProps {
  label: string;
  value: string | undefined;
  fallback: string;
  testId: string;
  onChange: (hex: string) => void;
  onClear?: () => void;
}

function ColorField({
  label,
  value,
  fallback,
  testId,
  onChange,
  onClear,
}: ColorFieldProps) {
  const effective = (value && isValidHexColor(value) ? value : fallback).toLowerCase();
  const [draft, setDraft] = useState(effective);

  useEffect(() => {
    setDraft(effective);
  }, [effective]);

  const invalid = draft.trim().length > 0 && !isValidHexColor(draft);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={`${testId}-hex`}
          className="text-[11px] font-medium text-[var(--color-ivory-muted)]"
        >
          {label}
        </label>
        {value && onClear && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Reset ${label}`}
            title={`Reset ${label}`}
            className="inline-flex h-4 w-4 items-center justify-center rounded text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="color"
          data-testid={`${testId}-picker`}
          aria-label={`${label} color picker`}
          value={effective}
          onChange={(e) => {
            const next = e.target.value.toLowerCase();
            setDraft(next);
            onChange(next);
          }}
          className="h-9 w-10 shrink-0 cursor-pointer rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-0.5"
        />
        <input
          id={`${testId}-hex`}
          type="text"
          data-testid={`${testId}-hex`}
          value={draft}
          spellCheck={false}
          maxLength={7}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (isValidHexColor(raw)) {
              onChange(raw.trim().toLowerCase());
            }
          }}
          onBlur={() => {
            if (!isValidHexColor(draft)) {
              setDraft(effective);
            }
          }}
          className={`font-mono-tabular h-9 min-w-0 flex-1 rounded-md border bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] focus:outline-none ${
            invalid
              ? 'border-[var(--color-crimson-accent)]'
              : 'border-[var(--color-parlor-border-strong)] focus:border-[var(--color-brass)]'
          }`}
        />
      </div>
    </div>
  );
}

export interface ThemeEditorPanelProps {
  currentFamily: ThemeFamily;
  currentMode: ColorMode;
  boardPalette: BoardPaletteChoice;
  baseChrome: {
    bg: string;
    surface: string;
    elevated: string;
    text: string;
    accent: string;
  };
  baseBoard: {
    light: string;
    dark: string;
    frame: string;
  };
  basePieces: {
    whiteFill: string;
    whiteStroke: string;
    blackFill: string;
    blackStroke: string;
  };
  customThemeOverrides: DualModeThemeOverrides;
  customThemePresets: SavedThemePreset[];
  activePresetId: string | null;
  customThemeActive: boolean;
  onToggleCustomActive: (nextActive: boolean) => void;
  onUpdateOverrides: (
    nextOverrides: DualModeThemeOverrides,
    nextActivePresetId?: string | null,
    nextCustomActive?: boolean
  ) => void;
  onSavePreset: (preset: SavedThemePreset) => void;
  onApplyPreset: (preset: SavedThemePreset) => void;
  onUpdatePreset: (presetId: string) => void;
  onDeletePreset: (presetId: string) => void;
  onNotify: (msg: string) => void;
}

export function ThemeEditorPanel({
  currentFamily,
  currentMode,
  boardPalette,
  baseChrome,
  baseBoard,
  basePieces,
  customThemeOverrides,
  customThemePresets,
  activePresetId,
  customThemeActive,
  onToggleCustomActive,
  onUpdateOverrides,
  onSavePreset,
  onApplyPreset,
  onUpdatePreset,
  onDeletePreset,
  onNotify,
}: ThemeEditorPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [showFineTune, setShowFineTune] = useState(false);
  const [presetName, setPresetName] = useState('');

  const modeOverrides: ThemeModeOverrides = customThemeOverrides[currentMode] ?? {};
  const hasModeEdits = hasActiveModeOverrides(modeOverrides);
  const hasAnyEdits =
    hasActiveModeOverrides(customThemeOverrides.dark) ||
    hasActiveModeOverrides(customThemeOverrides.light);

  const effectiveBg = modeOverrides.bg ?? baseChrome.bg;
  const effectiveSurface = modeOverrides.surface ?? baseChrome.surface;
  const effectiveElevated = modeOverrides.elevated ?? baseChrome.elevated;
  const effectiveText = modeOverrides.text ?? baseChrome.text;
  const effectiveAccent = modeOverrides.accent ?? baseChrome.accent;
  const contrastRatio = computeContrastRatio(effectiveText, effectiveBg);
  const lowContrast = contrastRatio < 4.5;

  const [seedDraft, setSeedDraft] = useState(effectiveAccent.toLowerCase());
  useEffect(() => {
    setSeedDraft(effectiveAccent.toLowerCase());
  }, [effectiveAccent]);

  const gradientStyle: GradientStyle = modeOverrides.gradient?.style ?? 'none';
  const gradientEndColor = modeOverrides.gradient?.endColor ?? baseChrome.surface;
  const gradientAngle = modeOverrides.gradient?.angle ?? 145;

  const wallpaperStyle: WallpaperStyle = modeOverrides.wallpaper?.style ?? 'none';
  const wallpaperOpacity = modeOverrides.wallpaper?.opacity ?? 35;

  const modeLabel = currentMode === 'dark' ? 'Dark' : 'Light';

  const patchMode = (patch: (prev: ThemeModeOverrides) => ThemeModeOverrides) => {
    const nextDual: DualModeThemeOverrides = {
      ...customThemeOverrides,
      [currentMode]: patch({ ...modeOverrides }),
    };
    onUpdateOverrides(nextDual, activePresetId, true);
  };

  const applySeedColor = (seedHex: string) => {
    const normalized = seedHex.trim().toLowerCase();
    if (!isValidHexColor(normalized)) return;
    const palette = generatePaletteFromSeedColor(normalized, currentMode);
    patchMode((prev) => ({
      ...prev,
      bg: palette.bg,
      surface: palette.surface,
      elevated: palette.elevated,
      text: palette.text,
      accent: palette.accent,
      board: palette.board,
      pieces: palette.pieces,
    }));
  };

  const setBoardColor = (key: keyof ThemeBoardOverride, hex: string | undefined) => {
    patchMode((prev) => {
      const nextBoard: ThemeBoardOverride = { ...(prev.board ?? {}) };
      if (hex) {
        nextBoard[key] = hex;
      } else {
        delete nextBoard[key];
      }
      if (!nextBoard.light && !nextBoard.dark && !nextBoard.frame) {
        const { board: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, board: nextBoard };
    });
  };

  const setPieceColor = (key: keyof ThemePieceOverride, hex: string | undefined) => {
    patchMode((prev) => {
      const nextPieces: ThemePieceOverride = { ...(prev.pieces ?? {}) };
      if (hex) {
        nextPieces[key] = hex;
      } else {
        delete nextPieces[key];
      }
      if (
        !nextPieces.whiteFill &&
        !nextPieces.whiteStroke &&
        !nextPieces.blackFill &&
        !nextPieces.blackStroke
      ) {
        const { pieces: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, pieces: nextPieces };
    });
  };

  const handleSaveNewPreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    const preset: SavedThemePreset = {
      id: createPresetId(),
      name: trimmed.slice(0, 48),
      baseFamily: currentFamily,
      boardPalette,
      overrides: cloneDualModeOverrides(customThemeOverrides),
      updatedAt: Date.now(),
    };
    onSavePreset(preset);
    setPresetName('');
  };

  const activePreset = activePresetId
    ? customThemePresets.find((p) => p.id === activePresetId) ?? null
    : null;

  return (
    <section
      className={`lr-bevel-card rounded-xl transition-shadow ${
        customThemeActive ? 'ring-1 ring-[var(--color-brass)]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 p-4 sm:px-5">
        <button
          type="button"
          data-testid="theme-editor-toggle"
          aria-expanded={expanded}
          aria-controls="theme-editor-panel-body"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left transition-colors hover:opacity-90"
        >
          <SlidersHorizontal
            className="h-4 w-4 shrink-0 text-[var(--color-brass-text)]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
              Custom theme
            </h2>
            <p className="text-xs text-[var(--color-ivory-muted)]">
              Create your own colors, gradients, and wallpaper.
            </p>
          </div>
        </button>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            data-testid="custom-theme-activate-btn"
            aria-pressed={customThemeActive}
            onClick={() => onToggleCustomActive(!customThemeActive)}
            className={`lr-press inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
              customThemeActive
                ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
            }`}
          >
            {customThemeActive ? 'Active' : 'Use custom'}
          </button>
          <button
            type="button"
            aria-label={expanded ? 'Collapse custom theme' : 'Expand custom theme'}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)]/60 hover:text-[var(--color-ivory)]"
          >
            {expanded ? (
              <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div
          id="theme-editor-panel-body"
          data-testid="theme-editor-body"
          className="flex flex-col gap-5 border-t border-[var(--color-parlor-border)] p-4 sm:p-5"
        >
          {/* Active Editing Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--color-ivory-muted)]">
              <span className="font-semibold text-[var(--color-ivory)]">
                Editing {modeLabel} mode
              </span>{' '}
              — Dark and Light save separately.
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                data-testid="theme-editor-reset-mode"
                disabled={!hasModeEdits}
                onClick={() => {
                  onUpdateOverrides(
                    { ...customThemeOverrides, [currentMode]: {} },
                    activePresetId,
                    customThemeActive
                  );
                  onNotify(`Reset ${modeLabel} mode customizations`);
                }}
                className="lr-press inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset {modeLabel}
              </button>
              <button
                type="button"
                data-testid="theme-editor-reset-all"
                disabled={!hasAnyEdits && !activePresetId && !customThemeActive}
                onClick={() => {
                  onUpdateOverrides(emptyDualModeOverrides(), null, false);
                  onNotify('Cleared custom theme');
                }}
                className="lr-press inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-semibold text-[var(--color-ivory-muted)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)] disabled:opacity-40"
              >
                Reset all
              </button>
            </div>
          </div>

          {/* 1. Unified Color Chooser (automatically builds the entire theme palette) */}
          <div className="flex flex-col gap-3 border-t border-[var(--color-parlor-border)] pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ivory-muted)]">
                  Color palette
                </h3>
                <p className="text-xs text-[var(--color-ivory-subtle)]">
                  Choose a single color and the background, cards, text, accents, and board update automatically.
                </p>
              </div>
              <p
                data-testid="theme-editor-contrast"
                className={`font-mono-tabular text-xs font-medium ${
                  lowContrast ? 'text-[var(--color-crimson-accent)]' : 'text-[var(--color-ivory-muted)]'
                }`}
              >
                Contrast {contrastRatio.toFixed(1)}:1
                {lowContrast ? ' · Low' : ''}
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {/* Quick swatches */}
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick color palette swatches">
                {CURATED_SEED_COLORS.map((swatch) => {
                  const selected = effectiveAccent.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      data-testid={`editor-swatch-${swatch.label.toLowerCase()}`}
                      title={swatch.label}
                      aria-label={`Apply ${swatch.label} color palette`}
                      aria-pressed={selected}
                      onClick={() => applySeedColor(swatch.hex)}
                      className={`lr-press h-8 w-8 rounded-full border transition-transform ${
                        selected
                          ? 'scale-110 border-[var(--color-ivory)] ring-2 ring-[var(--color-brass)]'
                          : 'border-[var(--color-parlor-border-strong)] hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    />
                  );
                })}
              </div>

              {/* Custom seed color picker */}
              <div className="flex shrink-0 items-center gap-2">
                <input
                  type="color"
                  data-testid="editor-seed-picker"
                  aria-label="Choose custom palette color"
                  value={isValidHexColor(effectiveAccent) ? effectiveAccent.toLowerCase() : '#c89b4b'}
                  onChange={(e) => {
                    const next = e.target.value.toLowerCase();
                    setSeedDraft(next);
                    applySeedColor(next);
                  }}
                  className="h-9 w-10 shrink-0 cursor-pointer rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-0.5"
                />
                <input
                  type="text"
                  data-testid="editor-seed-hex"
                  aria-label="Custom palette hex color"
                  value={seedDraft}
                  spellCheck={false}
                  maxLength={7}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSeedDraft(raw);
                    if (isValidHexColor(raw)) {
                      applySeedColor(raw);
                    }
                  }}
                  onBlur={() => {
                    if (!isValidHexColor(seedDraft)) {
                      setSeedDraft(effectiveAccent.toLowerCase());
                    }
                  }}
                  className="font-mono-tabular h-9 w-24 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
                />
              </div>
            </div>

            {/* Live generated palette strip */}
            <div
              className="flex h-6 w-full overflow-hidden rounded-lg border border-[var(--color-parlor-border)]"
              aria-hidden="true"
            >
              <span className="h-full flex-1" style={{ backgroundColor: effectiveBg }} title="Background" />
              <span className="h-full flex-1" style={{ backgroundColor: effectiveSurface }} title="Surface" />
              <span className="h-full flex-1" style={{ backgroundColor: effectiveElevated }} title="Elevated" />
              <span className="h-full flex-1" style={{ backgroundColor: effectiveAccent }} title="Accent" />
              <span className="h-full flex-1" style={{ backgroundColor: effectiveText }} title="Text" />
            </div>

            {/* Optional collapsed fine-tuning drawer */}
            <div>
              <button
                type="button"
                data-testid="editor-finetune-toggle"
                aria-expanded={showFineTune}
                onClick={() => setShowFineTune((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
              >
                {showFineTune ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Fine-tune individual colors</span>
              </button>

              {showFineTune && (
                <div className="mt-3 flex flex-col gap-4 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)]/50 p-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <ColorField
                      label="Background"
                      value={modeOverrides.bg}
                      fallback={baseChrome.bg}
                      testId="editor-color-bg"
                      onChange={(hex) => patchMode((prev) => ({ ...prev, bg: hex }))}
                      onClear={() =>
                        patchMode((prev) => {
                          const { bg: _r, ...rest } = prev;
                          return rest;
                        })
                      }
                    />
                    <ColorField
                      label="Surface"
                      value={modeOverrides.surface}
                      fallback={baseChrome.surface}
                      testId="editor-color-surface"
                      onChange={(hex) => patchMode((prev) => ({ ...prev, surface: hex }))}
                      onClear={() =>
                        patchMode((prev) => {
                          const { surface: _r, ...rest } = prev;
                          return rest;
                        })
                      }
                    />
                    <ColorField
                      label="Elevated"
                      value={modeOverrides.elevated}
                      fallback={baseChrome.elevated}
                      testId="editor-color-elevated"
                      onChange={(hex) => patchMode((prev) => ({ ...prev, elevated: hex }))}
                      onClear={() =>
                        patchMode((prev) => {
                          const { elevated: _r, ...rest } = prev;
                          return rest;
                        })
                      }
                    />
                    <ColorField
                      label="Text"
                      value={modeOverrides.text}
                      fallback={baseChrome.text}
                      testId="editor-color-text"
                      onChange={(hex) => patchMode((prev) => ({ ...prev, text: hex }))}
                      onClear={() =>
                        patchMode((prev) => {
                          const { text: _r, ...rest } = prev;
                          return rest;
                        })
                      }
                    />
                    <ColorField
                      label="Accent"
                      value={modeOverrides.accent}
                      fallback={baseChrome.accent}
                      testId="editor-color-accent"
                      onChange={(hex) => patchMode((prev) => ({ ...prev, accent: hex }))}
                      onClear={() =>
                        patchMode((prev) => {
                          const { accent: _r, ...rest } = prev;
                          return rest;
                        })
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-[var(--color-parlor-border)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
                    <ColorField
                      label="Light squares"
                      value={modeOverrides.board?.light}
                      fallback={baseBoard.light}
                      testId="editor-board-light"
                      onChange={(hex) => setBoardColor('light', hex)}
                      onClear={() => setBoardColor('light', undefined)}
                    />
                    <ColorField
                      label="Dark squares"
                      value={modeOverrides.board?.dark}
                      fallback={baseBoard.dark}
                      testId="editor-board-dark"
                      onChange={(hex) => setBoardColor('dark', hex)}
                      onClear={() => setBoardColor('dark', undefined)}
                    />
                    <ColorField
                      label="Board frame"
                      value={modeOverrides.board?.frame}
                      fallback={baseBoard.frame}
                      testId="editor-board-frame"
                      onChange={(hex) => setBoardColor('frame', hex)}
                      onClear={() => setBoardColor('frame', undefined)}
                    />
                    <div className="hidden lg:block" aria-hidden="true" />
                    <ColorField
                      label="White pieces"
                      value={modeOverrides.pieces?.whiteFill}
                      fallback={basePieces.whiteFill}
                      testId="editor-piece-w-fill"
                      onChange={(hex) => setPieceColor('whiteFill', hex)}
                      onClear={() => setPieceColor('whiteFill', undefined)}
                    />
                    <ColorField
                      label="White outline"
                      value={modeOverrides.pieces?.whiteStroke}
                      fallback={basePieces.whiteStroke}
                      testId="editor-piece-w-stroke"
                      onChange={(hex) => setPieceColor('whiteStroke', hex)}
                      onClear={() => setPieceColor('whiteStroke', undefined)}
                    />
                    <ColorField
                      label="Black pieces"
                      value={modeOverrides.pieces?.blackFill}
                      fallback={basePieces.blackFill}
                      testId="editor-piece-b-fill"
                      onChange={(hex) => setPieceColor('blackFill', hex)}
                      onClear={() => setPieceColor('blackFill', undefined)}
                    />
                    <ColorField
                      label="Black outline"
                      value={modeOverrides.pieces?.blackStroke}
                      fallback={basePieces.blackStroke}
                      testId="editor-piece-b-stroke"
                      onChange={(hex) => setPieceColor('blackStroke', hex)}
                      onClear={() => setPieceColor('blackStroke', undefined)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Background Gradient */}
          <div className="flex flex-col gap-3 border-t border-[var(--color-parlor-border)] pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ivory-muted)]">
              Background gradient
            </h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:items-end">
              <div
                className="inline-flex rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-1 gap-1"
                role="group"
                aria-label="Background gradient style"
              >
                {GRADIENT_STYLES.map((opt) => {
                  const active = gradientStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`editor-gradient-${opt.id}`}
                      onClick={() =>
                        patchMode((prev) => {
                          if (opt.id === 'none') {
                            const { gradient: _r, ...rest } = prev;
                            return rest;
                          }
                          return {
                            ...prev,
                            gradient: {
                              style: opt.id,
                              endColor: prev.gradient?.endColor ?? baseChrome.surface,
                              angle: prev.gradient?.angle ?? 145,
                            },
                          };
                        })
                      }
                      className={`lr-press flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                          : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {gradientStyle !== 'none' && (
                <ColorField
                  label="End color"
                  value={modeOverrides.gradient?.endColor}
                  fallback={gradientEndColor}
                  testId="editor-gradient-end"
                  onChange={(hex) =>
                    patchMode((prev) => ({
                      ...prev,
                      gradient: {
                        style: prev.gradient?.style ?? gradientStyle,
                        endColor: hex,
                        angle: prev.gradient?.angle ?? gradientAngle,
                      },
                    }))
                  }
                />
              )}

              {gradientStyle === 'linear' && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[var(--color-ivory-muted)]">
                    <label htmlFor="editor-gradient-angle">Angle</label>
                    <span className="font-mono-tabular text-[var(--color-ivory)]">
                      {gradientAngle}°
                    </span>
                  </div>
                  <input
                    id="editor-gradient-angle"
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={gradientAngle}
                    onChange={(e) => {
                      const nextAngle = Number(e.target.value);
                      patchMode((prev) => ({
                        ...prev,
                        gradient: {
                          style: 'linear',
                          endColor: prev.gradient?.endColor ?? gradientEndColor,
                          angle: nextAngle,
                        },
                      }));
                    }}
                    className="lr-slider"
                    style={{ '--slider-pct': `${(gradientAngle / 360) * 100}%` } as React.CSSProperties}
                  />
                </div>
              )}
            </div>
          </div>

          {/* 3. Wallpaper Pattern */}
          <div className="flex flex-col gap-3 border-t border-[var(--color-parlor-border)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ivory-muted)]">
                Wallpaper
              </h3>
              {wallpaperStyle !== 'none' && (
                <div className="flex w-full max-w-xs items-center gap-3">
                  <label
                    htmlFor="editor-wallpaper-opacity"
                    className="shrink-0 whitespace-nowrap text-[11px] font-medium text-[var(--color-ivory-muted)]"
                  >
                    Opacity
                  </label>
                  <input
                    id="editor-wallpaper-opacity"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={wallpaperOpacity}
                    onChange={(e) => {
                      const nextOpacity = Number(e.target.value);
                      patchMode((prev) => ({
                        ...prev,
                        wallpaper: {
                          style: prev.wallpaper?.style ?? wallpaperStyle,
                          opacity: nextOpacity,
                        },
                      }));
                    }}
                    className="lr-slider"
                    style={{ '--slider-pct': `${wallpaperOpacity}%` } as React.CSSProperties}
                  />
                  <span className="font-mono-tabular w-9 shrink-0 text-right text-xs text-[var(--color-ivory)]">
                    {wallpaperOpacity}%
                  </span>
                </div>
              )}
            </div>

            <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
              <div className="grid min-w-[540px] grid-cols-7 gap-2">
                {WALLPAPER_STYLES.map((wp) => {
                  const active = wallpaperStyle === wp.id;
                  const previewBg = buildWallpaperCss(
                    wp.id,
                    currentMode,
                    wp.id === 'none' ? 0 : wp.id === 'gradient' ? Math.max(70, wallpaperOpacity) : Math.max(55, wallpaperOpacity)
                  );
                  const previewSize = buildWallpaperSizeCss(wp.id);
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      data-testid={`editor-wallpaper-${wp.id}`}
                      aria-pressed={active}
                      onClick={() =>
                        patchMode((prev) => {
                          if (wp.id === 'none') {
                            const { wallpaper: _r, ...rest } = prev;
                            return rest;
                          }
                          return {
                            ...prev,
                            wallpaper: {
                              style: wp.id,
                              opacity: prev.wallpaper?.opacity ?? wallpaperOpacity,
                            },
                          };
                        })
                      }
                      className={`lr-press flex flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors ${
                        active
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-1 ring-[var(--color-brass)]'
                          : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] hover:border-[var(--color-brass)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="block h-8 w-full rounded border border-[var(--color-parlor-border)]"
                        style={{
                          backgroundColor: effectiveBg,
                          backgroundImage: previewBg,
                          backgroundSize: previewSize,
                          backgroundRepeat: wp.id === 'gradient' ? 'no-repeat' : 'repeat',
                        }}
                      />
                      <span className="truncate whitespace-nowrap text-[11px] font-medium text-[var(--color-ivory)]">
                        {wp.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. Saved Presets */}
          <div className="flex flex-col gap-3 border-t border-[var(--color-parlor-border)] pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ivory-muted)]">
              Saved presets
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                data-testid="theme-preset-name-input"
                value={presetName}
                maxLength={48}
                onChange={(e) => setPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSaveNewPreset();
                  }
                }}
                placeholder="Preset name (e.g., Ocean Night)"
                aria-label="New theme preset name"
                className="h-9 min-w-[200px] flex-1 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              <button
                type="button"
                data-testid="theme-preset-save-btn"
                disabled={presetName.trim().length === 0}
                onClick={handleSaveNewPreset}
                className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[var(--color-brass-ink)] disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Save
              </button>
              {activePreset && (
                <button
                  type="button"
                  data-testid="theme-preset-update-btn"
                  onClick={() => onUpdatePreset(activePreset.id)}
                  className="lr-press inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3.5 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  Update &ldquo;{activePreset.name}&rdquo;
                </button>
              )}
            </div>

            {customThemePresets.length === 0 ? (
              <p className="text-xs text-[var(--color-ivory-subtle)]">
                No saved presets yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--color-parlor-border)] border-t border-[var(--color-parlor-border)]">
                {customThemePresets.map((preset) => {
                  const isActive = preset.id === activePresetId;
                  const swatchBg = preset.overrides[currentMode].bg ?? baseChrome.bg;
                  const swatchAccent = preset.overrides[currentMode].accent ?? baseChrome.accent;
                  return (
                    <div
                      key={preset.id}
                      data-testid={`theme-preset-row-${preset.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-6 w-9 shrink-0 overflow-hidden rounded border border-[var(--color-parlor-border-strong)]"
                        >
                          <span className="h-full w-1/2" style={{ backgroundColor: swatchBg }} />
                          <span className="h-full w-1/2" style={{ backgroundColor: swatchAccent }} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                            {preset.name}
                            {isActive && (
                              <span className="ml-2 font-medium text-[var(--color-brass-text)]">
                                Active
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onApplyPreset(preset)}
                          className={`lr-press inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border px-3 text-xs font-semibold ${
                            isActive
                              ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-brass-text)]'
                              : 'border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                          }`}
                        >
                          {isActive ? 'Applied' : 'Apply'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete preset ${preset.name}`}
                          onClick={() => onDeletePreset(preset.id)}
                          className="lr-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
