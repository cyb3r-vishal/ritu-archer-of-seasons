import * as THREE from 'three';
import { halo, Ribbon, TINT } from './actors';
import { along, shared } from './beast';
import { rng, smooth, type Season } from './field';
import { CEL, CEL_HEAD, contour, patch } from './glsl';
import { blob, disc, LENS, Sculpt, sweep, type V3 } from './sculpt';

type V = THREE.Vector3;
const { clamp, damp, lerp } = THREE.MathUtils, { sin, cos, max, min, PI, round } = Math;
const vec = (p: V3) => new THREE.Vector3(...p);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const spin = (x: number, y: number, z: number) => q1.setFromEuler(e1.set(x, y, z));
const UP = new THREE.Vector3(0, 1, 0);

const COAT = 0, MANE = 1, FEATHER = 2, GOLD = 3, EYE = 4, CLOTH = 5, GEM = 6;
const HIP = 0, WAIST = 1, CHEST = 2, NECK = 3, NAPE = 4, HEAD = 5, FORE = 6, HIND = 12, TAIL = 18, WING = 21;
const JOINTS: [parent: number, ...V3][] = [
  [-1, 0, 1.36, -0.62], [HIP, 0, 1.36, -0.16], [WAIST, 0, 1.38, 0.36], [CHEST, 0, 1.56, 0.72], [NECK, 0, 1.98, 0.93], [NAPE, 0, 2.27, 1.15],
  [CHEST, 0.19, 1.2, 0.44], [6, 0.205, 0.72, 0.46], [7, 0.205, 0.25, 0.45], [CHEST, -0.19, 1.2, 0.44], [9, -0.205, 0.72, 0.46], [10, -0.205, 0.25, 0.45],
  [HIP, 0.19, 1.22, -0.68], [12, 0.215, 0.66, -0.92], [13, 0.215, 0.25, -0.85], [HIP, -0.19, 1.22, -0.68], [15, -0.215, 0.66, -0.92], [16, -0.215, 0.25, -0.85],
  [HIP, 0, 1.46, -1.02], [18, 0, 1.36, -1.34], [19, 0, 1.12, -1.62],
  [CHEST, 0.17, 1.5, 0.3], [21, 0.82, 1.66, 0.04], [22, 1.66, 1.7, 0.36], [CHEST, -0.17, 1.5, 0.3], [24, -0.82, 1.66, 0.04], [25, -1.66, 1.7, 0.36],
];
const SEAT = vec([0, 1.6, 0.0]);

const TRUNK = [[0, 1.36, -1.07, 0.02, 0.03, 0], [0, 1.345, -1.0, 0.15, 0.165, 0], [0, 1.325, -0.86, 0.245, 0.25, 0], [0, 1.31, -0.66, 0.285, 0.285, 0.05], [0, 1.28, -0.42, 0.262, 0.27, 0.5], [0, 1.235, -0.14, 0.284, 0.31, 1], [0, 1.235, 0.14, 0.288, 0.325, 1.5], [0, 1.27, 0.4, 0.262, 0.335, 2], [0, 1.38, 0.6, 0.215, 0.315, 2.2], [0, 1.58, 0.74, 0.158, 0.27, 2.7], [0, 1.8, 0.835, 0.12, 0.215, 3.2], [0, 2.02, 0.94, 0.1, 0.165, 3.8], [0, 2.18, 1.06, 0.092, 0.132, 4.3], [0, 2.28, 1.17, 0.08, 0.1, 4.8], [0, 2.32, 1.23, 0.01, 0.01, 5]];
const SPINE = [HIP, WAIST, CHEST, NECK, NAPE, HEAD];
const LIMBS = [
  { keys: [[0.14, 1.44, 0.42, 0.06, 0.14, 0.3], [0.18, 1.28, 0.44, 0.1, 0.17, 0.75], [0.2, 1.08, 0.44, 0.086, 0.128, 1], [0.205, 0.92, 0.45, 0.064, 0.088, 1.1], [0.205, 0.74, 0.46, 0.054, 0.062, 1.5], [0.205, 0.67, 0.462, 0.047, 0.054, 1.65], [0.205, 0.52, 0.455, 0.033, 0.041, 2], [0.205, 0.35, 0.45, 0.033, 0.041, 2.2], [0.205, 0.25, 0.45, 0.044, 0.05, 2.5], [0.205, 0.17, 0.475, 0.037, 0.042, 3], [0.205, 0.1, 0.505, 0.052, 0.056, 3], [0.205, 0.012, 0.545, 0.067, 0.077, 3], [0.205, 0, 0.55, 0.004, 0.004, 3]], from: CHEST, at: FORE },
  { keys: [[0.11, 1.44, -0.7, 0.07, 0.18, 0.3], [0.18, 1.28, -0.72, 0.145, 0.255, 0.7], [0.21, 1.07, -0.66, 0.122, 0.2, 1], [0.215, 0.91, -0.7, 0.086, 0.135, 1.15], [0.215, 0.77, -0.82, 0.058, 0.083, 1.4], [0.215, 0.66, -0.915, 0.049, 0.07, 1.6], [0.215, 0.51, -0.9, 0.035, 0.045, 2], [0.215, 0.35, -0.87, 0.034, 0.042, 2.2], [0.215, 0.25, -0.85, 0.044, 0.05, 2.5], [0.215, 0.17, -0.82, 0.037, 0.042, 3], [0.215, 0.1, -0.79, 0.052, 0.057, 3], [0.215, 0.012, -0.755, 0.067, 0.077, 3], [0.215, 0, -0.75, 0.004, 0.004, 3]], from: HIP, at: HIND },
];
const SKULL = [[0, 2.36, 1.17, 0.05, 0.06], [0, 2.335, 1.24, 0.094, 0.118], [0, 2.27, 1.33, 0.104, 0.146], [0, 2.19, 1.41, 0.09, 0.13], [0, 2.1, 1.49, 0.066, 0.098], [0, 2.02, 1.56, 0.054, 0.076], [0, 1.955, 1.615, 0.055, 0.07], [0, 1.9, 1.66, 0.058, 0.068], [0, 1.862, 1.692, 0.044, 0.05], [0, 1.846, 1.706, 0.004, 0.004]];

