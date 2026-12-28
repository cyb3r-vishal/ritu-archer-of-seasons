import * as THREE from 'three';
import { rng, smooth } from './field';

export type V3 = [x: number, y: number, z: number];
type Skin = [joint: number, weight: number][];
const { sin, cos, abs, max, min, sign, PI } = Math, { lerp } = THREE.MathUtils;

export const SKIN = 0, FACE = 1, HAIR = 2, IVORY = 3, CLOTH = 4, LEATHER = 5, GOLD = 6, RED = 7, GLOW = 8, CAPE = 9;

export const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, ARM = 5, LEG = 11, TAIL = 17;
export const JOINTS: [parent: number, ...V3][] = [
  [-1, 0, 0.86, 0], [HIPS, 0, 0.985, -0.004], [SPINE, 0, 1.13, -0.01], [CHEST, 0, 1.33, -0.012], [NECK, 0, 1.398, 0],
  [CHEST, 0.158, 1.272, -0.008], [5, 0.172, 1.03, -0.008], [6, 0.176, 0.808, 0], [CHEST, -0.158, 1.272, -0.008], [8, -0.172, 1.03, -0.008], [9, -0.176, 0.808, 0],
  [HIPS, 0.082, 0.845, 0], [11, 0.088, 0.455, 0.004], [12, 0.09, 0.085, -0.012], [HIPS, -0.082, 0.845, 0], [14, -0.088, 0.455, 0.004], [15, -0.09, 0.085, -0.012],
  [HEAD, 0, 1.612, -0.132], [17, 0, 1.628, -0.205], [18, 0, 1.552, -0.262], [19, 0, 1.44, -0.282],
];
export const TAIL_END: V3 = [0, 1.31, -0.276];

interface Look { color: number; kind: number; skin: (p: V3, t: number) => Skin; sway?: (t: number) => number; round?: (p: V3) => V3; uv?: (p: V3, turn: number, t: number) => [number, number] }

const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vn = new THREE.Vector3();

export class Sculpt {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private kind: number[] = [];
  private joint: number[] = []; private pull: number[] = []; private idx: number[] = [];

  skin(rings: V3[][], o: Look) {
    const n = rings[0].length, m = rings.length, base = this.pos.length / 3, c = new THREE.Color(o.color), N = new Float32Array((n + 1) * m * 3), mid: THREE.Vector3[] = [];
    rings.forEach((ring, j) => {
      mid.push(ring.reduce((s, p) => s.add(va.set(...p)), new THREE.Vector3()).divideScalar(n));
      for (let i = 0; i <= n; i++) {
        const p = ring[i % n], t = j / (m - 1), b = o.skin(p, t);
        this.pos.push(...p); this.uv.push(...(o.uv?.(p, i / n, t) ?? [i / n, t])); this.col.push(c.r, c.g, c.b); this.kind.push(o.kind, o.sway?.(t) ?? 0);
        for (let k = 0; k < 4; k++) { this.joint.push(b[k]?.[0] ?? 0); this.pull.push(b[k]?.[1] ?? 0); }
      }
    });
    const tri: number[] = [];
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, u = a + n + 1; tri.push(a, u, a + 1, a + 1, u, u + 1); }
    let out = 0;
    for (let f = 0; f < tri.length; f += 3) {
      va.fromArray(this.pos, (base + tri[f]) * 3); vb.fromArray(this.pos, (base + tri[f + 1]) * 3); vc.fromArray(this.pos, (base + tri[f + 2]) * 3);
      vn.crossVectors(vb.sub(va), vc.sub(va));
      out += vn.dot(va.sub(mid[Math.floor(tri[f] / (n + 1))]));
      for (let k = 0; k < 3; k++) { const at = tri[f + k] * 3; N[at] += vn.x; N[at + 1] += vn.y; N[at + 2] += vn.z; }
    }
    if (out < 0) { for (let f = 0; f < tri.length; f += 3) [tri[f + 1], tri[f + 2]] = [tri[f + 2], tri[f + 1]]; for (let i = 0; i < N.length; i++) N[i] *= -1; }
    for (let j = 0; j < m; j++) for (let k = 0; k < 3; k++) { const a = j * (n + 1) * 3 + k, b = a + n * 3; N[a] = N[b] = N[a] + N[b]; }
    for (let i = 0; i < N.length; i += 3) {
      vn.fromArray(N, i).normalize();
      if (o.round) vn.lerp(va.set(...o.round(this.pos.slice(base * 3 + i, base * 3 + i + 3) as V3)), 0.62).normalize();
      this.nor.push(vn.x, vn.y, vn.z);
    }
    for (const i of tri) this.idx.push(base + i);
    return this;
  }

  add(g: THREE.BufferGeometry, color: number, kind: number, joint: number, raw?: V3) {
    const base = this.pos.length / 3, c = raw ? new THREE.Color().fromArray(raw) : new THREE.Color(color), n = g.attributes.position.count;
    this.pos.push(...g.attributes.position.array); this.nor.push(...g.attributes.normal.array); this.uv.push(...g.attributes.uv.array);
    for (let i = 0; i < n; i++) { this.col.push(c.r, c.g, c.b); this.kind.push(kind, 0); this.joint.push(joint, 0, 0, 0); this.pull.push(1, 0, 0, 0); }
    if (g.index) for (const i of g.index.array) this.idx.push(base + i); else for (let i = 0; i < n; i++) this.idx.push(base + i);
    return this;
  }

  done(boned = true) {
    const g = new THREE.BufferGeometry(), put = (name: string, list: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    put('position', this.pos, 3); put('normal', this.nor, 3); put('uv', this.uv, 2); put('color', this.col, 3); put('aKind', this.kind, 2);
    if (boned) { g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joint, 4)); put('skinWeight', this.pull, 4); }
    g.setIndex(this.idx);
    return g;
  }
}

