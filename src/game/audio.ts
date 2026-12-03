class CozyAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0
  ) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playPlant() {
    this.tone(240, 380, 0.09, 'triangle', 0.07);
  }

  playWater() {
    this.tone(420, 660, 0.08, 'sine', 0.05);
    this.tone(540, 780, 0.09, 'sine', 0.04, 0.05);
  }

  playHarvest() {
    this.tone(523, 659, 0.1, 'triangle', 0.07);
    this.tone(659, 784, 0.12, 'triangle', 0.06, 0.06);
  }

  playConvert() {
    this.tone(330, 440, 0.11, 'sine', 0.05);
    this.tone(440, 660, 0.14, 'triangle', 0.06, 0.07);
  }

  playBuild() {
    this.tone(180, 260, 0.08, 'square', 0.04);
    this.tone(320, 480, 0.12, 'triangle', 0.06, 0.05);
  }

  playPet() {
    this.tone(587, 880, 0.11, 'sine', 0.06);
    this.tone(784, 1046, 0.13, 'sine', 0.05, 0.07);
  }

  playClick() {
    this.tone(460, 390, 0.04, 'triangle', 0.04);
  }

  playError() {
    this.tone(200, 140, 0.12, 'sawtooth', 0.04);
  }
}

export const audio = new CozyAudio();