function body() {
  const s = new Sculpt(), r = rng(52);
  const loft = (keys: number[][], n: number, sides: number, out: V3, skin: (b: number) => [number, number][], kind = COAT) => {
    const rows = Array.from({ length: n + 1 }, (_, i) => along(keys, i / n));
    const rings = sweep(rows.map(([x, y, z]) => new THREE.Vector3(x, y, z)), (t) => { const k = rows[round(t * n)]; return [max(0.003, k[3]), max(0.003, k[4])]; }, disc(sides), () => vec(out));
    s.skin(rings, { color: 0xffffff, kind, skin: (_p, t) => skin(rows[round(t * n)][5]) });
    return rings;
  };
  const trunk = loft(TRUNK, 46, 24, [0, 1, 0], (b) => shared(SPINE, b));
  for (const { keys, from, at } of LIMBS) for (const i of [0, 1]) loft(keys.map(([x, ...rest]) => [i ? -x : x, ...rest]), 34, 12, [0, 0.4, 1], (b) => shared([from, at + i * 3, at + i * 3 + 1, at + i * 3 + 2], b));
  loft(SKULL.map((k) => [...k, 0]), 30, 18, [0, 1, 0.5], () => [[HEAD, 1]]);
  loft([[0, 1.44, -0.96, 0.05, 0.06, 0], [0, 1.45, -1.06, 0.052, 0.055, 0.6], [0, 1.4, -1.28, 0.035, 0.035, 1.2], [0, 1.28, -1.46, 0.02, 0.02, 1.8], [0, 1.2, -1.56, 0.004, 0.004, 2]], 10, 8, [0, 1, 0], (b) => shared([HIP, TAIL, TAIL + 1], b));

  const lock = (p: V, dir: V, out: V, long: number, wide: number, curl: V, joints: [number, number][], tone: number) => {
    const d = dir.clone().normalize(), at = p.clone().addScaledVector(out, -0.02), pts = [at.clone()], n = 10;
    for (let i = 1; i < n; i++) { at.addScaledVector(d, long / (n - 1)); pts.push(at.clone()); d.addScaledVector(curl, (i / n) * 0.42).normalize(); }
    s.skin(sweep(pts, (t) => { const k = t < 0.25 ? 0.5 + 2 * t : max(0.012, 1 - ((t - 0.25) / 0.75) ** 1.7); return [wide * k, wide * 0.34 * k]; }, LENS, () => out.clone()), { color: new THREE.Color(r(), tone, r()).getHex(), kind: MANE, skin: () => joints, sway: (t) => t * t * long });
  };
  for (let i = 0; i < 30; i++) {
    const t = 0.6 + (i / 29) * 0.36, k = along(TRUNK, t), b = along(TRUNK, min(1, t + 0.02)), f = new THREE.Vector3(0, b[1] - k[1], b[2] - k[2]).normalize(), up = new THREE.Vector3(0, f.z, -f.y), side = (i % 3) - 1;
    for (let j = 0; j < 2; j++) lock(new THREE.Vector3(side * 0.028 + (r() - 0.5) * 0.02, k[1], k[2]).addScaledVector(up, k[4] * 0.93), up.clone().multiplyScalar(0.75).addScaledVector(f, -0.75 - j * 0.3).add(v1.set(side * 0.35, 0, 0)), new THREE.Vector3(side * 0.6 + (r() - 0.5) * 0.4, 0.4, 0.2).normalize(), 0.2 + r() * 0.12 + (i / 30) * 0.4, 0.048 + r() * 0.016, new THREE.Vector3((r() - 0.5) * 0.3 + side * 0.4, -0.8 + r() * 0.3, -0.35), shared(SPINE, k[5]), (i + j * 0.5) / 30);
  }
  for (let i = 0; i < 5; i++) lock(new THREE.Vector3((i - 2) * 0.018, 2.42, 1.2), new THREE.Vector3((i - 2) * 0.14, 0.15, 1), new THREE.Vector3((i - 2) * 0.2, 0.7, 0.7).normalize(), 0.24 + r() * 0.1, 0.03, new THREE.Vector3((i - 2) * 0.1, -1.3, 0.2), [[HEAD, 1]], 1);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, k = (i / 34) ** 0.8, at = along([[1.45, -1.05], [1.4, -1.28], [1.24, -1.5]], k), out = new THREE.Vector3(sin(a), cos(a) * 0.8 + 0.2, 0).normalize(), j = k * 1.9;
    lock(new THREE.Vector3(0, at[0], at[1]).addScaledVector(out, 0.03), new THREE.Vector3(sin(a) * 0.35, 0.1 + cos(a) * 0.3, -1), out, 1.05 + r() * 0.5 - k * 0.25, 0.062 + r() * 0.02, new THREE.Vector3(sin(a) * 0.1, -0.22 - r() * 0.2, -0.5), shared([TAIL, TAIL + 1, TAIL + 2], j), r());
  }
  for (const { at } of LIMBS) for (const i of [0, 1]) { const [, x, y, z] = JOINTS[at + i * 3 + 2]; for (let k = 0; k < 7; k++) { const a = PI + ((k + 0.5) / 7 - 0.5) * 3.4, out = new THREE.Vector3(sin(a), 0.1, cos(a)); lock(new THREE.Vector3(x, y + 0.02, z).addScaledVector(out, 0.03), new THREE.Vector3(sin(a) * 0.5, -1, cos(a) * 0.8), out, 0.2 + r() * 0.1, 0.03, new THREE.Vector3(sin(a), 0.2, cos(a) - 0.4), [[at + i * 3 + 2, 1]], 0.2); } }

  const head = (): [number, number][] => [[HEAD, 1]];
  for (const k of [1, -1]) {
    const ear = [vec([k * 0.05, 2.36, 1.2]), vec([k * 0.07, 2.44, 1.205]), vec([k * 0.088, 2.505, 1.222]), vec([k * 0.09, 2.556, 1.25])];
    s.skin(sweep(ear, (t) => [[0.036, 0.05, 0.036, 0.002][round(t * 3)], [0.02, 0.02, 0.014, 0.002][round(t * 3)]], disc(8), () => new THREE.Vector3(0, 0.1, 1)), { color: 0xffffff, kind: COAT, skin: head, uv: (_p, a) => [a, 2] });
    const place = (rows: V3[][], x: number, y: number, z: number, lean: number) => rows.map((row) => row.map((p): V3 => { v1.set(...p).applyEuler(e1.set(lean, k * 0.32, 0)); return [x + v1.x, y + v1.y, z + v1.z]; }));
    s.skin(place(blob(0, 0, 0, 0.016, 0.036, 0.042, 12, 8), k * 0.0945, 2.262, 1.352, 0.75), { color: 0x100a1c, kind: EYE, skin: head, uv: (p) => [(p[2] - 1.352) / 0.042, (p[1] - 2.262) / 0.036] });
    s.skin(place(blob(0, 0, 0, 0.01, 0.017, 0.024, 8, 5), k * 0.05, 1.915, 1.662, 0.9), { color: 0x4b3850, kind: EYE, skin: head, uv: () => [9, 9] });
    const rein = new THREE.CatmullRomCurve3([vec([k * 0.062, 1.97, 1.56]), vec([k * 0.2, 1.72, 1.12]), vec([k * 0.215, 1.6, 0.66]), vec([k * 0.09, 1.66, 0.24])]).getPoints(16);
    s.skin(sweep(rein, () => [0.009, 0.009], disc(5), () => UP.clone()), { color: 0xe23a33, kind: CLOTH, skin: (_p, t) => shared([HEAD, NAPE, NECK, CHEST], t * 3), uv: () => [0.5, 0.5] });
    s.skin(blob(k * 0.066, 1.975, 1.555, 0.012, 0.026, 0.026, 8, 5), { color: 0xffc45a, kind: GOLD, skin: head });
  }
  const seat = Array.from({ length: 15 }, (_, j) => { const t = j / 14, z = lerp(-0.27, 0.27, t), w = 0.17 * sin(PI * (0.08 + t * 0.84)) ** 0.5; return Array.from({ length: 16 }, (_, i): V3 => { const a = (i / 16) * PI * 2, y = 1.545 + 0.055 * (2 * t - 1) ** 2 + (j === 0 || j === 14 ? 0.015 : 0); return [sin(a) * w * (cos(a) < 0 ? 1.12 : 1), y + max(cos(a), -0.3) * 0.045 - sin(a) ** 2 * 0.05, z]; }); });
  s.skin(seat, { color: 0xc42a35, kind: CLOTH, skin: (_p, t) => shared([WAIST, CHEST], 0.2 + t * 0.6), uv: (_p, a, t) => [a, 0.15 + t * 0.7] });
  for (const z of [-0.27, 0.27]) s.skin(sweep(Array.from({ length: 13 }, (_, i) => { const a = lerp(-1.35, 1.35, i / 12); return new THREE.Vector3(sin(a) * 0.165, 1.565 + cos(a) * 0.075, z); }), () => [0.017, 0.017], disc(7), () => new THREE.Vector3(0, 0, 1)), { color: 0xffc45a, kind: GOLD, skin: () => shared([WAIST, CHEST], z < 0 ? 0.2 : 0.8) });
  const cut: V[] = [], over = (p: V3) => p[1] + 0.246 * p[2] - 1.39;
  trunk.forEach((ring, j) => ring.forEach((p, i) => { for (const o of [ring[(i + 1) % ring.length], trunk[j + 1]?.[i]]) if (o && over(p) * over(o) < 0) { const v = vec(p).lerp(vec(o), over(p) / (over(p) - over(o))); if (v.z > 0.12) cut.push(v); } }));
  cut.sort((a, b) => Math.atan2(a.x, a.z - 0.1) - Math.atan2(b.x, b.z - 0.1));
  const strap = new THREE.CatmullRomCurve3(cut.filter((p, i) => !i || p.distanceTo(cut[i - 1]) > 0.012)).getSpacedPoints(30), aside = (p: V) => new THREE.Vector3(p.x, 0, p.z - 0.1).normalize();
  s.skin(sweep(strap, () => [0.024, 0.009], disc(8), aside), { color: 0xe23a33, kind: CLOTH, skin: () => shared(SPINE, 2.05), uv: (_p, a) => [0.5, 0.5 + 0.34 * sin(a * PI * 2)] });
  for (let i = -3; i <= 3; i++) { const p = strap[15 + i * 3], o = aside(p); s.skin(blob(p.x + o.x * 0.016, p.y - 0.04, p.z + o.z * 0.016, 0.021, 0.028, 0.021, 8, 6), { color: 0xffc45a, kind: GOLD, skin: () => shared(SPINE, 2.05) }); }
  s.skin(blob(0, 2.33, 1.43, 0.02, 0.034, 0.018, 8, 6), { color: 0xffffff, kind: GEM, skin: head });
  return s;
}