const ring = (y: number, rx: number, rz: number, n: number, x = 0, z = 0, bump?: (a: number) => number): V3[] =>
  Array.from({ length: n }, (_, i) => { const a = (i / n) * PI * 2, k = 1 + (bump?.(a) ?? 0); return [x + sin(a) * rx * k, y, z + cos(a) * rz * k]; });
export const blob = (x: number, y: number, z: number, rx: number, ry: number, rz: number, n = 10, m = 7) => Array.from({ length: m + 1 }, (_, j) => { const e = (j / m) * PI; return ring(y + cos(e) * ry, sin(e) * rx, sin(e) * rz, n, x, z); });
export const disc = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [cos((i / n) * PI * 2), sin((i / n) * PI * 2)]);
export const LENS: [number, number][] = [[1, 0], [0.5, 0.8], [-0.5, 0.8], [-1, 0], [-0.4, -0.5], [0.4, -0.5]];
export const sweep = (pts: THREE.Vector3[], size: (t: number) => [number, number], shape: [number, number][], out: (p: THREE.Vector3) => THREE.Vector3): V3[][] =>
  pts.map((p, i) => {
    const t = i / (pts.length - 1), d = va.subVectors(pts[min(pts.length - 1, i + 1)], pts[max(0, i - 1)]).normalize(), N = out(p).clone();
    N.addScaledVector(d, -N.dot(d)).normalize();
    const B = vb.crossVectors(d, N), [w, h] = size(t);
    return shape.map(([x, y]): V3 => [p.x + B.x * x * w + N.x * y * h, p.y + B.y * x * w + N.y * y * h, p.z + B.z * x * w + N.z * y * h]);
  });
const curve = (pts: V3[], n: number) => new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))).getPoints(n);
const tube = (pts: V3[], r0: number, r1: number, n = 8, seg = 8, flat = 1) => { const c = curve(pts, seg); return sweep([c[0], ...c, c[c.length - 1]].map((p) => p.clone()), () => [1, 1], disc(n), () => new THREE.Vector3(0.31, 0.12, 0.94)).map((r, i, all) => { const t = min(1, max(0, (i - 1) / seg)), k = i === 0 || i === all.length - 1 ? 0.001 : lerp(r0, r1, t), m = i === 0 ? c[0] : i === all.length - 1 ? c[c.length - 1] : c[i - 1]; return r.map((p): V3 => [m.x + (p[0] - (i ? m.x : c[0].x)) * k * flat, m.y + (p[1] - m.y) * k, m.z + (p[2] - m.z) * k]); }); };

const only = (joint: number) => (): Skin => [[joint, 1]];
const bend = (upper: number, lower: number, y: number, soft: number) => (p: V3): Skin => { const k = smooth(y + soft, y - soft, p[1]); return [[upper, 1 - k], [lower, k]]; };
const trunk = ([x, y]: V3): Skin => {
  if (y > 1.06) { const k = smooth(1.2, 1.08, y); return [[CHEST, 1 - k], [SPINE, k]]; }
  if (y > 0.92) { const k = smooth(1.04, 0.94, y); return [[SPINE, 1 - k], [HIPS, k]]; }
  const legs = smooth(0.88, 0.66, y) * 0.84, left = smooth(-0.1, 0.1, x);
  return [[HIPS, 1 - legs], [LEG, legs * left], [LEG + 3, legs * (1 - left)]];
};

const SKULL = new THREE.Vector3(0, 1.518, -0.006), DOME = new THREE.Vector3(0.108, 0.132, 0.122);

function head(): V3[][] {
  const rows = 34, cols = 56;
  return Array.from({ length: rows + 1 }, (_, j) => {
    const e = PI * (0.5 - j / rows), s = max(0, -sin(e)), close = s > 0.8 ? Math.sqrt(max(0, 1 - ((s - 0.8) / 0.2) ** 2)) : 1;
    const wide = s ? 0.104 * (1 - 0.86 * s ** 1.7) * close : cos(e) * 0.104, y = s ? 1.518 - s * 0.133 : 1.518 + sin(e) * 0.125;
    let front = s ? 0.112 - 0.02 * s * s : cos(e) * 0.112, back = s ? -0.12 + 0.165 * s ** 1.4 : cos(e) * -0.12;
    const mid = lerp(0.068, (front + back) / 2, close);
    front = mid + ((front - back) / 2) * close; back = 2 * mid - front;
    return Array.from({ length: cols }, (_, i): V3 => {
      const a = (i / cols) * PI * 2, side = sin(a), ahead = cos(a), x = wide * sign(side) * abs(side) ** 0.86, f = max(0, ahead);
      let z = lerp(back, front, ahead * 0.5 + 0.5);
      z += f * (0.013 * Math.exp(-((x / 0.0105) ** 2) - ((y - 1.4475) / 0.012) ** 2) + 0.005 * Math.exp(-((x / 0.01) ** 2) - ((y - 1.468) / 0.018) ** 2) - 0.0055 * Math.exp(-(((abs(x) - 0.046) / 0.02) ** 2) - ((y - 1.488) / 0.015) ** 2) + 0.004 * Math.exp(-((x / 0.02) ** 2) - ((y - 1.414) / 0.012) ** 2));
      return [x, y, z];
    });
  });
}

