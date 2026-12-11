/** All sound is synthesised with Web Audio: no sample files to license or load. The game plays fully muted. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;
  muted = false;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  private tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number; delay?: number } = {}): void {
    if (this.muted || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + (opts.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.vol ?? 0.25, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, cutoff: number): void {
    if (this.muted || !this.ctx || !this.master) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  /** Low plant hum while a shift runs. */
  plant(on: boolean): void {
    if (!this.ctx || !this.master) return;
    if (on && !this.muted && !this.hum) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = 50;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 160;
      gain.gain.value = 0.0001;
      gain.gain.exponentialRampToValueAtTime(0.05, this.ctx.currentTime + 0.4);
      osc.connect(f).connect(gain).connect(this.master);
      osc.start();
      this.hum = { osc, gain };
    } else if ((!on || this.muted) && this.hum) {
      const { osc, gain } = this.hum;
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.2);
      osc.stop(this.ctx.currentTime + 0.25);
      this.hum = null;
    }
  }

  tick(): void {
    this.tone(1400, 0.04, { type: "square", vol: 0.06 });
  }
  scan(): void {
    this.tone(500, 0.45, { type: "sine", vol: 0.08, to: 1600 });
  }
  warn(): void {
    this.tone(660, 0.12, { type: "triangle", vol: 0.1 });
    this.tone(880, 0.14, { type: "triangle", vol: 0.1, delay: 0.13 });
  }
  loud(): void {
    this.tone(700, 0.35, { type: "square", vol: 0.07, to: 1300 });
  }
  alarmBeep(): void {
    this.tone(1250, 0.08, { type: "square", vol: 0.05 });
  }
  breakdown(): void {
    this.tone(120, 0.5, { type: "sine", vol: 0.45, to: 40 });
    this.noise(0.35, 0.35, 500);
  }
  outcome(kind: "early" | "good" | "close" | "tooEarly" | "breakdown"): void {
    switch (kind) {
      case "early":
        this.tone(988, 0.16, { vol: 0.18 });
        this.tone(1319, 0.24, { vol: 0.18, delay: 0.09 });
        this.tone(1760, 0.3, { vol: 0.12, delay: 0.18 });
        break;
      case "good":
        this.tone(784, 0.16, { vol: 0.2 });
        this.tone(1175, 0.28, { vol: 0.18, delay: 0.1 });
        break;
      case "close":
        this.tone(587, 0.18, { type: "triangle", vol: 0.18 });
        break;
      case "tooEarly":
        this.tone(220, 0.2, { type: "triangle", vol: 0.2, to: 160 });
        break;
      case "breakdown":
        this.tone(330, 0.2, { type: "triangle", vol: 0.15 });
        break;
    }
  }
  trip(): void {
    this.tone(440, 1.2, { type: "sawtooth", vol: 0.15, to: 55 });
  }
  end(): void {
    this.tone(523, 0.2, { vol: 0.15 });
    this.tone(659, 0.2, { vol: 0.15, delay: 0.15 });
    this.tone(784, 0.4, { vol: 0.15, delay: 0.3 });
  }
}
