import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_FAMILIES,
  THEME_TRIADS,
  getThemeTriad,
  getThemeTriadId,
  nextThemeMode,
  resolveEffectiveBoardPalette,
  sanitizeBoardPaletteChoice,
  sanitizeColorMode,
  sanitizeThemeFamily,
  sanitizeThemeMode,
  toggleColorMode,
  toggleThemeMode,
  type ColorMode,
  type ThemeFamily,
} from './themeTriads';
import {
  buildCanvasGradientCss,
  buildOverrideCssVarMap,
  buildWallpaperCss,
  buildWallpaperSizeCss,
  computeContrastRatio,
  generatePaletteFromSeedColor,
  hasActiveModeOverrides,
  pickAccessibleInk,
  sanitizeDualModeOverrides,
  sanitizeSavedThemePresets,
} from './themeEditor';
import { PIECE_STYLES, sanitizePieceStyle } from './storage';

describe('themeTriads dual-mode architecture and independent themes', () => {
  it('defines 14 complete theme triads covering all 7 theme families in both dark and light modes', () => {
    assert.equal(THEME_FAMILIES.length, 7);
    assert.equal(THEME_TRIADS.length, 14);

    const families: ThemeFamily[] = [
      'parlor',
      'emerald',
      'amoled',
      'orange',
      'slate',
      'crimson',
      'lavender',
    ];
    for (const fam of families) {
      const darkTriad = getThemeTriad(fam, 'dark');
      const lightTriad = getThemeTriad(fam, 'light');

      assert.equal(darkTriad.family, fam);
      assert.equal(darkTriad.mode, 'dark');
      assert.equal(darkTriad.isDark, true);

      assert.equal(lightTriad.family, fam);
      assert.equal(lightTriad.mode, 'light');
      assert.equal(lightTriad.isDark, false);

      assert.ok(darkTriad.chromePreview.bg);
      assert.ok(lightTriad.chromePreview.bg);
      assert.notEqual(darkTriad.chromePreview.bg, lightTriad.chromePreview.bg);
    }
  });

  it('preserves legacy theme aliases for backward compatibility', () => {
    const legacyDark = getThemeTriad('dark');
    const legacyLight = getThemeTriad('light');
    const legacyAmoled = getThemeTriad('amoled');
    const legacyTournament = getThemeTriad('tournament');
    const legacySlate = getThemeTriad('slate');

    assert.equal(legacyDark.id, 'parlor-dark');
    assert.equal(legacyLight.id, 'parlor-light');
    assert.equal(legacyAmoled.id, 'amoled-dark');
    assert.equal(legacyTournament.id, 'orange-dark');
    assert.equal(legacySlate.id, 'slate-light');

    assert.equal(legacyDark.defaultBoard, 'walnut');
    assert.equal(legacyLight.defaultBoard, 'walnut');
    assert.equal(legacyAmoled.defaultBoard, 'midnight');
    assert.equal(legacyTournament.defaultBoard, 'orange');
    assert.equal(legacySlate.defaultBoard, 'slate');
  });

  it('toggles strictly between dark and light modes for the current theme', () => {
    assert.equal(toggleColorMode('dark'), 'light');
    assert.equal(toggleColorMode('light'), 'dark');

    assert.equal(toggleThemeMode('parlor-dark'), 'parlor-light');
    assert.equal(toggleThemeMode('parlor-light'), 'parlor-dark');
    assert.equal(toggleThemeMode('orange-dark'), 'orange-light');
    assert.equal(toggleThemeMode('orange-light'), 'orange-dark');
    assert.equal(toggleThemeMode('amoled-dark'), 'amoled-light');
    assert.equal(toggleThemeMode('amoled-light'), 'amoled-dark');
    assert.equal(toggleThemeMode('slate-light'), 'slate-dark');
    assert.equal(toggleThemeMode('slate-dark'), 'slate-light');
    assert.equal(toggleThemeMode('crimson-dark'), 'crimson-light');
    assert.equal(toggleThemeMode('emerald-light'), 'emerald-dark');
    assert.equal(toggleThemeMode('lavender-dark'), 'lavender-light');

    assert.equal(nextThemeMode('parlor-dark'), 'parlor-light');
    assert.equal(nextThemeMode('parlor-light'), 'parlor-dark');
  });

  it('preserves active dark/light mode across theme family switches', () => {
    const modeDark: ColorMode = 'dark';
    assert.equal(getThemeTriadId('slate', modeDark), 'slate-dark');
    assert.equal(getThemeTriad('slate', modeDark).isDark, true);
    assert.equal(getThemeTriadId('crimson', modeDark), 'crimson-dark');
    assert.equal(getThemeTriadId('emerald', modeDark), 'emerald-dark');
    assert.equal(getThemeTriadId('lavender', modeDark), 'lavender-dark');

    const modeLight: ColorMode = 'light';
    assert.equal(getThemeTriadId('orange', modeLight), 'orange-light');
    assert.equal(getThemeTriad('orange', modeLight).isDark, false);
    assert.equal(getThemeTriadId('crimson', modeLight), 'crimson-light');
    assert.equal(getThemeTriadId('emerald', modeLight), 'emerald-light');
    assert.equal(getThemeTriadId('lavender', modeLight), 'lavender-light');
  });

  it('respects explicit board palette overrides and pairs default boards accurately', () => {
    assert.equal(resolveEffectiveBoardPalette('amoled-dark', 'match'), 'midnight');
    assert.equal(resolveEffectiveBoardPalette('orange-light', 'match'), 'orange');
    assert.equal(resolveEffectiveBoardPalette('slate-dark', 'match'), 'slate');
    assert.equal(resolveEffectiveBoardPalette('parlor-light', 'match'), 'walnut');
    assert.equal(resolveEffectiveBoardPalette('crimson-dark', 'match'), 'crimson');
    assert.equal(resolveEffectiveBoardPalette('emerald-light', 'match'), 'emerald');
    assert.equal(resolveEffectiveBoardPalette('lavender-dark', 'match'), 'lavender');

    assert.equal(resolveEffectiveBoardPalette('parlor-dark', 'emerald'), 'emerald');
    assert.equal(resolveEffectiveBoardPalette('slate-light', 'ocean'), 'ocean');
    assert.equal(resolveEffectiveBoardPalette('parlor-dark', 'crimson'), 'crimson');
    assert.equal(resolveEffectiveBoardPalette('parlor-dark', 'emerald'), 'emerald');
    assert.equal(resolveEffectiveBoardPalette('parlor-dark', 'lavender'), 'lavender');
    assert.equal(resolveEffectiveBoardPalette('parlor-dark', undefined), 'walnut');
  });

  it('sanitizes invalid or corrupted inputs safely', () => {
    assert.equal(sanitizeThemeFamily('unknown'), 'parlor');
    assert.equal(sanitizeThemeFamily('orange'), 'orange');
    assert.equal(sanitizeThemeFamily('tournament'), 'orange');
    assert.equal(sanitizeThemeFamily('slate-dark'), 'slate');
    assert.equal(sanitizeThemeFamily('crimson-light'), 'crimson');
    assert.equal(sanitizeThemeFamily('emerald'), 'emerald');
    assert.equal(sanitizeThemeFamily('lavender-dark'), 'lavender');

    assert.equal(sanitizeColorMode('unknown'), 'dark');
    assert.equal(sanitizeColorMode('light'), 'light');
    assert.equal(sanitizeColorMode(123, 'light'), 'light');

    assert.equal(sanitizeThemeMode('unknown'), 'parlor-dark');
    assert.equal(sanitizeThemeMode('orange-light'), 'orange-light');
    assert.equal(sanitizeThemeMode('crimson-dark'), 'crimson-dark');
    assert.equal(sanitizeThemeMode('amoled'), 'amoled');

    assert.equal(sanitizeBoardPaletteChoice('bogus'), 'match');
    assert.equal(sanitizeBoardPaletteChoice('orange'), 'orange');
    assert.equal(sanitizeBoardPaletteChoice('tournament'), 'tournament');
    assert.equal(sanitizeBoardPaletteChoice('crimson'), 'crimson');
    assert.equal(sanitizeBoardPaletteChoice('emerald'), 'emerald');
    assert.equal(sanitizeBoardPaletteChoice('lavender'), 'lavender');
  });
});