function strand(az: number, el: number, lean: number, long: number, fall: number, clear: number, flick = 0, n = 10) {
  const dir = new THREE.Vector3(sin(az) * cos(el), sin(el), cos(az) * cos(el)), push = (p: THREE.Vector3, gap: number) => {
    const q = p.clone().sub(SKULL), k = Math.hypot(q.x / (DOME.x + gap), q.y / (DOME.y + gap), q.z / (DOME.z + gap));
    if (k < 1) p.copy(SKULL).addScaledVector(q, 1 / k);
    return p;
  };
  const p = push(SKULL.clone().addScaledVector(dir, 0.01), clear), d = new THREE.Vector3(0, -1, 0).addScaledVector(dir, dir.y).normalize().add(new THREE.Vector3(cos(az), 0, -sin(az)).multiplyScalar(lean)).normalize(), pts = [p.clone()];
  for (let i = 1; i < n; i++) {
    const was = p.clone();
    push(p.addScaledVector(d, long / (n - 1)), clear * (1 - (i / n) * 0.25));
    d.subVectors(p, was).normalize();
    d.y -= fall;
    d.addScaledVector(new THREE.Vector3(sin(az), 0.2, cos(az)), flick * (i / n) ** 2).normalize();
    pts.push(p.clone());
  }
  return pts;
}
function combed(az: number, el: number, clear: number, n = 9) {
  const from = new THREE.Vector3(sin(az) * cos(el), sin(el), cos(az) * cos(el)), to = new THREE.Vector3(0, 0.68, -0.73), whole = from.angleTo(to);
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), d = from.clone().multiplyScalar(sin((1 - t) * whole)).addScaledVector(to, sin(t * whole)).normalize(), gap = clear + 0.007 * sin(PI * t);
    return new THREE.Vector3(SKULL.x + d.x * (DOME.x + gap), SKULL.y + d.y * (DOME.y + gap), SKULL.z + d.z * (DOME.z + gap));
  });
}

export const INK = 0x2a2650;
const away = (p: THREE.Vector3) => new THREE.Vector3().subVectors(p, SKULL).normalize(), crownNormal = (p: V3): V3 => { va.set(...p).sub(SKULL).normalize(); return [va.x, va.y, va.z]; };
const lockShape = (w: number, deep: number) => (t: number): [number, number] => { const k = t < 0.3 ? 0.62 + 0.38 * (t / 0.3) : max(0.02, 1 - ((t - 0.3) / 0.7) ** 1.7); return [w * k, deep * k]; };

