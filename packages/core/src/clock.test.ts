import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OTB_CLOCK_PRESETS,
  createClockState,
  createStandaloneClock,
  formatClockMs,
  pauseClock,
  resetStandaloneClock,
  resolveFlagFallResult,
  startOrResumeClock,
  switchClockTurn,
  tapStandaloneClock,
  tickClock,
  tickStandaloneClock,
  toggleStandaloneClockLock,
  toggleStandaloneClockPause,
} from './clock.ts';

test('clock applies increment to mover and switches active turn', () => {
  let clock = createClockState('blitz_3_2');
  assert.equal(clock.whiteMs, 180_000);
  assert.equal(clock.blackMs, 180_000);

  // Start clock on move 1 (white moves at t=1000)
  clock = switchClockTurn(clock, 1000, 'black');
  assert.equal(clock.whiteMs, 182_000);
  assert.equal(clock.activeColor, 'black');
  assert.equal(clock.running, true);

  // Black thinks for 5s and moves at t=6000
  clock = switchClockTurn(clock, 6000, 'white');
  assert.equal(clock.blackMs, 177_000);
  assert.equal(clock.activeColor, 'white');
});

test('pause and resume never deduct elapsed time while paused', () => {
  let clock = createClockState('bullet_1_0');
  clock = startOrResumeClock(clock, 1000);
  clock = pauseClock(clock, 4000); // 3s elapsed
  assert.equal(clock.whiteMs, 57_000);

  // 20s pass while paused
  clock = tickClock(clock, 24_000);
  assert.equal(clock.whiteMs, 57_000);

  clock = startOrResumeClock(clock, 24_000);
  clock = tickClock(clock, 26_000); // 2s elapsed after resume
  assert.equal(clock.whiteMs, 55_000);
});

test('detects flag-fall and resolves insufficient material draw vs timeout win', () => {
  let clock = createClockState('bullet_1_0');
  clock = startOrResumeClock(clock, 0);
  clock = tickClock(clock, 65_000);
  assert.equal(clock.whiteMs, 0);
  assert.equal(clock.flaggedColor, 'white');
  assert.equal(clock.running, false);

  // Black has only a king + bishop -> insufficient material draw
  assert.equal(resolveFlagFallResult('4k3/8/8/8/8/8/3b4/4K3 w - - 0 1', 'white'), 'draw');
  // Black has a rook -> Black wins on time
  assert.equal(resolveFlagFallResult('4k3/8/8/8/8/8/3r4/4K3 w - - 0 1', 'white'), 'black');
});

test('formatClockMs displays tabular MM:SS and tenths under 10 seconds', () => {
  assert.equal(formatClockMs(180_000), '03:00');
  assert.equal(formatClockMs(65_000), '01:05');
  assert.equal(formatClockMs(9_420), '0:09.4');
  assert.equal(formatClockMs(0), '0:00.0');
});

test('standalone OTB clock supports Fischer increment, move counters, pause, lock, reset, and flag', () => {
  assert.ok(OTB_CLOCK_PRESETS.length >= 6);
  let clock = createStandaloneClock({label: '3+2', initialMs: 180_000, bonusMs: 2_000, mode: 'fischer'});

  // Tapping Black before start starts White's clock (standard OTB)
  clock = tapStandaloneClock(clock, 'black', 1_000);
  assert.equal(clock.activeColor, 'white');
  assert.equal(clock.running, true);

  // White thinks 4s, taps White -> 180 - 4 + 2 = 178s, whiteMoves = 1, active = black
  clock = tapStandaloneClock(clock, 'white', 5_000);
  assert.equal(clock.whiteMs, 178_000);
  assert.equal(clock.whiteMoves, 1);
  assert.equal(clock.activeColor, 'black');

  // Tapping inactive side (white) is ignored
  const ignored = tapStandaloneClock(clock, 'white', 6_000);
  assert.equal(ignored, clock);

  // Pause & resume preserve exact elapsed time
  clock = toggleStandaloneClockPause(clock, 8_000); // Black spent 3s
  assert.equal(clock.paused, true);
  assert.equal(clock.blackMs, 177_000);
  clock = tickStandaloneClock(clock, 30_000);
  assert.equal(clock.blackMs, 177_000);

  // Lock blocks reset
  clock = toggleStandaloneClockLock(clock);
  assert.equal(resetStandaloneClock(clock), clock);
  clock = toggleStandaloneClockLock(clock);
  const reset = resetStandaloneClock(clock);
  assert.equal(reset.whiteMs, 180_000);
  assert.equal(reset.whiteMoves, 0);
  assert.equal(reset.activeColor, null);

  // Flag fall halts clock
  let fast = createStandaloneClock({initialMs: 5_000, bonusMs: 0, mode: 'fischer'});
  fast = tapStandaloneClock(fast, 'black', 0);
  fast = tickStandaloneClock(fast, 6_000);
  assert.equal(fast.whiteMs, 0);
  assert.equal(fast.flaggedColor, 'white');
  assert.equal(fast.running, false);
});

test('standalone OTB Bronstein delay refunds up to elapsed time only', () => {
  let clock = createStandaloneClock({label: '5+5B', initialMs: 300_000, bonusMs: 5_000, mode: 'bronstein'});
  clock = tapStandaloneClock(clock, 'black', 0);

  // White thinks only 2s -> gets full 2s back (stays 300_000, never exceeds)
  clock = tapStandaloneClock(clock, 'white', 2_000);
  assert.equal(clock.whiteMs, 300_000);

  // Black thinks 8s -> only 5s delay refunded (net -3s = 297_000)
  clock = tapStandaloneClock(clock, 'black', 10_000);
  assert.equal(clock.blackMs, 297_000);
});
