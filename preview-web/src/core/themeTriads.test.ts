import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_TRIADS,
  getThemeTriad,
  nextThemeMode,
  resolveEffectiveBoardPalette,
  sanitizeBoardPaletteChoice,
  sanitizeThemeMode,
} from './themeTriads';
import type { ThemeMode } from './storage';

describe('themeTriads unified cohesive themes', () => {
  it('defines 5 complete theme triads with preserved Parlor Dark & Light baselines', () => {
    assert.equal(THEME_TRIADS.length, 5);
    const dark = getThemeTriad('dark');
    const light = getThemeTriad('light');
    assert.equal(dark.defaultBoard, 'walnut');
    assert.equal(light.defaultBoard, 'walnut');
    assert.equal(dark.pieces.white.fill, '#F6F0E6');
    assert.equal(dark.pieces.black.fill, '#24201E');
    assert.equal(light.pieces.white.fill, '#F6F0E6');
    assert.equal(light.pieces.black.fill, '#24201E');
  });

  it('pairs Midnight, Tournament, and Nordic Slate themes with cohesive boards and distinct piece palettes', () => {
    assert.equal(resolveEffectiveBoardPalette('amoled', 'match'), 'midnight');
    assert.equal(resolveEffectiveBoardPalette('tournament', 'match'), 'tournament');
    assert.equal(resolveEffectiveBoardPalette('slate', 'match'), 'slate');

    const midnight = getThemeTriad('amoled');
    const tournament = getThemeTriad('tournament');
    const slate = getThemeTriad('slate');

    assert.equal(midnight.isDark, true);
    assert.equal(tournament.isDark, true);
    assert.equal(slate.isDark, false);
    assert.notEqual(midnight.pieces.white.fill, tournament.pieces.white.fill);
    assert.notEqual(midnight.pieces.black.stroke, slate.pieces.black.stroke);
  });

  it('respects explicit board palette overrides when not set to match', () => {
    assert.equal(resolveEffectiveBoardPalette('amoled', 'emerald'), 'emerald');
    assert.equal(resolveEffectiveBoardPalette('slate', 'ocean'), 'ocean');
    assert.equal(resolveEffectiveBoardPalette('dark', undefined), 'walnut');
  });

  it('cycles smoothly through all 5 themes and sanitizes invalid persisted values', () => {
    let cur: ThemeMode = sanitizeThemeMode('unknown');
    assert.ok(cur === 'dark');
    const visited = new Set<ThemeMode>([cur]);
    for (let i = 0; i < THEME_TRIADS.length; i++) {
      cur = nextThemeMode(cur);
      visited.add(cur);
    }
    assert.equal(visited.size, 5);
    assert.equal(sanitizeBoardPaletteChoice('bogus'), 'match');
    assert.equal(sanitizeBoardPaletteChoice('tournament'), 'tournament');
  });
});
