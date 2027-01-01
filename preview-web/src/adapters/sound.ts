/**
 * Gentle Web Audio synthesizer + safe opt-in haptics for chess cues.
 * Zero external audio assets required; fails quietly when audio or vibration is blocked.
 */
class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = false;
  private hapticsEnabled = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled || typeof navigator === 'undefined') {
      return;
    }
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (err) {
      console.warn('[sound] Vibration blocked or unsupported:', err);
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') {
      return null;
    }
    try {
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return null;
      }
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch((err) => {
          console.warn('[sound] AudioContext resume blocked:', err);
        });
      }
      return this.ctx;
    } catch (err) {
      console.warn('[sound] Failed to initialize AudioContext:', err);
      return null;
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playMove(): void {
    this.playTone(230, 145, 0.075, 0.09, 'triangle');
    this.vibrate(12);
  }

  playCastle(): void {
    this.playTone(240, 160, 0.07, 0.09, 'triangle', 0);
    this.playTone(280, 190, 0.08, 0.09, 'triangle', 0.09);
    this.vibrate([12, 35, 16]);
  }

  playPromotion(): void {
    this.playTone(392, 523, 0.12, 0.09, 'sine', 0);
    this.playTone(587, 784, 0.16, 0.09, 'triangle', 0.08);
    this.vibrate([15, 25, 25]);
  }

  playCapture(): void {
    this.playTone(300, 110, 0.11, 0.13, 'triangle');
    this.playTone(540, 240, 0.045, 0.045, 'square');
    this.vibrate(24);
  }

  playCheck(): void {
    this.playTone(520, 440, 0.14, 0.1, 'sine');
    this.playTone(660, 580, 0.12, 0.07, 'triangle', 0.06);
    this.vibrate([20, 30, 20]);
  }

  playLowTime(): void {
    this.playTone(880, 780, 0.055, 0.05, 'sine');
  }

  playPuzzleSolved(): void {
    this.playTone(440, 440, 0.12, 0.08, 'triangle', 0);
    this.playTone(554, 554, 0.12, 0.08, 'triangle', 0.09);
    this.playTone(659, 659, 0.22, 0.1, 'triangle', 0.18);
    this.vibrate([15, 30, 20]);
  }

  playPuzzleFailed(): void {
    this.playTone(230, 165, 0.14, 0.09, 'sawtooth', 0);
    this.playTone(170, 125, 0.16, 0.07, 'sawtooth', 0.1);
    this.vibrate([30, 40, 30]);
  }

  playWin(): void {
    this.playTone(392, 392, 0.18, 0.09, 'triangle', 0);
    this.playTone(494, 494, 0.18, 0.09, 'triangle', 0.11);
    this.playTone(587, 587, 0.28, 0.11, 'triangle', 0.22);
    this.vibrate([20, 40, 20, 40, 40]);
  }

  playError(): void {
    this.playTone(210, 145, 0.16, 0.1, 'sawtooth');
    this.vibrate(40);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch((err) => {
        console.warn('[sound] AudioContext close failed:', err);
      });
      this.ctx = null;
    }
  }
}

export const soundEngine = new ChessSoundEngine();