export function archer() {
  const s = new Sculpt(), r = rng(12), wob = (k: number) => (r() - 0.5) * k;

  s.skin(head(), { color: 0xd69c74, kind: FACE, skin: only(HEAD), round: ([x, y, z]) => { va.set(x, (y - 1.49) * 0.4, z + 0.03).normalize(); return [va.x, va.y, va.z]; }, uv: (p, turn) => (turn > 0.27 && turn < 0.73 ? [-1, -1] : [p[0] / 0.23 + 0.5, (p[1] - 1.375) / 0.23]) });
  s.skin([ring(1.27, 0.06, 0.05, 14, 0, -0.012), ring(1.32, 0.047, 0.045, 14, 0, -0.012), ring(1.36, 0.042, 0.042, 14, 0, -0.008), ring(1.42, 0.044, 0.046, 14, 0, -0.004)], { color: 0xd69c74, kind: SKIN, skin: bend(HEAD, NECK, 1.37, 0.04) });
  for (const k of [1, -1]) s.skin(blob(k * 0.104, 1.48, -0.004, 0.01, 0.027, 0.017), { color: 0xd69c74, kind: SKIN, skin: only(HEAD) });

  const hair = (pts: THREE.Vector3[], size: (t: number) => [number, number], sway: number, dye = 1) => s.skin(sweep(pts, size, LENS, away), { color: INK, kind: HAIR, skin: only(HEAD), sway: (t) => t * t * sway, round: crownNormal, uv: (_p, turn, t) => [turn, t * dye] });
  s.skin(Array.from({ length: 13 }, (_, j) => {
    const e = PI * (0.5 - j / 17);
    return Array.from({ length: 28 }, (_, i): V3 => {
      const a = (i / 28) * PI * 2, brow = max(0, cos(a)), lat = max(e, lerp(-0.62, 0.56, smooth(0.05, 0.6, brow)));
      return [SKULL.x + sin(a) * cos(lat) * (DOME.x + 0.007), SKULL.y + sin(lat) * (DOME.y + 0.007), SKULL.z + cos(a) * cos(lat) * (DOME.z + 0.007)];
    });
  }), { color: INK, kind: HAIR, skin: only(HEAD), round: crownNormal, uv: (_p, turn) => [turn, 0.1] });
  const band = (w: number) => (t: number): [number, number] => { const k = 0.3 + 0.7 * sin(PI * (0.08 + t * 0.86)); return [w * k, 0.013 * k]; };
  for (let i = 0; i < 11; i++) { const a = PI + (i / 10 - 0.5) * 2.7; hair(combed(a, -0.5 + 0.22 * abs(i / 5 - 1), 0.007), band(0.032), 0, 0.4); }
  for (const k of [1, -1]) for (let i = 0; i < 3; i++) hair(combed(k * (1.72 - i * 0.12), 0.02 + i * 0.3, 0.009), band(0.03), 0, 0.4);
  for (let i = 0; i < 9; i++) { const u = i / 4 - 1; hair(combed(u * 1.25 + 0.05, 1.02 - abs(u) * 0.2, 0.012), band(0.031), 0, 0.4); }
  for (let i = 0; i < 6; i++) { const u = i / 2.5 - 1; hair(strand(PI + u * 0.85 + wob(0.1), -0.42, wob(0.4), 0.075 + r() * 0.035, 0.1, 0.009, 0.14, 7), lockShape(0.016, 0.009), 0.9, 0.7); }
  for (const k of [1, -1]) {
    hair(strand(k * 1.08, 0.66, k * 0.05, 0.295, 0.34, 0.0105, -0.13, 13), lockShape(0.025, 0.013), 1.2);
    hair(strand(k * 1.34, 0.6, 0, 0.245, 0.34, 0.0115, -0.1, 12), lockShape(0.026, 0.014), 1.1);
    hair(strand(k * 1.62, 0.5, 0, 0.185, 0.3, 0.012, -0.02, 10), lockShape(0.025, 0.014), 0.9, 0.9);
  }
  for (const [a, lean, long, w] of [[-0.9, -0.5, 0.228, 0.026], [-0.66, -0.42, 0.205, 0.028], [-0.42, -0.3, 0.19, 0.028], [-0.17, -0.2, 0.184, 0.026], [0.06, 0.12, 0.172, 0.022], [0.27, 0.42, 0.19, 0.026], [0.5, 0.5, 0.203, 0.028], [0.74, 0.55, 0.216, 0.028], [0.96, 0.5, 0.23, 0.025]])
    hair(strand(a, 1.02, lean, long, 0.09, 0.0125, 0.02, 11), lockShape(w, 0.0115), 0.7, 0.72);
  for (const [a, e, long] of [[0.5, 1.12, 0.075], [-0.8, 1.05, 0.06], [2.6, 1.2, 0.07]]) hair(strand(a, e, 0.6, long, -0.12, 0.016, 0.3, 7), lockShape(0.0085, 0.006), 1.3, 0.8);
  const path = new THREE.CatmullRomCurve3([...JOINTS.slice(TAIL).map(([, x, y, z]) => new THREE.Vector3(x, y, z)), new THREE.Vector3(...TAIL_END), new THREE.Vector3(0, 1.19, -0.262)]), chain = (t: number): Skin => { const u = min(3, t * 5), k = min(2, u | 0); return [[TAIL + k, 1 - (u - k)], [TAIL + k + 1, u - k]]; };
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, inner = i < 5 ? 0.4 : 1, end = inner < 1 ? 1 : 0.66 + r() * 0.32, lean = wob(0.07);
    const pts = Array.from({ length: 13 }, (_, j) => { const t = (j / 12) * end, c = path.getPoint(t), d = inner * (0.012 + 0.05 * sin(PI * min(1, t * 1.02 + 0.03)) ** 0.75); return c.add(new THREE.Vector3(sin(a) * d + lean * t * t, cos(a) * d * max(0, 1 - t * 2.4), cos(a) * d * min(1, t * 2.4))); });
    s.skin(sweep(pts, lockShape(0.031, 0.018), LENS, () => new THREE.Vector3(sin(a), cos(a) * 0.4 + 0.1, cos(a) - 0.25)), { color: INK, kind: HAIR, skin: (_p, t) => chain(t * end), sway: (t) => t * t * 0.5, uv: (_p, turn, t) => [turn, 0.2 + t * 0.8] });
  }
  s.add(new THREE.TorusGeometry(0.023, 0.011, 8, 18).translate(0, 1.614, -0.142), 0xd63b34, RED, TAIL);
  s.add(new THREE.TorusGeometry(0.025, 0.0055, 6, 18).translate(0, 1.614, -0.156), 0xe8b04a, GOLD, TAIL);
  for (const k of [1, -1]) {
    const pts = curve([[k * 0.014, 1.62, -0.146], [k * 0.062, 1.668, -0.166], [k * 0.12, 1.7, -0.19], [k * 0.182, 1.696, -0.222]], 11);
    s.skin(sweep(pts, (t) => [0.003 + 0.032 * sin(PI * t ** 0.8) ** 0.85, 0.004], LENS, () => new THREE.Vector3(k * -0.3, 0.55, -0.75)), { color: 0xffffff, kind: GLOW, skin: only(TAIL), sway: (t) => t * 0.8 });
  }

  const pleat = (k: number) => (a: number) => k * (sin(a * 9 + 0.6) * 0.62 + sin(a * 5 + 1.9) * 0.5);
  const body: [y: number, rx: number, rz: number, z: number, fold: number][] = [
    [1.335, 0.052, 0.05, -0.012, 0], [1.322, 0.078, 0.064, -0.012, 0], [1.302, 0.13, 0.076, -0.01, 0], [1.27, 0.156, 0.088, -0.008, 0], [1.22, 0.158, 0.098, -0.004, 0], [1.16, 0.15, 0.1, 0, 0], [1.09, 0.136, 0.092, 0, 0], [1.03, 0.123, 0.084, -0.002, 0.01],
    [0.985, 0.119, 0.082, -0.002, 0.01], [0.945, 0.126, 0.09, -0.002, 0.02], [0.89, 0.143, 0.107, -0.002, 0.03], [0.83, 0.16, 0.124, 0, 0.045], [0.77, 0.176, 0.141, 0, 0.06], [0.71, 0.191, 0.156, 0, 0.075], [0.65, 0.204, 0.169, 0, 0.09], [0.61, 0.211, 0.176, 0, 0.1], [0.606, 0.203, 0.168, 0, 0.1],
  ];
  s.skin(body.map(([y, rx, rz, z, fold]) => ring(y, rx, rz, 54, 0, z, pleat(fold))), { color: 0xf5ead4, kind: IVORY, skin: trunk, uv: (p, turn) => [turn, (1.335 - p[1]) / 0.729] });
  const waist = ([[0.94, 0.129, 0.093], [0.948, 0.139, 0.102], [0.975, 0.137, 0.1], [1.002, 0.135, 0.098], [1.014, 0.125, 0.088]] as const).map(([y, a, b]) => ring(y, a, b, 40, 0, -0.002, (t) => sin(t * 11 + y * 90) * 0.012));
  s.skin(waist, { color: 0x33518a, kind: CLOTH, skin: trunk });
  for (const y of [0.952, 1.0]) s.skin([ring(y - 0.004, 0.138, 0.101, 40, 0, -0.002), ring(y, 0.1425, 0.1055, 40, 0, -0.002), ring(y + 0.004, 0.138, 0.101, 40, 0, -0.002)], { color: 0xe8b04a, kind: GOLD, skin: trunk });
  for (const [x, z, long] of [[0.118, 0.075, 0.3], [0.092, 0.092, 0.24]]) s.skin(sweep(curve([[x, 0.972, z], [x + 0.022, 0.9, z + 0.03], [x + 0.03, 0.82, z + 0.04], [x + 0.034, 0.972 - long, z + 0.036]], 8), (t) => [0.02 + 0.012 * t, 0.004], LENS, () => new THREE.Vector3(0.6, 0.1, 0.8)), { color: 0x33518a, kind: CLOTH, skin: trunk, sway: (t) => t * t * 0.9 });

  for (const [k, arm, leg] of [[1, ARM, LEG], [-1, ARM + 3, LEG + 3]]) {
    const up = (y: number) => k * lerp(0.176, 0.158, smooth(0.8, 1.272, y)), sleeve = (p: V3): Skin => { const c = smooth(1.235, 1.3, p[1]) * 0.55; return c > 0 ? [[CHEST, c], [arm, 1 - c]] : bend(arm, arm + 1, 1.03, 0.05)(p); };
    s.skin(([[1.322, 0.012], [1.31, 0.04], [1.28, 0.056], [1.23, 0.059], [1.16, 0.055], [1.09, 0.053], [1.04, 0.054], [1.0, 0.057], [0.965, 0.061], [0.945, 0.063], [0.942, 0.056]] as const).map(([y, w]) => ring(y, w, w * 1.04, 20, up(y), -0.008, (a) => sin(a * 6 + y * 34) * 0.03)), { color: 0xf5ead4, kind: IVORY, skin: sleeve, uv: (p, turn) => [turn, lerp(0.7, 1, smooth(1.3, 0.942, p[1]) ** 3)] });
    s.skin(([[0.985, 0.038], [0.95, 0.039], [0.9, 0.036], [0.85, 0.031], [0.822, 0.028]] as const).map(([y, w]) => ring(y, w, w, 14, up(y), -0.006)), { color: 0x7a4a30, kind: LEATHER, skin: only(arm + 1) });
    for (const [y, w] of [[0.93, 0.0395], [0.828, 0.0305]]) s.add(new THREE.TorusGeometry(w, 0.0052, 6, 18).rotateX(PI / 2).translate(up(y), y, -0.006), 0xe8b04a, GOLD, arm + 1);
    const x = k * 0.176, flesh = { color: 0xd69c74, kind: SKIN, skin: only(arm + 2) };
    s.skin([ring(0.83, 0.018, 0.02, 12, x), ring(0.8, 0.0165, 0.024, 12, x, 0.002), ring(0.77, 0.0155, 0.032, 12, x, 0.003), ring(0.742, 0.0145, 0.033, 12, x, 0.002), ring(0.732, 0.006, 0.024, 12, x, 0.002)], flesh);
    for (let i = 0; i < 4; i++) { const z = 0.0255 - i * 0.0158, d = i === 3 ? 0.86 : 1; s.skin(tube([[x, 0.746, z], [x - k * 0.003, 0.746 - 0.03 * d, z], [x - k * 0.017, 0.746 - 0.05 * d, z], [x - k * 0.036, 0.746 - 0.046 * d, z]], 0.0094, 0.0072, 7, 6), flesh); }
    s.skin(tube([[x - k * 0.004, 0.79, 0.026], [x - k * 0.012, 0.764, 0.042], [x - k * 0.026, 0.742, 0.043]], 0.0105, 0.0075, 7, 5), flesh);

    const knee = bend(leg, leg + 1, 0.455, 0.06), hip = (y: number) => k * lerp(0.09, 0.082, smooth(0.2, 0.845, y));
    s.skin(([[0.66, 0.066], [0.62, 0.07], [0.57, 0.074], [0.47, 0.071], [0.4, 0.073], [0.33, 0.076], [0.28, 0.07], [0.245, 0.056], [0.235, 0.044]] as const).map(([y, w]) => ring(y, w, w * 1.05, 22, hip(y), 0.002, (a) => sin(a * 7 + y * 26) * 0.035 * smooth(0.6, 0.3, y))), { color: 0x3a4d80, kind: CLOTH, skin: knee });
    s.skin(([[0.275, 0.05], [0.268, 0.054], [0.2, 0.047], [0.13, 0.04], [0.085, 0.042], [0.05, 0.044]] as const).map(([y, w]) => ring(y, w, w * 1.08, 16, k * 0.09, -0.004)), { color: 0x7a4a30, kind: LEATHER, skin: bend(leg + 1, leg + 2, 0.1, 0.03) });
    s.skin([ring(0.268, 0.0545, 0.058, 18, k * 0.09, -0.004), ring(0.262, 0.0575, 0.061, 18, k * 0.09, -0.004), ring(0.254, 0.0545, 0.058, 18, k * 0.09, -0.004)], { color: 0xe8b04a, kind: GOLD, skin: only(leg + 1) });
    const foot = curve([[k * 0.09, 0.05, -0.068], [k * 0.09, 0.052, -0.05], [k * 0.091, 0.05, 0.0], [k * 0.094, 0.036, 0.07], [k * 0.096, 0.03, 0.125], [k * 0.095, 0.05, 0.166], [k * 0.094, 0.078, 0.176]], 14);
    s.skin(sweep(foot, (t) => { const w = t < 0.12 ? 0.02 + t * 0.2 : t < 0.7 ? 0.044 : lerp(0.044, 0.004, (t - 0.7) / 0.3); return [w, min(w * 1.1, lerp(0.05, 0.024, min(1, t * 1.4)))]; }, disc(14), () => new THREE.Vector3(0, 1, 0.01)), { color: 0x6b3f28, kind: LEATHER, skin: only(leg + 2) });
  }
  return s.done();
}

