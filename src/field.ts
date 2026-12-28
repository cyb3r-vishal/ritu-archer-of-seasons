export const SIZE = 200;
export const HALF = SIZE / 2;
export const HN = 257;
export const N = 160;
export const TICK = 1 / 30;
export const CELL = SIZE / N;

export const SPRING = 0;
export const MONSOON = 1;
export const WINTER = 2;
export const SUMMER = 3;
export type Season = 0 | 1 | 2 | 3;
export const HEAT = 36;

export const TREE = { x: 0, z: -6 };
export const POOL = { x: 36, z: -62 };
export const FORK = { x: 14, z: -34 };
export const LEAK = { x: 21, z: -27 };
export const START = { x: 0, z: 56 };
const LAKE = { x: 52, z: 24, r: 14, level: -1.5 };

type P = [x: number, z: number, h: number];
const STREAM: P[] = [[36, -62, 11.4], [35, -51, 9.4], [22, -44, 7], [14, -34, 3.9], [8, -31.5, 4.9], [2, -28, 2.5], [-3, -20, 0.3], [0, -14, -1.6]];
const GULLY: P[] = [[14, -34, 3.9], [24, -24, 1.4], [34, -10, -0.4], [44, 8, -1.8], [50, 20, -4]];

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = smooth(0, 1, x - xi), fy = smooth(0, 1, y - yi);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), fx), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), fx), fy);
}
export const fbm = (x: number, y: number) =>
  noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 5) * 0.15;

function nearest(path: P[], x: number, z: number) {
  let best = 1e9, h = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, az, ah] = path[i - 1], [bx, bz, bh] = path[i];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; h = mix(ah, bh, t); }
  }
  return { d: best, h };
}

export const bedDistance = (x: number, z: number) =>
  Math.min(nearest(STREAM, x, z).d, nearest(GULLY, x, z).d, Math.hypot(x - POOL.x, z - POOL.z) - 5, Math.hypot(x - LAKE.x, z - LAKE.z) - LAKE.r + 3);

function terrain(x: number, z: number) {
  const r = Math.hypot(x, z);
  let h = 0.9 + (fbm(x * 0.035 + 40, z * 0.035 + 40) - 0.5) * 4.5;
  h += smooth(-14, -64, z) * 13;
  h += smooth(60, 100, r) * (14 + fbm(x * 0.05, z * 0.05 + 80) * 26);

  const width = 2.4;
  const a = nearest(STREAM, x, z), b = nearest(GULLY, x, z);
  const pool = Math.hypot(x - POOL.x, z - POOL.z);
  const tree = Math.hypot(x - TREE.x, z - TREE.z);
  const lake = Math.hypot(x - LAKE.x, z - LAKE.z);
  const near = (d: number, a0: number, a1: number) => 1 - smooth(a0, a1, d);

  h = mix(h, Math.max(h, a.h + 1.7), near(a.d, width * 1.6, width * 4));
  h = mix(h, Math.max(h, b.h + 1.7), near(b.d, width * 1.6, width * 4));
  h = mix(h, Math.max(h, 13.4), near(pool, 9, 15));
  h = mix(h, Math.max(h, 0.7), near(tree, 14, 20));
  h = mix(h, Math.max(h, 0.4), near(lake, LAKE.r + 2, LAKE.r + 10));
  h = mix(h, 11.3, near(pool, 4, 8.5));
  h = mix(h, a.h, near(a.d, width * 0.6, width * 1.8));
  h = mix(h, b.h, near(b.d, width * 0.6, width * 1.8));
  h = mix(h, -4.4, near(lake, LAKE.r * 0.45, LAKE.r));
  h = mix(h, -1.9, near(tree, 9.5, 13));
  h = mix(h, 0.5, near(tree, 3.6, 6.2));
  return h;
}

interface Bloom { x: number; z: number; r: number; age: number; time: number; season: Season; soft: boolean }

export class Field {
  height = new Float32Array(HN * HN);
  bed = new Float32Array(N * N);
  depth = new Float32Array(N * N);
  ice = new Float32Array(N * N);
  life = new Float32Array(N * N);
  season = new Float32Array(N * N * 4);
  speed = new Float32Array(N * N);
  blooms: Bloom[] = [];
  painted = true;
  rains: { x: number; z: number; r: number; left: number }[] = [];
  heats: { x: number; z: number; r: number; left: number }[] = [];
  private flux = new Float32Array(N * N * 4);
  private surf = new Float32Array(N * N);
  private basin: number[] = [];
  private playable: number[] = [];