function wings(s: Sculpt) {
  const r = rng(91);
  for (const k of [1, -1]) {
    const J = WING + (k > 0 ? 0 : 3), bone = [vec(JOINTS[J].slice(1) as V3), vec(JOINTS[J + 1].slice(1) as V3), vec(JOINTS[J + 2].slice(1) as V3), vec([k * 2.36, 1.66, 0.2])], arm = new THREE.CatmullRomCurve3(bone);
    const hold = (b: number): [number, number][] => shared([J, J + 1, J + 2], clamp(b - 0.5, 0, 1.999));
    s.skin(sweep(arm.getPoints(26), (t) => { const w = lerp(0.12, 0.028, t ** 0.7); return [w * 1.15, w * 0.72]; }, disc(10), () => UP.clone()), { color: 0xffffff, kind: COAT, skin: (_p, t) => hold(t * 3), uv: (_p, a, t) => [a, 3 + t * 24] });
    const quill = (b: number, turn: number, long: number, wide: number, lift: number, rank: number, forward = 0) => {
      const at = arm.getPoint(clamp(b / 3, 0, 1)), dir = new THREE.Vector3(k * cos(turn), 0, -sin(turn)), pts: V[] = [];
      at.y += lift; at.z += forward;
      for (let i = 0; i < 8; i++) { const t = i / 7; pts.push(at.clone().addScaledVector(dir, long * t).add(v1.set(0, -0.05 * long * t * t * (lift < 0 ? 0.6 : 1) + 0.02 * sin(t * PI), -0.09 * long * t * t))); }
      s.skin(sweep(pts, (t) => { const w = min(1, 0.32 + t * 3.2) * (t > 0.72 ? Math.sqrt(max(0, 1 - ((t - 0.72) / 0.285) ** 2)) : 1); return [max(0.004, wide * w), 0.007]; }, LENS, () => UP.clone()), { color: new THREE.Color().setRGB(r(), rank, clamp(b / 3, 0, 1)).getHex(THREE.LinearSRGBColorSpace), kind: FEATHER, skin: () => hold(b), uv: (_p, a, t) => [LENS[round(a * 6) % 6][0], t] });
    };
    for (let i = 0; i < 11; i++) { const t = i / 10; quill(lerp(2.98, 2.05, t), lerp(0.32, 1.32, t ** 0.85), lerp(1.45, 1.42, t) + 0.38 * sin(PI * min(1, t * 1.25 + 0.12)), 0.088, 0.002 * i, 0); }
    for (let i = 0; i < 12; i++) { const t = i / 11; quill(lerp(1.98, 1.02, t), lerp(1.36, 1.6, t), lerp(1.38, 1.1, t), 0.1, 0.004 + 0.001 * i, 0); }
    for (let i = 0; i < 8; i++) { const t = i / 7; quill(lerp(0.96, 0.18, t), lerp(1.6, 1.74, t), lerp(1.08, 0.66, t), 0.1, 0.004, 0); }
    for (const [row, [long, wide, lift, rank]] of ([[0.66, 0.094, 0.034, 0.4], [0.4, 0.08, 0.056, 0.62], [0.23, 0.062, 0.07, 0.82], [0.56, 0.095, -0.03, 0.45], [0.26, 0.07, -0.05, 0.75]] as const).entries())
      for (let i = 0; i < 26; i++) { const b = 2.94 - ((i + (row % 2) * 0.5) / 26) * 2.8; quill(b, b > 2 ? lerp(1.34, 0.42, b - 2) : lerp(1.7, 1.36, b / 2), long * (0.9 + r() * 0.2) * (b < 0.8 ? 0.6 + b * 0.5 : 1), wide, lift, rank, row === 2 ? 0.02 : 0); }
    for (let i = 0; i < 22; i++) { const b = 2.9 - (i / 22) * 2.8; quill(b, b > 2 ? 0.9 : 1.5, 0.15, 0.05, 0.062, 0.95, 0.055); }
  }
  return s;
}