export const QUIVER_FOOT: V3 = [-0.168, 0.61, 0.045];

export function gear() {
  const s = new Sculpt(), lean = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.62, 0, 0.2)).setPosition(-0.205, 0.79, -0.085), slung = (g: THREE.BufferGeometry) => g.applyMatrix4(lean);
  for (const [y, a, w] of [[1.335, 0.074, 0.026], [1.366, 0.066, 0.022]])
    s.skin(Array.from({ length: 27 }, (_, i) => { const t = (i / 26) * PI * 2; return disc(9).map(([p, q]): V3 => [sin(t) * (a + p * w * 0.8), y + q * w + cos(t) * -0.014 + sin(t * 3 + y * 40) * 0.004, cos(t) * (a * 0.94 + p * w * 0.8) - 0.004]); }), { color: 0xe23a33, kind: RED, skin: (p) => bend(NECK, CHEST, 1.33, 0.05)(p), uv: (_p, turn) => [turn, 0.4] });
  s.add(slung(new THREE.CylinderGeometry(0.05, 0.036, 0.44, 14)), 0x6b3f28, LEATHER, HIPS);
  for (const [y, w] of [[0.2, 0.053], [0.08, 0.05], [-0.2, 0.04]]) s.add(slung(new THREE.TorusGeometry(w, 0.0062, 6, 20).rotateX(PI / 2).translate(0, y, 0)), 0xe8b04a, GOLD, HIPS);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257, x = sin(a) * 0.024, z = cos(a) * 0.024, y = 0.3 + (i % 3) * 0.028;
    s.add(slung(new THREE.CylinderGeometry(0.0034, 0.0034, 0.3, 5).translate(x, y - 0.06, z)), 0x9a6a42, LEATHER, HIPS);
    for (let k = 0; k < 3; k++) { const vane = new THREE.PlaneGeometry(0.02, 0.085, 1, 3), p = vane.attributes.position; for (let j = 0; j < p.count; j++) p.setY(j, p.getY(j) - p.getX(j) * 1.2); s.add(slung(vane.translate(0.011, 0, 0).rotateY(k * 2.094 + a).translate(x, y + 0.045, z)), 0xffffff, GLOW, HIPS); }
  }
  const strap = curve([[-0.115, 1.29, -0.09], [-0.1, 1.338, -0.02], [-0.07, 1.3, 0.085], [0.0, 1.19, 0.112], [0.085, 1.07, 0.09], [0.128, 1.0, 0.03]], 18);
  s.skin(sweep(strap, () => [0.014, 0.004], LENS, (p) => new THREE.Vector3(p.x * 0.6, 0.12, p.z + 0.03)), { color: 0x7a4a30, kind: LEATHER, skin: trunk });
  return s.done();
}