describe('themeEditor overrides, contrast math, CSS builders, and presets', () => {
  it('sanitizes dual-mode overrides and isolates dark/light buckets', () => {
    const cleaned = sanitizeDualModeOverrides({
      dark: {
        bg: '#121018',
        surface: 'not-a-color',
        accent: '#AABBCC',
        gradient: { style: 'linear', endColor: '#221133', angle: 999 },
        wallpaper: { style: 'lattice', opacity: -10 },
        board: { light: '#eee8d5', dark: 'invalid' },
        pieces: { whiteFill: '#ffffff', blackStroke: '#00ff00' },
      },
      light: {
        bg: '#faf6ef',
        wallpaper: { style: 'bogus', opacity: 140 },
      },
    });
    const legacyGrain = sanitizeDualModeOverrides({
      dark: { wallpaper: { style: 'grain', opacity: 50 } },
    });
    assert.equal(legacyGrain.dark.wallpaper?.style, 'grid');
    assert.equal(legacyGrain.dark.wallpaper?.opacity, 50);

    assert.equal(cleaned.dark.bg, '#121018');
    assert.equal(cleaned.dark.surface, undefined);
    assert.equal(cleaned.dark.accent, '#aabbcc');
    assert.equal(cleaned.dark.gradient?.angle, 360);
    assert.equal(cleaned.dark.wallpaper?.style, 'lattice');
    assert.equal(cleaned.dark.wallpaper?.opacity, 0);
    assert.equal(cleaned.dark.board?.light, '#eee8d5');
    assert.equal(cleaned.dark.board?.dark, undefined);
    assert.equal(cleaned.dark.pieces?.whiteFill, '#ffffff');
    assert.equal(cleaned.dark.pieces?.blackStroke, '#00ff00');

    assert.equal(cleaned.light.bg, '#faf6ef');
    assert.equal(cleaned.light.wallpaper?.style, 'none');
    assert.equal(cleaned.light.wallpaper?.opacity, 100);
    assert.equal(hasActiveModeOverrides(cleaned.dark), true);
    assert.equal(hasActiveModeOverrides(cleaned.light), true);
    assert.equal(hasActiveModeOverrides({}), false);
  });

  it('computes WCAG contrast ratios and accessible ink colors', () => {
    assert.ok(computeContrastRatio('#000000', '#ffffff') > 20);
    assert.equal(computeContrastRatio('#ffffff', '#ffffff'), 1);
    assert.equal(pickAccessibleInk('#ffffff'), '#14100d');
    assert.equal(pickAccessibleInk('#111111'), '#ffffff');
  });

  it('builds safe CSS gradients, wallpapers, and override variable maps without external URLs', () => {
    const wpNone = buildWallpaperCss('none', 'dark', 50);
    assert.equal(wpNone, 'none');

    const wpGrid = buildWallpaperCss('grid', 'dark', 45);
    assert.ok(wpGrid.includes('linear-gradient(to right,'));
    assert.ok(wpGrid.includes('linear-gradient(to bottom,'));
    assert.equal(buildWallpaperSizeCss('grid'), '28px 28px');
    assert.equal(/url\(["']?https?:/i.test(wpGrid), false);

    const grad = buildCanvasGradientCss(
      { bg: '#101010', gradient: { style: 'linear', endColor: '#302040', angle: 120 } },
      '#000000'
    );
    assert.equal(grad, 'linear-gradient(120deg, #101010 0%, #302040 100%)');

    const vars = buildOverrideCssVarMap(
      {
        bg: '#151218',
        accent: '#e06d78',
        gradient: { style: 'radial', endColor: '#301a22' },
        wallpaper: { style: 'dots', opacity: 40 },
        board: { light: '#eed9da', frame: '#38181d' },
        pieces: { whiteFill: '#fcf7f8' },
      },
      'dark',
      '#170e10'
    );
    assert.equal(vars['--color-parlor-bg'], '#151218');
    assert.equal(vars['--color-brass'], '#e06d78');
    assert.equal(vars['--board-light-custom'], '#eed9da');
    assert.equal(vars['--board-frame-custom'], '#38181d');
    assert.equal(vars['--piece-w-fill'], '#fcf7f8');
    assert.ok(vars['--lr-canvas-bg-image']?.includes('radial-gradient'));
    assert.ok(vars['--lr-wallpaper-image']?.includes('radial-gradient'));
    assert.equal(vars['--lr-wallpaper-size'], '20px 20px');
  });

  it('sanitizes saved theme presets and drops malformed entries', () => {
    const presets = sanitizeSavedThemePresets(
      [
        {
          id: 'p1',
          name: 'Crimson Dusk',
          baseFamily: 'crimson',
          boardPalette: 'crimson',
          overrides: { dark: { accent: '#ff5566' }, light: {} },
          updatedAt: 100,
        },
        { id: '', name: 'Missing ID' },
        null,
      ],
      sanitizeThemeFamily,
      sanitizeBoardPaletteChoice
    );
    assert.equal(presets.length, 1);
    assert.equal(presets[0].name, 'Crimson Dusk');
    assert.equal(presets[0].baseFamily, 'crimson');
    assert.equal(presets[0].overrides.dark.accent, '#ff5566');
  });

  it('generates cohesive, contrast-safe palettes from a single seed color', () => {
    const darkPalette = generatePaletteFromSeedColor('#3b82f6', 'dark');
    assert.ok(darkPalette.bg && darkPalette.surface && darkPalette.elevated);
    assert.ok(darkPalette.text && darkPalette.accent && darkPalette.board && darkPalette.pieces);
    assert.ok(computeContrastRatio(darkPalette.text, darkPalette.bg) >= 7);
    assert.ok(computeContrastRatio(darkPalette.accent, darkPalette.surface) >= 4.5);

    const vars = buildOverrideCssVarMap(
      { ...darkPalette, wallpaper: { style: 'gradient', opacity: 50 } },
      'dark',
      '#000000'
    );
    assert.ok(vars['--piece-w-stroke'] && vars['--piece-b-stroke']);
    assert.ok(vars['--piece-w-detail'] && vars['--piece-b-detail']);
    assert.ok(vars['--lr-board-last-light'] && vars['--lr-board-sel-ring']);
    assert.ok(vars['--lr-board-dot-light'] && vars['--lr-board-ring-dark']);
    assert.ok(vars['--lr-wallpaper-image']?.includes('radial-gradient'));
    assert.equal(vars['--lr-wallpaper-size'], '100% 100%');

    const lightPalette = generatePaletteFromSeedColor('#10b981', 'light');
    assert.ok(lightPalette.bg && lightPalette.surface && lightPalette.elevated);
    assert.ok(lightPalette.text && lightPalette.accent && lightPalette.board && lightPalette.pieces);
    assert.ok(computeContrastRatio(lightPalette.text, lightPalette.bg) >= 7);
    assert.ok(computeContrastRatio(lightPalette.accent, lightPalette.surface) >= 4.5);

    const amoledSeed = generatePaletteFromSeedColor('#0a0a0a', 'dark');
    assert.equal(amoledSeed.bg, '#000000');
    assert.ok(computeContrastRatio(amoledSeed.text!, amoledSeed.bg) >= 12);
  });

  it('validates supported piece styles and falls back safely to classic', () => {
    assert.deepEqual(
      PIECE_STYLES.map((s) => s.id),
      ['classic', 'royal', 'chessnut', 'kosal', 'fantasy', 'spatial']
    );
    assert.equal(sanitizePieceStyle('classic'), 'classic');
    assert.equal(sanitizePieceStyle('royal'), 'royal');
    assert.equal(sanitizePieceStyle('chessnut'), 'chessnut');
    assert.equal(sanitizePieceStyle('kosal'), 'kosal');
    assert.equal(sanitizePieceStyle('fantasy'), 'fantasy');
    assert.equal(sanitizePieceStyle('spatial'), 'spatial');
    assert.equal(sanitizePieceStyle('celtic'), 'classic');
    assert.equal(sanitizePieceStyle('merida'), 'classic');
    assert.equal(sanitizePieceStyle('unknown'), 'classic');
    assert.equal(sanitizePieceStyle(undefined), 'classic');
    assert.equal(sanitizePieceStyle(42), 'classic');
  });
});
