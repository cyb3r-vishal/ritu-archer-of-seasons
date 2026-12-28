const SA = 138.59;
const SCALES = [[0, 4, 6, 9, 11], [0, 2, 5, 7, 10], [0, 3, 5, 8, 10], [0, 2, 4, 7, 11], [0, 2, 4, 7, 9]];
const DULL = [0, 1, 5, 7, 8];

export class Sound {
  private ctx?: AudioContext;
  private out!: GainNode;
  private wet!: ConvolverNode;
  private string!: AudioBuffer;
  private hiss!: AudioBuffer;
  private rain!: GainNode;
  private stream!: GainNode;
  private wind!: GainNode;
  private drone = 0;
  private note = 0;
  private at = 5;
  private beat = 0;
  private step = 0;
  muted = false;

  start() {
    if (this.ctx) return void this.ctx.resume();
    const c = (this.ctx = new AudioContext()), rate = c.sampleRate;
    this.out = c.createGain();
    this.out.gain.value = this.muted ? 0 : 0.8;
    const squash = c.createDynamicsCompressor();
    this.out.connect(squash).connect(c.destination);
    const make = (sec: number, ch: number, f: (t: number, i: number, prev: Float32Array) => number) => {
      const b = c.createBuffer(ch, sec * rate, rate);
      for (let k = 0; k < ch; k++) { const d = b.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = f(i / rate, i, d); }
      return b;
    };
    this.wet = c.createConvolver();
    this.wet.buffer = make(2.8, 2, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * 0.5);
    this.wet.connect(this.out);
    this.hiss = make(3, 1, () => Math.random() * 2 - 1);
    const L = Math.round(rate / SA);
    this.string = make(3.5, 1, (t, i, d) => (i < L ? (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / L) : 0.4985 * (d[i - L] + d[Math.max(0, i - L - 1)])) * (t > 3.3 ? (3.5 - t) * 5 : 1));
    const loop = (type: BiquadFilterType, f: number, q: number) => {
      const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
      s.buffer = this.hiss; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0;
      s.connect(b).connect(g).connect(this.out); s.start();
      return g;
    };
    loop('lowpass', 260, 1).gain.value = 0.05;
    this.rain = loop('highpass', 1900, 0.3);
    this.stream = loop('bandpass', 720, 0.7);
    this.wind = loop('bandpass', 430, 0.6);
  }

  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }

  private pluck(semi: number, gain: number, delay = 0, bright = 2600) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.string; s.playbackRate.value = 2 ** (semi / 12);
    f.type = 'lowpass'; f.frequency.value = bright; g.gain.value = gain;
    s.connect(f).connect(g); g.connect(this.out); g.connect(this.wet);
    s.start(c.currentTime + delay);
  }
  private noise(dur: number, type: BiquadFilterType, f0: number, f1: number, gain: number, attack = 0.005, q = 1) {
    const c = this.ctx!, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.hiss; s.loop = true; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g); g.connect(this.out); g.connect(this.wet);
    s.start(t, Math.random() * 2); s.stop(t + dur);
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, attack = 0.005, delay = 0) {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out); g.connect(this.wet);
    o.start(t); o.stop(t + dur);
  }

  play(name: 'draw' | 'loose' | 'monsoon' | 'winter' | 'freeze' | 'shatter' | 'growl' | 'leap' | 'hurt' | 'jump' | 'land' | 'dash' | 'pick' | 'wake' | 'lose' | 'spring' | 'summer' | 'bounce' | 'burn' | 'thunder' | 'slam' | 'roar' | 'open' | 'home' | 'wrong' | 'storm' | 'wing' | 'neigh' | 'drake' | 'orb' | 'pop' | 'chime') {
    if (!this.ctx) return;
    const v = 0.94 + Math.random() * 0.12;
    if (name === 'draw') this.noise(0.6, 'bandpass', 300 * v, 900, 0.05, 0.3, 6);
    if (name === 'loose') { this.pluck(-12 * v, 0.55, 0, 1500); this.noise(0.28, 'bandpass', 2600 * v, 500, 0.22); }
    if (name === 'monsoon') { this.noise(2.2, 'lowpass', 190, 50, 0.9, 0.03); this.noise(0.6, 'bandpass', 900, 300, 0.3); [0, 5, 7].forEach((n, i) => this.pluck(n, 0.25, i * 0.07)); }
    if (name === 'winter') { [24, 27, 31, 34, 36].forEach((n, i) => this.tone('sine', SA * 2 ** (n / 12) * v, SA * 2 ** (n / 12), 1.1, 0.055, 0.004, i * 0.045)); this.noise(0.5, 'highpass', 3000, 7000, 0.16); }
    if (name === 'freeze') { this.noise(0.5, 'bandpass', 1800, 6000, 0.35, 0.01, 4); this.tone('triangle', 900, 1900, 0.4, 0.1); }
    if (name === 'shatter') { this.noise(0.9, 'highpass', 2400, 5200, 0.5); this.tone('sine', 140, 38, 0.5, 0.7); [36, 41, 43, 48, 53].forEach((n, i) => this.tone('sine', SA * 2 ** (n / 12) * v, SA * 2 ** (n / 12), 0.7, 0.05, 0.002, i * 0.035)); }
    if (name === 'growl') { this.tone('sawtooth', 74 * v, 48, 0.8, 0.22, 0.12); this.noise(0.8, 'lowpass', 420, 130, 0.35, 0.15); }
    if (name === 'leap') this.noise(0.45, 'bandpass', 260, 900, 0.4, 0.03, 1.5);
    if (name === 'hurt') { this.tone('sine', 170, 42, 0.45, 0.7); this.noise(0.25, 'lowpass', 900, 200, 0.4); }
    if (name === 'jump') this.noise(0.22, 'bandpass', 500 * v, 1300, 0.1, 0.02);
    if (name === 'land') this.tone('sine', 120 * v, 55, 0.14, 0.25);
    if (name === 'dash') this.noise(0.32, 'bandpass', 700, 2600, 0.24, 0.02, 1.2);
    if (name === 'pick') this.pluck(12, 0.22);
    if (name === 'wake') { [-12, 0, 4, 7, 11, 12, 16, 19, 24].forEach((n, i) => { this.pluck(n, 0.35, i * 0.16, 5000); this.tone('sine', SA * 2 ** (n / 12), SA * 2 ** (n / 12), 6, 0.045, 1.6, i * 0.16); }); }
    if (name === 'spring') { [12, 16, 18, 21, 24].forEach((n, i) => this.pluck(n, 0.24, i * 0.055, 4200)); this.noise(0.5, 'bandpass', 500, 1500, 0.12, 0.05); }
    if (name === 'summer') { this.noise(1.1, 'bandpass', 240, 1500, 0.4, 0.05, 0.8); [0, 4, 11].forEach((n, i) => this.pluck(n, 0.26, i * 0.05, 3000)); this.tone('sine', 92, 60, 0.7, 0.3, 0.02); }
    if (name === 'bounce') { this.tone('sine', 190, 620, 0.32, 0.22, 0.01); this.pluck(19, 0.25, 0.03, 4200); }
    if (name === 'burn') { this.noise(1.6, 'lowpass', 1800, 240, 0.6, 0.02); this.tone('sine', 120, 36, 0.6, 0.6); [0, 4, 7, 11, 16].forEach((n, i) => this.pluck(n + 12, 0.22, 0.1 + i * 0.05, 4200)); }
    if (name === 'thunder') { this.noise(0.16, 'highpass', 5200, 1800, 0.42, 0.002); this.noise(2.1, 'lowpass', 260 * v, 46, 0.95, 0.01); }
    if (name === 'slam') { this.tone('sine', 78, 27, 1.1, 0.9, 0.004); this.noise(1.5, 'lowpass', 340, 60, 0.8, 0.008); }
    if (name === 'roar') { this.tone('sawtooth', 58, 31, 2.6, 0.3, 0.5); this.tone('sawtooth', 87, 44, 2.4, 0.16, 0.6); this.noise(2.8, 'bandpass', 240, 110, 0.7, 0.5, 1.4); }
    if (name === 'open') [19, 24, 31].forEach((n, i) => this.tone('sine', SA * 2 ** (n / 12), SA * 2 ** (n / 12), 1.4, 0.1, 0.004, i * 0.09));
    if (name === 'home') [0, 7, 12, 16, 19, 24, 28].forEach((n, i) => { this.pluck(n, 0.32, i * 0.07, 5000); this.tone('sine', SA * 2 ** (n / 12), SA * 2 ** (n / 12), 2.6, 0.04, 0.5, i * 0.07); });
    if (name === 'wrong') { this.tone('triangle', 150, 96, 0.3, 0.26); this.noise(0.2, 'lowpass', 500, 160, 0.3); }
    if (name === 'storm') { this.noise(6, 'lowpass', 180, 620, 0.8, 2.4, 0.8); this.noise(5, 'bandpass', 500, 1500, 0.3, 2, 1.6); this.tone('sine', 52, 34, 5, 0.6, 1.4); }
    if (name === 'wing') { this.noise(0.42, 'lowpass', 520 * v, 170, 0.3, 0.09, 0.8); this.noise(0.3, 'bandpass', 1500, 700, 0.05, 0.05); }
    if (name === 'neigh') { for (let i = 0; i < 9; i++) this.tone('sawtooth', (1180 - i * 74) * (i % 2 ? 1.1 : 0.94) * v, (1100 - i * 74) * (i % 2 ? 0.96 : 1.08), 0.1, 0.05 * Math.sin(((i + 1) / 10) * Math.PI) + 0.012, 0.02, i * 0.075); this.noise(0.8, 'bandpass', 2100, 900, 0.09, 0.08, 2.5); }
    if (name === 'drake') { this.tone('sawtooth', 118 * v, 37, 2.8, 0.3, 0.25); this.tone('sawtooth', 171 * v, 52, 2.4, 0.15, 0.3); this.tone('sine', 720, 190, 1.9, 0.09, 0.3); this.noise(2.8, 'bandpass', 760, 130, 0.8, 0.2, 1.2); }
    if (name === 'orb') { this.tone('sine', 250 * v, 62, 0.6, 0.45, 0.02); this.noise(0.5, 'lowpass', 700, 120, 0.4, 0.02); }
    if (name === 'pop') { this.tone('sine', 480 * v, 80, 0.22, 0.3, 0.003); this.noise(0.25, 'bandpass', 2400, 700, 0.2, 0.004); }
    if (name === 'chime') { [12, 16, 19, 24, 28].forEach((n, i) => this.pluck(n, 0.26, i * 0.045, 5200)); this.noise(0.7, 'bandpass', 600, 2800, 0.24, 0.1); }
    if (name === 'lose') [12, 8, 7, 5, 1, 0].forEach((n, i) => this.pluck(n - 12, 0.4, i * 0.32, 1200));
  }

  update(dt: number, ground: number, rain: number, stream: number, calm: boolean, drums = false, wind = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rain.gain.setTargetAtTime(rain * 0.16, t, 0.3);
    this.stream.gain.setTargetAtTime(stream * 0.13, t, 0.4);
    this.wind.gain.setTargetAtTime(wind * wind * 0.3, t, 0.3);
    if (drums && (this.beat -= dt) < 0) {
      this.beat = 0.25;
      const s = 'D..tD.t.D.ttD.t.'[this.step++ % 16];
      if (s === 'D') { this.tone('sine', 118, 47, 0.3, 0.42, 0.003); this.noise(0.05, 'lowpass', 700, 200, 0.2, 0.002); }
      if (s === 't') { this.tone('triangle', 265, 190, 0.1, 0.13, 0.002); this.noise(0.05, 'bandpass', 1900, 1200, 0.16, 0.002, 2); }
    }
    if ((this.drone -= dt) < 0) {
      this.drone = 4.4;
      [-5, 0, 0, -12].forEach((n, i) => this.pluck(n, 0.14, i * 1.05, 1500));
    }
    if ((this.note -= dt) < 0) {
      const scale = ground < 0 ? DULL : SCALES[ground];
      this.at = Math.max(0, Math.min(13, this.at + Math.round((Math.random() - 0.5) * 5)));
      this.pluck(scale[this.at % 5] + 12 * Math.floor(this.at / 5), ground < 0 ? 0.08 : 0.17, 0, ground < 0 ? 1000 : 3600);
      this.note = [0.35, 0.7, 0.7, 1.4, 2.1][Math.floor(Math.random() * 5)] * (ground < 0 ? 2 : calm ? 1.2 : 0.8);
    }
  }
}