const VERT = `
attribute vec2 aKind; varying vec2 vK, vPage; varying vec3 vRest, vTone;
uniform vec4 uFlow; uniform vec3 uTint; uniform vec2 uGait;
void stir(inout vec3 p) {
  float t = aKind.y, s = color.r * 40.;
  p += (uFlow.xyz * min(1., .35 + t) + vec3(sin(uTime * 3.7 - t * 5. + s) * .9, sin(uTime * 4.6 - t * 6. + s * 1.7), sin(uTime * 3.1 - t * 4. + s * 2.3) * .6) * uFlow.w) * t;
}
`;
const PAINT = CEL_HEAD + 'uniform vec3 uTint; varying vec3 vTone;';
const COLOUR = `@
  int kind = int(vK.x + .5); vec3 base = vec3(.83, .845, .9); vec2 u = vPage; burn = vec3(.62, .68, .98); gloss = .1; rimmed = .8;
  if (kind == 0) {
    float skin = smoothstep(.55, .8, vfbm(vRest.zy * 5. + vRest.x * 3.));
    vec2 g = vec2(vRest.z * 7.5 + vRest.x * 2., vRest.y * 7.5); float ring_ = cracks(g * .55);
    base = mix(base, vec3(.72, .77, .9), smoothstep(.5, .15, ring_) * smoothstep(-.1, -.7, vRest.z) * smoothstep(1., 1.3, vRest.y) * .5);
    base = mix(base, vec3(.66, .6, .7), smoothstep(1.55, 1.68, vRest.z) * .75 * step(1.8, vRest.y));
    base = mix(base, vec3(.7, .74, .86), smoothstep(.62, .3, vRest.y) * .55 * step(u.y, 1.5));
    base *= .97 + .05 * skin;
    if (u.y > 1.5 && u.y < 2.5) base = mix(base, vec3(.95, .72, .76), smoothstep(.2, .35, abs(u.x - .5)) * .6);
    if (u.y < 1.5 && vRest.y < .098) { base = mix(vec3(.62, .4, .14), vec3(1., .8, .42), smoothstep(.0, .1, vRest.y) + line(vRest.y, .085, .008)); gloss = 2.; }
    if (u.y > 2.9) {
      vec2 q = vec2(u.x * 11., u.y - 3.); q.x += .5 * mod(floor(q.y), 2.); vec2 e = vec2(fract(q.x) - .5, fract(q.y)); float scale = length(vec2(e.x, e.y * .62)) - .5;
      base = mix(vec3(.87, .88, .93), vec3(.62, .68, .88), smoothstep(-.14, .02, scale) * .85) * (.94 + .08 * e.y);
    }
    vec2 c = vec2(abs(vRest.z + .01) - .33, 1.13 - vRest.y); float cloth = max(c.x, c.y + .03 * cos(vRest.z * 44.)), w = fwidth(cloth);
    if (vRest.z < .5 && vRest.z > -.5 && u.y < 1.5 && cloth < 0.) {
      float weave = .92 + .1 * sin(vRest.z * 420.) * sin(vRest.y * 420.), trim = smoothstep(-.05 - w, -.05, cloth) - smoothstep(-.02, -.02 + w, cloth) * .8;
      vec2 d = vec2(fract(vRest.z * 7.) - .5, fract(vRest.y * 7. + .3) - .5); float knot = smoothstep(.2, .17, length(d)) - smoothstep(.12, .09, length(d));
      base = mix(vec3(.78, .1, .14) * weave, vec3(1., .74, .3), max(trim, knot * .8)); burn = vec3(.5, .26, .52); gloss = .06;
    }
    float girth = max(abs(vRest.z - .2) - .035, vRest.y - 1.16);
    if (u.y < 1.5 && vRest.y > .85 && girth < 0.) { base = mix(vec3(.6, .07, .12), vec3(1., .74, .3), line(girth, -.006, .004)); burn = vec3(.5, .26, .52); }
    if (vRest.y > 1.8 && vRest.z > 1.2 && u.y < 1.5) {
      vec2 f = vRest.yz - vec2(2.335, 1.24); float down = dot(f, vec2(-.72, .69)), back = dot(f, vec2(-.69, -.72));
      base = mix(base, vec3(.3, .22, .38), line(back + (down - .55) * (down - .55) * .5, .034, .003) * step(.43, down) * step(down, .66) * .9);
      base = mix(base, base * vec3(.76, .78, .93), (line(length(vec2(down - .13, back - .02)), .118, .004) * step(.0, back) + smoothstep(.05, .0, abs(length(vec2(down - .13, back - .02)) - .135)) * step(.0, back) * .5) * .8);
    }
    float strap = min(abs(dot(vRest.yz, vec2(-.74, .67)) + .885), abs(dot(vRest.yz, vec2(-.74, .67)) + .63)) - .011;
    if (vRest.y > 1.8 && vRest.z > 1.2 && u.y < 1.5 && strap < 0.) { base = vec3(.7, .08, .13); burn = vec3(.5, .26, .52); }
  } else if (kind == 1) {
    float hair = vnoise(vec2(u.x * 34. + vTone.r * 60., u.y * 2.5)), tip = smoothstep(.1, .95, u.y + (hair - .5) * .25);
    base = mix(vec3(.86, .88, .95), mix(vec3(.5, .72, .94), uTint, .62), tip) * (.84 + .28 * hair);
    burn = vec3(.55, .62, .98); own += uTint * tip * tip * (.16 + .3 * uNight); gloss = .16; rimmed = 1.;
  } else if (kind == 2) {
    float x = u.x, rank = vTone.g, barb = vnoise(vec2((u.y * 16. - abs(x) * 2.6) * 3., vTone.r * 90. + x * 1.5)), tip = smoothstep(.45, 1., u.y);
    base = mix(vec3(.84, .86, .94), vec3(.89, .89, .9), rank) * (.9 + .13 * barb);
    float dye = tip * (1. - smoothstep(.0, .5, rank));
    base = mix(base, mix(vec3(.62, .74, .98), uTint, .7), dye * .85);
    base = mix(base, base * vec3(.72, .77, .94), smoothstep(.55, 1., abs(x)) * .75 + line(x, -.12, .035) * .5 * (1. - rank));
    own += uTint * dye * (.1 + .24 * uNight); burn = vec3(.6, .66, 1.); rimmed = .7;
    float back = pow(max(dot(normalize(vRest - vRest + cameraPosition * 0. + (vec4(-vViewPosition, 0.) * viewMatrix).xyz), uSun), 0.), 3.); own += base * uSunCol * back * .3;
  } else if (kind == 3) { base = vec3(1., .72, .3); burn = vec3(.62, .4, .5); gloss = 2.; }
  else if (kind == 4) {
    base = u.x > 5. ? vec3(.3, .22, .32) : mix(vec3(.05, .03, .09), vec3(.2, .16, .42), smoothstep(.1, -.7, u.y)); gloss = 0.; rimmed = .2;
    if (u.x < 5.) own += vec3(1.1) * (smoothstep(.24, .16, length(u - vec2(.28, .4))) + smoothstep(.12, .07, length(u - vec2(-.3, -.35))) * .7);
  } else if (kind == 5) { base = mix(vec3(.74, .09, .14), vec3(1., .74, .3), line(abs(u.y - .5), .3, .02) * step(.2, u.y)); burn = vec3(.5, .26, .52); }
  else { base = uTint; own += uTint * 1.4; gloss = 1.; }
  diffuseColor.rgb = base;`;