export function bow() {
  const s = new Sculpt(), none = (): Skin => [];
  for (const k of [1, -1]) {
    const limb = curve([[0, 0.02 * k, 0.03], [0, 0.13 * k, 0.05], [0, 0.34 * k, 0.03], [0, 0.56 * k, -0.06], [0, 0.72 * k, -0.17], [0, 0.8 * k, -0.17], [0, 0.835 * k, -0.125]], 22);
    s.skin(sweep(limb, (t) => [lerp(0.017, 0.009, t), lerp(0.02, 0.0075, t)], disc(8), () => new THREE.Vector3(0, 0, 1)), { color: 0x8a4a2c, kind: LEATHER, skin: none });
    for (const [y, z, w] of [[0.15, 0.05, 0.022], [0.36, 0.024, 0.0195], [0.57, -0.066, 0.0165], [0.775, -0.175, 0.013]]) s.add(new THREE.TorusGeometry(w, 0.0055, 6, 14).rotateX(PI / 2).translate(0, y * k, z), 0xe8b04a, GOLD, 0);
    s.skin(sweep(curve([[0, 0.2 * k, 0.06], [0, 0.3 * k, 0.075], [0, 0.42 * k, 0.05], [0, 0.52 * k, 0.0]], 8), (t) => [0.004, 0.001 + 0.018 * sin(PI * t)], LENS, () => new THREE.Vector3(0, 0, 1)), { color: 0xffffff, kind: GLOW, skin: none });
  }
  s.skin(tube([[0, -0.1, 0.042], [0, 0, 0.03], [0, 0.1, 0.042]], 0.0215, 0.0215, 10, 6), { color: 0x33518a, kind: CLOTH, skin: none });
  return s.done(false);
}

