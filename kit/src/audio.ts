/** Procedural sound: no audio files needed. */
export type SfxName = 'jump' | 'coin' | 'hit' | 'hurt' | 'explosion' | 'shoot' | 'power' | 'click' | 'win' | 'lose' | 'step' | 'splash' | 'engine';
export class AudioFX {
  private ctx?: AudioContext; private master?: GainNode; muted = false; private musicTimer = 0; private musicOn = false;
  private ensure(): AudioContext | undefined { try { if (!this.ctx) { this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); this.master = this.ctx.createGain(); this.master.gain.value = 0.6; this.master.connect(this.ctx.destination); } if (this.ctx.state === 'suspended') void this.ctx.resume(); return this.ctx; } catch { return undefined; } }
  /** Play a note. freq in Hz, dur in seconds, slide = Hz change over the duration. */
  tone(freq: number, dur = 0.12, type: OscillatorType = 'square', vol = 0.12, slide = 0, delay = 0): void {
    const c = this.ensure(); if (!c || this.muted || !this.master) return; const t0 = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur = 0.2, vol = 0.15, lowpass = 3000): void {
    const c = this.ensure(); if (!c || this.muted || !this.master) return; const n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass; g.gain.value = vol; s.buffer = b; s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
  sfx(name: SfxName): void {
    switch (name) {
      case 'jump': this.tone(280, 0.16, 'square', 0.08, 420); break; case 'coin': this.tone(880, 0.07, 'square', 0.08); this.tone(1320, 0.12, 'square', 0.08, 0, 0.06); break;
      case 'hit': this.noise(0.12, 0.2, 1800); this.tone(140, 0.1, 'sawtooth', 0.1, -60); break; case 'hurt': this.tone(160, 0.28, 'sawtooth', 0.14, -90); this.noise(0.15, 0.1, 900); break;
      case 'explosion': this.noise(0.7, 0.35, 900); this.tone(90, 0.5, 'sawtooth', 0.2, -60); break; case 'shoot': this.tone(740, 0.09, 'square', 0.07, -520); this.noise(0.05, 0.05, 6000); break;
      case 'power': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.1, 0, i * 0.07)); break; case 'click': this.tone(900, 0.04, 'square', 0.05); break;
      case 'win': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.12, 0, i * 0.12)); break; case 'lose': [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.1, -20, i * 0.18)); break;
      case 'step': this.noise(0.05, 0.05, 700); break; case 'splash': this.noise(0.35, 0.18, 2200); break; case 'engine': this.tone(70, 0.08, 'sawtooth', 0.03); break;
    }
  }
  /** Simple generative background music. Style: 'calm' | 'action' | 'dark' | 'chiptune'. Call stopMusic() to end. */
  music(style: 'calm' | 'action' | 'dark' | 'chiptune' = 'calm'): void {
    if (this.musicOn) return; this.musicOn = true; const scales: Record<string, number[]> = { calm: [0, 2, 4, 7, 9], action: [0, 3, 5, 7, 10], dark: [0, 1, 4, 5, 7], chiptune: [0, 2, 4, 5, 7, 9, 11] }; const sc = scales[style], root = style === 'dark' ? 110 : 220; let step = 0;
    const loop = () => { if (!this.musicOn) return; const n = sc[Math.floor(Math.random() * sc.length)], f = root * Math.pow(2, n / 12) * (Math.random() < 0.25 ? 2 : 1); const fast = style === 'action' || style === 'chiptune'; if (step % 2 === 0 || fast) this.tone(f, fast ? 0.15 : 0.9, style === 'chiptune' ? 'square' : 'triangle', fast ? 0.04 : 0.05); if (step % 8 === 0) this.tone(root / 2, 1.4, 'sine', 0.07); step++; this.musicTimer = window.setTimeout(loop, fast ? 220 : 520); }; loop();
  }
  stopMusic(): void { this.musicOn = false; clearTimeout(this.musicTimer); }
}