  constructor() {
    for (let j = 0; j < HN; j++)
      for (let i = 0; i < HN; i++) this.height[j * HN + i] = terrain((i / (HN - 1) - 0.5) * SIZE, (j / (HN - 1) - 0.5) * SIZE);
    for (let k = 0; k < N * N; k++) {
      const x = this.cx(k % N), z = this.cx((k / N) | 0);
      this.bed[k] = this.terrainAt(x, z);
      const d = Math.hypot(x - TREE.x, z - TREE.z);
      if (d > 6 && d < 9.5) this.basin.push(k);
      if (Math.hypot(x, z) < 78) this.playable.push(k);
    }
    this.reset();
  }

  cx = (i: number) => (i + 0.5) * CELL - HALF;

  reset() {
    for (const a of [this.depth, this.ice, this.life, this.season, this.speed, this.flux]) a.fill(0);
    this.blooms = [];
    this.rains = [];
    this.heats = [];
    this.painted = true;
    for (let k = 0; k < N * N; k++) {
      const x = this.cx(k % N), z = this.cx((k / N) | 0);
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2) this.depth[k] = Math.max(0, LAKE.level - this.bed[k]);
      this.life[k] = 1 - smooth(7, 12, Math.hypot(x - START.x, z - START.z) + noise(x * 0.4, z * 0.4) * 4);
    }
  }

  terrainAt(x: number, z: number) {
    const u = clamp((x / SIZE + 0.5) * (HN - 1), 0, HN - 1.001), v = clamp((z / SIZE + 0.5) * (HN - 1), 0, HN - 1.001);
    const i = u | 0, j = v | 0, k = j * HN + i, h = this.height;
    return mix(mix(h[k], h[k + 1], u - i), mix(h[k + HN], h[k + HN + 1], u - i), v - j);
  }

  sample(a: Float32Array, x: number, z: number, stride = 1, c = 0) {
    const u = clamp((x + HALF) / CELL - 0.5, 0, N - 1.001), v = clamp((z + HALF) / CELL - 0.5, 0, N - 1.001);
    const i = u | 0, j = v | 0, g = (p: number, q: number) => a[(q * N + p) * stride + c];
    return mix(mix(g(i, j), g(i + 1, j), u - i), mix(g(i, j + 1), g(i + 1, j + 1), u - i), v - j);
  }

  groundAt = (x: number, z: number) => this.terrainAt(x, z) + this.sample(this.ice, x, z);

  bloom(x: number, z: number, season: Season, r: number, time = 1.1, soft = false, weather = true) {
    this.blooms.push({ x, z, r, season, time, soft, age: 0 });
    if (!weather) return;
    const outside = (c: { x: number; z: number }) => Math.hypot(c.x - x, c.z - z) > r;
    if (season !== SUMMER) this.heats = this.heats.filter(outside);
    else { this.rains = this.rains.filter(outside); this.heats.push({ x, z, r, left: HEAT }); }
    if (season === MONSOON) this.rains.push({ x, z, r, left: 9 });
  }

  updraft(x: number, z: number) {
    let up = 0;
    for (const h of this.heats) up = Math.max(up, (1 - smooth(0.8, 1, Math.hypot(h.x - x, h.z - z) / h.r)) * Math.min(1, h.left / 5));
    return up;
  }

  snapshot() {
    const all = () => [this.depth, this.ice, this.life, this.season], kept = all().map((a) => a.slice());
    return () => { this.reset(); all().forEach((a, i) => a.set(kept[i])); };
  }

  isRaining = (x: number, z: number) => this.rains.some((c) => Math.hypot(c.x - x, c.z - z) < c.r);

  basinFill() {
    let sum = 0;
    for (const k of this.basin) sum += Math.min(this.depth[k] + this.ice[k], 1.2);
    return clamp(sum / this.basin.length / 0.75);
  }

  alive() {
    let sum = 0;
    for (const k of this.playable) sum += this.life[k];
    return sum / this.playable.length;
  }

  private around(x: number, z: number, r: number, f: (k: number, d: number) => void) {
    const lo = (v: number) => Math.max(0, Math.floor((v - r + HALF) / CELL)), hi = (v: number) => Math.min(N - 1, Math.ceil((v + r + HALF) / CELL));
    for (let j = lo(z); j <= hi(z); j++)
      for (let i = lo(x); i <= hi(x); i++) {
        const d = Math.hypot(this.cx(i) - x, this.cx(j) - z);
        if (d < r) f(j * N + i, d);
      }
  }

  drain(x: number, z: number, r: number, amount: number) {
    this.around(x, z, r, (k, d) => { this.life[k] = Math.max(0, this.life[k] - amount * (1 - d / r)); });
  }

  step(dt: number) {
    const { season, life, depth, ice, bed, flux } = this;

    if (this.blooms.length) this.painted = true;
    for (const b of this.blooms) {
      b.age += dt;
      const t = Math.min(1, b.age / b.time), front = b.r * (1 - (1 - t) ** 3), rate = 1 - Math.exp(-dt * 9);
      this.around(b.x, b.z, front, (k, d) => {
        if (d > front * (0.78 + 0.22 * noise((k % N) * 0.55, ((k / N) | 0) * 0.55 + b.x))) return;
        life[k] += (1 - life[k]) * rate;
        const o = k * 4;
        if (b.soft && season[o] + season[o + 1] + season[o + 2] + season[o + 3] - season[o + b.season] > 0.25) return;
        for (let c = 0; c < 4; c++) season[o + c] += ((c === b.season ? 1 : 0) - season[o + c]) * rate;
      });
    }
    this.blooms = this.blooms.filter((b) => b.age < b.time + 0.5);

    for (const c of this.rains) {
      c.left -= dt;
      this.around(c.x, c.z, c.r, (k) => { depth[k] += 0.075 * dt; });
    }
    this.rains = this.rains.filter((c) => c.left > 0);

    for (const h of this.heats) {
      h.left -= dt;
      if (h.left < HEAT - 12) continue;
      this.around(h.x, h.z, h.r, (k) => {
        const m = Math.min(ice[k], 1.6 * dt);
        ice[k] -= m;
        depth[k] = Math.max(0, depth[k] + m / 1.3 - 0.11 * dt);
      });
    }
    this.heats = this.heats.filter((h) => h.left > 0);

    for (let k = 0; k < N * N; k++) {
      if (depth[k] === 0 && ice[k] === 0) continue;
      const w = season[k * 4 + WINTER] * life[k];
      if (w > 0.5 && depth[k] > 0.01 && ice[k] < 3.6) {
        const f = Math.min(depth[k], 3 * dt);
        depth[k] -= f;
        ice[k] += f * 1.3;
      } else if (w < 0.35 && ice[k] > 0) {
        const m = Math.min(ice[k], 0.5 * dt);
        ice[k] -= m;
        depth[k] += m / 1.3;
      }
    }

    const G = 9.8 * CELL, A = CELL * CELL, damp = 1 - 0.35 * dt, surf = this.surf;
    for (let k = 0; k < N * N; k++) surf[k] = bed[k] + ice[k] + depth[k];
    for (let j = 1; j < N - 1; j++)
      for (let k = j * N + 1, end = k + N - 2; k < end; k++) {
        const o = k * 4, d = depth[k];
        if (d < 0.004) { flux[o] = flux[o + 1] = flux[o + 2] = flux[o + 3] = 0; continue; }
        const g = dt * G * d, s = surf[k];
        let l = Math.max(0, flux[o] * damp + g * (s - surf[k - 1])), r = Math.max(0, flux[o + 1] * damp + g * (s - surf[k + 1]));
        let u = Math.max(0, flux[o + 2] * damp + g * (s - surf[k - N])), w = Math.max(0, flux[o + 3] * damp + g * (s - surf[k + N]));
        const out = (l + r + u + w) * dt, cap = out > d * A ? (d * A) / out : 1;
        flux[o] = l * cap; flux[o + 1] = r * cap; flux[o + 2] = u * cap; flux[o + 3] = w * cap;
      }
    for (let j = 1; j < N - 1; j++)
      for (let k = j * N + 1, end = k + N - 2; k < end; k++) {
        const o = k * 4;
        const L = flux[o - 3], R = flux[o + 4], U = flux[o - N * 4 + 3], D = flux[o + N * 4 + 2];
        if (depth[k] === 0 && L + R + U + D === 0) { this.speed[k] = 0; continue; }
        const net = L + R + U + D - flux[o] - flux[o + 1] - flux[o + 2] - flux[o + 3];
        depth[k] = Math.max(0, depth[k] + (net * dt) / A - 0.0012 * dt);
        this.speed[k] = Math.hypot(L - flux[o] + flux[o + 1] - R, U - flux[o + 2] + flux[o + 3] - D) / (2 * CELL * Math.max(depth[k], 0.06));
      }
  }
}