export function lantern() {
  const s = new Sculpt(), ringAt = (y: number, w: number, d: number) => new THREE.TorusGeometry(w, d, 6, 18).rotateX(PI / 2).translate(0, y, 0);
  s.add(new THREE.ConeGeometry(0.05, 0.045, 8).translate(0, -0.07, 0), 0xe8b04a, GOLD, 0).add(ringAt(-0.093, 0.047, 0.006), 0xe8b04a, GOLD, 0).add(ringAt(-0.185, 0.04, 0.007), 0xe8b04a, GOLD, 0).add(new THREE.CylinderGeometry(0.036, 0.022, 0.022, 10).translate(0, -0.198, 0), 0xe8b04a, GOLD, 0);
  s.add(new THREE.TorusGeometry(0.014, 0.004, 5, 12).translate(0, -0.035, 0), 0xe8b04a, GOLD, 0);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; s.add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.092, 5).translate(sin(a) * 0.043, -0.14, cos(a) * 0.043), 0xe8b04a, GOLD, 0); }
  return s.done(false);
}

export const CALM = 0, HALF = 1, SHUT = 2, FIRM = 3, SAD = 4, GLAD = 5;

export function faceSheet(size: number) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, mm = size / 230;
  c.width = size * 3; c.height = size * 2;
  g.fillStyle = '#d69c74';
  g.fillRect(0, 0, c.width, c.height);
  const path = (d: string) => new Path2D(d), LINE = '#2a1838';
  const eye = (side: number, look: number) => {
    const open = [1, 0.5, 0, 0.74, 0.86, 0][look], up = open * 0.98;
    g.save();
    g.translate(115 + side * 45.5, 120);
    g.scale(side, 1);
    g.lineCap = g.lineJoin = 'round';
    if (!open) {
      const d = look === GLAD ? 'M-19 6C-10 -11 10 -12 21 5' : 'M-19 0C-9 11 11 11 22 -1';
      g.strokeStyle = LINE; g.lineWidth = 3.6; g.stroke(path(d));
      g.lineWidth = 2.2; g.stroke(path(look === GLAD ? 'M19 2L26 1M16 -2L23 -6' : 'M17 4L24 8M21 0L28 2'));
      g.restore();
      return;
    }
    const white = path(`M-19 3C-13 ${-15 * up} 7 ${-23 * up} 22 -2C16 13 -8 16 -19 3Z`);
    g.save();
    g.clip(white);
    g.fillStyle = '#fffaf4'; g.fillRect(-30, -30, 60, 60);
    const iris = g.createLinearGradient(0, -17, 0, 14);
    iris.addColorStop(0, '#3b1710'); iris.addColorStop(0.42, '#9a4312'); iris.addColorStop(0.75, '#ef9626'); iris.addColorStop(1, '#ffd76a');
    g.fillStyle = '#331320'; g.beginPath(); g.ellipse(1, -1.5, 12.6, 15.8, 0, 0, 6.3); g.fill();
    g.fillStyle = iris; g.beginPath(); g.ellipse(1, -1.5, 11.2, 14.4, 0, 0, 6.3); g.fill();
    g.globalAlpha = 0.75; g.fillStyle = '#ffe99a'; g.beginPath(); g.ellipse(1, 7.4, 7, 4, 0, 0, 6.3); g.fill(); g.globalAlpha = 1;
    g.fillStyle = '#240b14'; g.beginPath(); g.ellipse(1, -2.5, 4.9, 7, 0, 0, 6.3); g.fill();
    const shade = g.createLinearGradient(0, -18 * up, 0, -18 * up + 15);
    shade.addColorStop(0, 'rgba(58,40,110,.62)'); shade.addColorStop(1, 'rgba(58,40,110,0)');
    g.fillStyle = shade; g.fillRect(-30, -30, 60, 60);
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(1 - side * 4.6, -8 + (1 - open) * 8, 3.9, 4.7, 0, 0, 6.3); g.fill();
    g.beginPath(); g.arc(1 + side * 5, 4.6, look === SAD ? 2.9 : 2, 0, 6.3); g.fill();
    if (look === SAD) { g.globalAlpha = 0.85; g.beginPath(); g.ellipse(0, 11.2, 12, 1.7, 0, 0, 6.3); g.fill(); g.globalAlpha = 1; }
    g.restore();
    g.fillStyle = LINE;
    g.fill(path(`M-20.5 4C-15 ${-17 * up} 7 ${-28 * up} 25 -4.5L30 -8.5C27.5 -4 26 -1.5 22 1C9 ${-20 * up} -11 ${-13 * up} -20.5 4Z`));
    g.fill(path(`M20 ${-9 * up}L28.5 ${-15 * up - 1}L23.5 ${-6 * up}Z`));
    g.strokeStyle = 'rgba(132,66,58,.75)'; g.lineWidth = 1.2; g.stroke(path(`M-12 ${-21 * up - 1}C-3 ${-28 * up - 1.5} 9 ${-28 * up - 1} 19 ${-18 * up - 2}`));
    g.strokeStyle = 'rgba(96,42,48,.85)'; g.lineWidth = 1.5; g.stroke(path('M5 13.4C12 12.6 17 9 20.5 3.5'));
    g.restore();
  };
  const brow = (side: number, look: number) => {
    const [a, b, d] = look === FIRM ? [-29, -42, -44] : look === SAD ? [-43, -45, -33] : look === GLAD ? [-40, -50, -41] : [-36, -45, -38];
    g.save(); g.translate(115 + side * 45.5, 120); g.scale(side, 1);
    g.fillStyle = '#2b2548'; g.fill(path(`M-19 ${a}C-8 ${b - 2} 10 ${b - 2} 27 ${d}C10 ${b + 2.6} -7 ${b + 3.4} -18 ${a + 4.6}Z`));
    g.restore();
  };
  for (let look = 0; look < 6; look++) {
    g.save();
    g.translate((look % 3) * size, (look / 3 | 0) * size);
    g.beginPath(); g.rect(2, 2, size - 4, size - 4); g.clip();
    g.scale(mm, mm);
    g.fillStyle = 'rgba(150,72,96,.42)';
    g.fill(path('M6 0H224V96L214 118L204 92L192 104L180 84L160 97L146 80L126 90L112 76L94 92L78 80L62 98L46 84L34 104L24 92L14 120L6 96Z'));
    for (const side of [-1, 1]) {
      const x = 115 + side * 62, y = 149, glow = g.createRadialGradient(x, y, 0, x, y, 23);
      glow.addColorStop(0, `rgba(236,84,78,${look === GLAD ? 0.5 : 0.34})`); glow.addColorStop(1, 'rgba(236,84,78,0)');
      g.fillStyle = glow; g.fillRect(x - 24, y - 24, 48, 48);
      g.strokeStyle = 'rgba(190,66,62,.45)'; g.lineWidth = 1.1;
      for (let i = -1; i < 2; i++) g.stroke(path(`M${x + i * 6 + 2} ${y - 4}L${x + i * 6 - 2} ${y + 4}`));
      eye(side, look);
      brow(side, look);
    }
    g.fillStyle = 'rgba(150,64,60,.6)'; g.fill(path('M114 156L121.5 160.5L113.5 162Z'));
    g.strokeStyle = '#8a3a3c'; g.lineWidth = 2; g.lineCap = 'round';
    if (look === GLAD) {
      g.fillStyle = '#8c2f38'; g.fill(path('M102 183Q115 187 128 183Q124 199 115 199Q106 199 102 183Z'));
      g.fillStyle = '#f0897f'; g.fill(path('M107 194Q115 188 123 194Q119 199 115 199Q111 199 107 194Z'));
      g.stroke(path('M101 182.5Q115 187 129 182.5'));
    } else g.stroke(path(look === SAD ? 'M106 189.5Q115 185 124 189.5' : look === FIRM ? 'M106 187.5L115 186.6L124 187.5' : 'M105 186.5Q115 190 125 186'));
    if (look !== GLAD) { g.strokeStyle = 'rgba(160,72,66,.5)'; g.lineWidth = 1.5; g.stroke(path('M111 194Q115 195.4 119 194')); }
    g.fillStyle = 'rgba(255,246,226,.92)';
    for (const side of [-1, 1]) { g.save(); g.translate(115, 0); g.scale(side, 1); g.fill(path('M52 160C62 158 74 151 81 141C78 153 66 163 53 164Z')); g.restore(); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