export class Steed {
  group = new THREE.Group();
  pos = this.group.position;
  vel = new THREE.Vector3();
  yaw = 0;
  tilt = new THREE.Quaternion();
  dashLeft = 0;
  dashWait = 0;
  beat = 0;
  effort = 0;
  private stride = 0;
  private bank = 0;
  private nose = 0;
  private bob = 0;
  private spread = 0;
  private rush = 0;
  private startle = 0;
  private look = { uFlow: { value: new THREE.Vector4(0, 0, -0.3, 0.05) }, uTint: { value: new THREE.Color(1, 1, 1) } };
  private at = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private turn = JOINTS.map(() => new THREE.Quaternion());
  private home = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private off = JOINTS.map(([p, x, y, z]) => (p < 0 ? new THREE.Vector3(x, y, z) : new THREE.Vector3(x - JOINTS[p][1], y - JOINTS[p][2], z - JOINTS[p][3])));
  private bones = JOINTS.map(() => new THREE.Bone());
  private tips = [1, -1].map((k) => ({ rest: new THREE.Vector3(k * 3.95, 1.6, -0.45), trail: new Ribbon(26, 0.05) }));
  private gem = halo(0.35);

  constructor(scene: THREE.Scene) {
    const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'steed', {
      uniforms: this.look, vHead: VERT, fHead: PAINT,
      v: { begin_vertex: '@\nvK = aKind; vPage = uv; vRest = position; vTone = color.rgb;', skinning_vertex: '@\nstir(transformed);' },
      f: { color_fragment: COLOUR, lights_fragment_begin: CEL },
    });
    const ink = contour(this.look, VERT, 'stir(transformed);', 'aKind.x < .5 ? vec3(.42, .46, .7) : aKind.x < 1.5 ? mix(vec3(.4, .5, .78), uTint * .7, aKind.y) : aKind.x < 2.5 ? vec3(.46, .52, .8) : aKind.x < 3.5 ? vec3(.62, .34, .1) : vec3(.4, .06, .12)', 1.5);
    const skeleton = new THREE.Skeleton(this.bones, this.home.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    const g = wings(body()).done();
    for (const m of [paint, ink]) {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = m === paint;
      this.group.add(mesh);
    }
    this.group.add(this.gem);
    for (const t of this.tips) scene.add(t.trail.mesh);
    this.group.visible = false;
    scene.add(this.group);
  }

  reset(x: number, y: number, z: number, yaw: number) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.dashLeft = this.dashWait = this.bank = this.nose = this.rush = this.startle = 0;
    this.group.visible = true;
    for (const t of this.tips) t.trail.clear();
  }
  hide() { this.group.visible = false; for (const t of this.tips) t.trail.clear(); }
  flinch() { this.startle = 1; }

  fly(dt: number, wish: V, dash: boolean, ahead: V, aiming: boolean) {
    this.dashWait -= dt;
    const began = dash && this.dashWait <= 0;
    if (began) { this.dashLeft = 0.42; this.dashWait = 1.5; this.vel.copy(wish.lengthSq() > 0.05 ? v1.copy(wish).normalize() : ahead).multiplyScalar(44); }
    this.dashLeft -= dt;
    const top = aiming ? 15 : 23;
    if (this.dashLeft <= 0) { const grip = 1 - Math.exp(-dt * (wish.lengthSq() > 0.01 ? 2.3 : 1.5)); this.vel.lerp(v1.copy(wish).multiplyScalar(top), grip); }
    this.pos.addScaledVector(this.vel, dt);
    return began;
  }

  saddle(out: V) { this.on(WAIST, SEAT, out); return out.sub(v2.set(0, 0.79, 0)).applyQuaternion(this.group.quaternion).add(this.pos); }

  private joint(j: number, x: number, y: number, z: number) {
    const p = JOINTS[j][0], q = this.turn[p];
    this.at[j].copy(this.off[j]).applyQuaternion(q).add(this.at[p]);
    this.turn[j].copy(q).multiply(spin(x, y, z));
  }
  private on(j: number, rest: V, out: V) { return out.copy(rest).sub(this.home[j]).applyQuaternion(this.turn[j]).add(this.at[j]); }

  pose(dt: number, time: number, face: number, season: Season, aiming = false, ground = 0): boolean {
    const { at, turn, vel } = this, speed = vel.length(), flat = Math.hypot(vel.x, vel.z);
    const veer = Math.atan2(sin(face - this.yaw), cos(face - this.yaw)), turned = veer * (1 - Math.exp(-dt * 5.5));
    this.yaw += turned;
    const side = v1.copy(vel).applyAxisAngle(UP, -this.yaw).x, rate = clamp(turned / max(dt, 1e-3), -2.4, 2.4), air = 1 - ground;
    this.startle = damp(this.startle, 0, 3, dt);
    this.rush = damp(this.rush, this.dashLeft > 0 ? 1 : 0, this.dashLeft > 0 ? 18 : 4, dt);
    this.bank = damp(this.bank, clamp(-side * 0.028 - rate * 0.26 * min(1, speed / 9), -0.75, 0.75) * air, 4.5, dt);
    this.nose = damp(this.nose, (clamp(-vel.y / 24, -0.8, 0.8) * 0.85 - (1 - min(1, flat / 9)) * 0.16) * air - this.startle * 0.5, 4, dt);
    this.spread = damp(this.spread, aiming ? 1 : 0, 6, dt);

    const climb = clamp(vel.y / 14, -1, 1), want = ground ? 0 : clamp(0.42 + climb * 0.75 + (speed < 11 ? 0.3 : 0) - (speed > 19 ? 0.16 : 0), 0.12, 1.15);
    this.effort = damp(this.effort, want, 3, dt);
    const was = this.beat;
    this.beat = (this.beat + dt * lerp(0.75, 1.95, min(1, this.effort)) * (1 - this.spread * 0.4)) % 1;
    const theta = this.beat < 0.52 ? (this.beat / 0.52) * PI : PI + ((this.beat - 0.52) / 0.48) * PI, amp = (0.2 + 0.62 * this.effort) * (1 - this.spread * 0.78) * (1 - this.rush) * air;
    const lift = cos(theta), raised = smooth(PI, PI * 1.35, theta) * smooth(PI * 2, PI * 1.6, theta);
    this.bob = damp(this.bob, -lift * amp * 0.16, 14, dt);

    const pace = ground ? flat / 3.2 : 0.42 + 0.35 * this.effort;
    this.stride = (this.stride + dt * pace) % 1;
    const step = this.stride * PI * 2, canter = ground * min(1, flat / 3), breath = sin(time * 1.7), swim = air * (1 - this.rush * 0.7);
    at[HIP].set(0, 1.36 + this.bob + canter * sin(step * 1 + 0.4) * 0.09 + breath * 0.006, -0.62);
    turn[HIP].copy(spin(canter * sin(step) * 0.09 - amp * lift * 0.04, 0, 0));
    this.joint(WAIST, -canter * sin(step) * 0.06, clamp(rate * 0.05, -0.12, 0.12), 0);
    this.joint(CHEST, -canter * sin(step) * 0.05 + breath * 0.008, clamp(rate * 0.06, -0.14, 0.14), 0);
    const nod = canter * sin(step + 0.7) * 0.1 + amp * lift * 0.07 + sin(time * 0.8) * 0.02, look = clamp(rate * 0.14 + side * 0.008, -0.4, 0.4);
    this.joint(NECK, 0.26 * swim + this.rush * 0.32 + nod - this.startle * 0.4 - this.nose * 0.12, look * 0.4, 0);
    this.joint(NAPE, 0.12 * swim + this.rush * 0.16 + nod * 0.5, look * 0.35 + sin(time * 0.53) * 0.04, 0);
    this.joint(HEAD, -0.42 * swim - this.rush * 0.55 - nod * 0.9 - this.nose * 0.3 + this.startle * 0.3, look * 0.3 + sin(time * 0.71 + 1) * 0.05, sin(time * 0.6) * 0.03);

    for (let i = 0; i < 4; i++) {
      const front = i < 2, j = (front ? FORE : HIND) + (i % 2) * 3, p = step + [0, 0.9, 2.5, 3.3][i], a = sin(p), b = cos(p);
      if (front) {
        const fold = max(0, b) * 0.75;
        this.joint(j, lerp(-0.85 - a * 0.42 + (i ? 0.25 : 0), -canter * a * 0.6, ground) - this.rush * 0.5 - this.startle * 0.5, 0, 0);
        this.joint(j + 1, lerp(1.2 + fold * 0.8 - (i ? 0 : 0.35), canter * (0.25 + fold * 1.4), ground) - this.rush * 0.5, 0, 0);
        this.joint(j + 2, lerp(0.55 + fold * 0.3, canter * fold * 0.8, ground), 0, 0);
      } else {
        const fold = max(0, -b) * 0.6;
        this.joint(j, lerp(0.42 - a * 0.36 + (i === 3 ? 0.2 : 0), -canter * a * 0.55, ground) + this.rush * 0.42, 0, 0);
        this.joint(j + 1, lerp(-0.1 - fold * 0.7, -canter * fold * 1.1, ground) + this.rush * 0.3, 0, 0);
        this.joint(j + 2, lerp(0.75 + fold * 0.4, canter * fold, ground), 0, 0);
      }
    }
    const stream = min(1, speed / 16) * air;
    for (let i = 0; i < 3; i++) this.joint(TAIL + i, lerp([0.05, -0.12, -0.16][i], [0.42, 0.22, 0.2][i], stream) + sin(time * 2.3 - i * 0.9) * 0.08 * (1 + stream) + canter * sin(step - i) * 0.12, sin(time * 1.6 - i * 0.8) * 0.13 - rate * 0.08, 0);

    for (const [k, J] of [[1, WING], [-1, WING + 3]]) {
      const late = (d: number) => cos(theta - d), flutter = sin(time * 9 + k) * 0.012 * min(1, speed / 14), rest = lerp(0.16, 0.05, this.spread), stand = ground * 0.95;
      const z0 = lerp(rest + amp * (lift * 0.98 + 0.2), 0.12, this.rush) + stand + flutter, back = lerp(0.04 + raised * amp * 0.35, 0.95, this.rush) + stand * 0.55 + this.startle * 0.2;
      this.joint(J, amp * sin(theta) * 0.22 * air - 0.05, k * back, k * z0);
      this.joint(J + 1, 0, k * lerp(-raised * amp * 0.5, -0.5, this.rush) - k * stand * 0.35, k * (amp * late(0.95) * 0.42 - raised * amp * 0.5 - 0.04 - stand * 0.25));
      this.joint(J + 2, 0, k * lerp(raised * amp * 0.95, 0.85, this.rush) + k * stand * 0.55, k * (amp * late(1.7) * 0.55 - 0.05 + flutter * 2 + this.spread * 0.1));
    }

    const g = this.group, one = v2.setScalar(1);
    this.bones.forEach((b, i) => b.matrixWorld.compose(at[i], turn[i], one));
    this.tilt.setFromEuler(e1.set(this.nose, 0, this.bank));
    g.quaternion.setFromAxisAngle(UP, this.yaw).multiply(this.tilt);

    const F = this.look.uFlow.value, local = v1.copy(vel).applyQuaternion(q1.copy(g.quaternion).invert());
    F.set(damp(F.x, clamp(-local.x * 0.03, -0.5, 0.5), 5, dt), damp(F.y, clamp(-local.y * 0.03, -0.4, 0.4) + 0.05 - ground * 0.25, 5, dt), damp(F.z, -min(speed, 26) * 0.024 - 0.06, 5, dt), 0.035 + min(speed, 24) * 0.0028);
    this.look.uTint.value.lerp(TINT[season], 1 - Math.exp(-dt * 6));
    this.gem.position.copy(this.on(HEAD, v2.set(0, 2.33, 1.46), v1));
    this.gem.material.color.copy(this.look.uTint.value).multiplyScalar(0.5);
    for (const t of this.tips) {
      this.on(t.rest.x > 0 ? WING + 2 : WING + 5, t.rest, v1).applyQuaternion(g.quaternion).add(this.pos);
      t.trail.color.copy(this.look.uTint.value).lerp(WHITE, 0.5).multiplyScalar(clamp((speed - 14) / 16, 0, 1) * 0.35 + this.rush * 0.9);
      t.trail.push(v1, dt);
    }
    return !ground && was > this.beat;
  }
}
const WHITE = new THREE.Color(1, 1, 1);
