import * as THREE from 'three';
import { halo, Ribbon } from './actors';
import { Field, rng, smooth, WINTER } from './field';
import { CEL, CEL_HEAD, contour, patch } from './glsl';
import { disc, LENS, Sculpt, sweep, type V3 } from './sculpt';

type V = THREE.Vector3;
const { clamp, damp, lerp } = THREE.MathUtils, { sin, cos, max, min, abs, PI, round } = Math;
const vec = (p: V3) => new THREE.Vector3(...p);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const spin = (x: number, y: number, z: number) => q1.setFromEuler(e1.set(x, y, z));

const HIDE = 0, FLAME = 1, BONE = 2, HORN = 3, EYE = 4, VINE = 5, LEAF = 6, BLOOM = 7, ICE = 8;
const HIP = 0, WAIST = 1, CHEST = 2, NECK = 3, HEAD = 4, JAW = 5, FORE = 6, HIND = 12, TAIL = 18;
const JOINTS: [parent: number, ...V3][] = [
  [-1, 0, 1.5, -0.8], [HIP, 0, 1.56, -0.2], [WAIST, 0, 1.55, 0.4], [CHEST, 0, 1.86, 0.92], [NECK, 0, 2.2, 1.3], [HEAD, 0, 2.08, 1.36],
  [CHEST, 0.3, 1.42, 0.62], [6, 0.36, 0.98, 0.4], [7, 0.36, 0.36, 0.6], [CHEST, -0.3, 1.42, 0.62], [9, -0.36, 0.98, 0.4], [10, -0.36, 0.36, 0.6],
  [HIP, 0.27, 1.45, -0.82], [12, 0.36, 0.95, -0.5], [13, 0.36, 0.48, -1.02], [HIP, -0.27, 1.45, -0.82], [15, -0.36, 0.95, -0.5], [16, -0.36, 0.48, -1.02],
  [HIP, 0, 1.7, -1.15], [18, 0, 1.84, -1.58], [19, 0, 1.9, -2.02], [20, 0, 1.86, -2.46],
];
const PAWS: V3[] = [[0.36, 0.05, 0.72], [-0.36, 0.05, 0.72], [0.36, 0.05, -0.9], [-0.36, 0.05, -0.9]];

export const along = (keys: number[][], t: number) => {
  const f = clamp(t, 0, 1) * (keys.length - 1), i = min(keys.length - 2, f | 0), u = f - i, k = (n: number) => keys[clamp(n, 0, keys.length - 1)];
  return k(i).map((b, c) => { const a = k(i - 1)[c], d = k(i + 1)[c], e = k(i + 2)[c]; return b + 0.5 * u * (d - a + u * (2 * a - 5 * b + 4 * d - e + u * (3 * (b - d) + e - a))); });
};
export const shared = (chain: number[], b: number): [number, number][] => { const i = clamp(Math.floor(b), 0, chain.length - 2), f = smooth(0, 1, b - i); return [[chain[i], 1 - f], [chain[i + 1], f]]; };

const MASK = [[-0.16, 0.13, 0.1, -0.05], [-0.08, 0.222, 0.19, -0.1], [0.04, 0.262, 0.232, -0.13], [0.17, 0.262, 0.214, -0.142], [0.3, 0.222, 0.152, -0.142], [0.44, 0.162, 0.1, -0.128], [0.58, 0.124, 0.068, -0.112], [0.72, 0.106, 0.052, -0.1], [0.82, 0.086, 0.03, -0.092], [0.875, 0.05, -0.004, -0.076], [0.895, 0.003, -0.035, -0.045]];
function face(turn: number, t: number, lift = 0): V3 {
  const [z, w, top, low] = along(MASK, t), a = abs(turn), c = cos(a), mid = lerp(low, top, 0.4), x = w * max(0, sin(a)) ** 0.85;
  let y = c > 0 ? mid + (top - mid) * c ** 0.9 : mid - (mid - low) * (-c) ** 0.6;
  if (c > 0) y += 0.016 * Math.exp(-((x / 0.03) ** 2)) * smooth(0.18, 0.3, t) * smooth(0.92, 0.7, t);
  const socket = Math.exp(-(((a - 0.98) / 0.34) ** 2) - ((z - 0.205) / 0.075) ** 2), brow = Math.exp(-(((a - 0.82) / 0.5) ** 2) - ((z - 0.085 - 0.06 * (0.8 - a)) / 0.04) ** 2), k = 1 - 0.15 * socket + 0.1 * brow + lift;
  return [x * k * (turn < 0 ? -1 : 1), mid + (y - mid) * k, z];
}
const EYE_IN = face(0.6, 0.345), EYE_OUT = face(1.2, 0.262);

export function mask(s: Sculpt, put: (p: V3) => V3, head: number, jaw: number, horn = 1, lean = 0) {
  const n = 32, m = 26, r = rng(5), only = (j: number) => (): [number, number][] => [[j, 1]], bone = { color: 0xf6e7cb, kind: BONE };
  const page = (rows: V3[][]) => (_p: V3, turn: number, t: number): [number, number] => { const row = rows[round(t * (rows.length - 1))], q = row[round(turn * row.length) % row.length]; return [q[0], q[2]]; };
  const shell = Array.from({ length: m + 1 }, (_, j) => Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * PI * 2; return face(a > PI ? a - PI * 2 : a, j / m); }));
  s.skin(shell.map((row) => row.map(put)), { ...bone, skin: only(head), uv: page(shell) });
  const chin = Array.from({ length: 15 }, (_, j) => { const [z, w, top, low] = along([[0.02, 0.12, -0.1, -0.17], [0.16, 0.16, -0.12, -0.235], [0.36, 0.13, -0.135, -0.215], [0.58, 0.095, -0.125, -0.185], [0.74, 0.07, -0.118, -0.172], [0.81, 0.004, -0.13, -0.15]], j / 14); return Array.from({ length: 14 }, (_, i): V3 => { const a = (i / 14) * PI * 2; return [sin(a) * w, lerp(low, top, cos(a) * 0.5 + 0.5), z]; }); });
  s.skin(chin.map((row) => row.map(put)), { ...bone, skin: only(jaw), uv: page(chin) });
  const tooth = (x: number, y: number, z: number, long: number, thick: number, joint: number) => {
    const rows = Array.from({ length: 5 }, (_, j) => disc(6).map(([a, b]): V3 => { const t = j / 4, k = thick * (1 - t) ** 0.8 + 0.0008; return [x + a * k, y - long * t, z + b * k + long * 0.18 * t * t]; }));
    s.skin(rows.map((row) => row.map(put)), { ...bone, skin: only(joint), uv: () => [0.3, 0.7] });
  };
  for (const k of [1, -1]) {
    tooth(k * 0.072, -0.075, 0.735, 0.105, 0.02, head);
    tooth(k * 0.055, -0.13, 0.7, -0.075, 0.016, jaw);
    for (let i = 0; i < 5; i++) tooth(k * (0.093 + i * 0.012), -0.09 - i * 0.004, 0.65 - i * 0.07, 0.038 + r() * 0.014, 0.014, head);
    const slit = Array.from({ length: 9 }, (_, i) => vec(put(face(k * lerp(0.6, 1.2, i / 8), lerp(0.345, 0.262, i / 8), 0.03))));
    const up = vec(put([k * 0.6, 1.8, 0.35])).sub(vec(put([0, 0, 0])));
    s.skin(sweep(slit, (t) => [0.033 * sin(PI * (0.04 + t * 0.93)) ** 0.75, 0.012], disc(8), () => up.clone()), { color: 0xffffff, kind: EYE, skin: only(head) });
    const root = face(k * 0.42, 0.13), way = new THREE.Vector3(k * 0.42, 0.95, -0.5).normalize(), pts = Array.from({ length: 53 }, (_, i) => {
      const t = i / 52, a = k * t * PI * 5.4, coil = 0.062 * min(1, t * 5) * (1 - t * 0.55) * horn;
      v1.set(way.x * t * 1.28 * horn + cos(a) * coil * k, way.y * t * 1.28 * horn, way.z * t * 1.28 * horn - 0.1 * t * t * horn + sin(a) * coil).applyAxisAngle(v2.set(1, 0, 0), -lean);
      return vec(put([root[0] + v1.x, root[1] - 0.03 + v1.y, root[2] + v1.z]));
    });
    s.skin(sweep(pts, (t) => { const w = (0.064 * (1 - t) ** 0.62 + 0.003) * (1 + 0.13 * sin(t * 150) * smooth(0.82, 0.6, t)) * (0.4 + horn * 0.6); return [w, w]; }, disc(9), () => new THREE.Vector3(0, 0, 1)), { color: 0xe9d3a8, kind: HORN, skin: only(head) });
  }
  return s;
}

const TRUNK = [[0, 1.53, -1.3, 0.02, 0.03, 0], [0, 1.54, -1.2, 0.2, 0.24, 0], [0, 1.55, -0.98, 0.3, 0.35, 0], [0, 1.57, -0.7, 0.31, 0.36, 0.1], [0, 1.6, -0.38, 0.23, 0.28, 0.6], [0, 1.6, -0.08, 0.24, 0.31, 1.1], [0, 1.56, 0.22, 0.33, 0.43, 1.7], [0, 1.56, 0.5, 0.39, 0.52, 2], [0, 1.66, 0.76, 0.35, 0.49, 2.15], [0, 1.84, 0.98, 0.27, 0.38, 2.6], [0, 2.02, 1.16, 0.21, 0.3, 3.05], [0, 2.16, 1.31, 0.18, 0.24, 3.6], [0, 2.22, 1.42, 0.12, 0.16, 4], [0, 2.23, 1.47, 0.01, 0.01, 4]];
const SPINE = [HIP, WAIST, CHEST, NECK, HEAD];
const LIMBS = [
  { keys: [[0.2, 1.66, 0.6, 0.08, 0.14, 0.4], [0.26, 1.55, 0.6, 0.15, 0.24, 0.8], [0.32, 1.3, 0.55, 0.135, 0.2, 1], [0.36, 0.98, 0.41, 0.085, 0.115, 1.5], [0.36, 0.7, 0.49, 0.062, 0.082, 2], [0.36, 0.37, 0.6, 0.052, 0.06, 2.5], [0.36, 0.2, 0.64, 0.056, 0.06, 3], [0.36, 0.1, 0.7, 0.088, 0.066, 3], [0.36, 0.055, 0.83, 0.09, 0.048, 3], [0.36, 0.045, 0.9, 0.01, 0.01, 3]], from: CHEST, at: FORE },
  { keys: [[0.12, 1.66, -0.86, 0.08, 0.2, 0.3], [0.21, 1.55, -0.86, 0.17, 0.33, 0.75], [0.3, 1.25, -0.71, 0.155, 0.27, 1], [0.36, 0.95, -0.53, 0.095, 0.14, 1.5], [0.36, 0.72, -0.76, 0.062, 0.095, 2], [0.36, 0.48, -1.01, 0.05, 0.066, 2.5], [0.36, 0.25, -0.96, 0.05, 0.054, 3], [0.36, 0.1, -0.88, 0.086, 0.064, 3], [0.36, 0.055, -0.76, 0.088, 0.046, 3], [0.36, 0.045, -0.69, 0.01, 0.01, 3]], from: HIP, at: HIND },
];
const TILT = new THREE.Euler(0.36, 0, 0), HEAD_AT = vec(JOINTS[HEAD].slice(1) as V3);
const worn = (p: V3): V3 => { v3.set(p[0], p[1], p[2] - 0.02).multiplyScalar(1.12).applyEuler(TILT).add(HEAD_AT); return [v3.x, v3.y, v3.z]; };

function body() {
  const s = new Sculpt(), r = rng(31);
  const loft = (keys: number[][], chain: number[], n: number, sides: number, out: V3) => {
    const rows = Array.from({ length: n + 1 }, (_, i) => along(keys, i / n));
    s.skin(sweep(rows.map(([x, y, z]) => new THREE.Vector3(x, y, z)), (t) => { const k = rows[round(t * n)]; return [max(0.003, k[3]), max(0.003, k[4])]; }, disc(sides), () => vec(out)), { color: 0x241a4c, kind: HIDE, skin: (_p, t) => shared(chain, rows[round(t * n)][5]) });
  };
  loft(TRUNK, SPINE, 34, 18, [0, 1, 0]);
  for (const { keys, from, at } of LIMBS) for (const i of [0, 1]) loft(keys.map(([x, ...rest]) => [i ? -x : x, ...rest]), [from, at + i * 3, at + i * 3 + 1, at + i * 3 + 2], 20, 10, [0, 0.6, 1]);
  const tail = JOINTS.slice(TAIL).map(([, x, y, z], i) => [x, y, z, 0.1 - i * 0.02, 0.1 - i * 0.02, i + 0.5]);
  loft([[0, 1.62, -1.02, 0.08, 0.09, 0], ...tail, [0, 1.76, -2.9, 0.01, 0.01, 4]], [HIP, TAIL, TAIL + 1, TAIL + 2, TAIL + 3], 14, 8, [0, 1, 0]);

  const lock = (p: V, dir: V, out: V, long: number, wide: number, curl: number, joints: [number, number][]) => {
    const d = dir.normalize(), at = p.clone().addScaledVector(out, -0.05), pts = [at.clone()];
    for (let i = 1; i < 8; i++) { at.addScaledVector(d, long / 7); pts.push(at.clone()); d.y += curl * (i / 7); d.normalize(); }
    s.skin(sweep(pts, (t) => { const k = t < 0.22 ? 0.55 + 2.05 * t : max(0.015, 1 - ((t - 0.22) / 0.78) ** 1.45); return [wide * k, wide * 0.4 * k]; }, LENS, () => out.clone()), { color: (r() * 0xffffff) | 0, kind: FLAME, skin: () => joints, sway: (t) => t * t * long });
  };
  const hide = (t: number, a: number) => {
    const k = along(TRUNK, t), b = along(TRUNK, min(1, t + 0.02)), f = new THREE.Vector3(0, b[1] - k[1], b[2] - k[2]).normalize(), up = new THREE.Vector3(0, f.z, -f.y), out = new THREE.Vector3(sin(a), 0, 0).addScaledVector(up, cos(a)).normalize();
    return { p: new THREE.Vector3(sin(a) * k[3], k[1], k[2]).addScaledVector(up, cos(a) * k[4]), out, back: f.negate(), joints: shared(SPINE, k[5]) };
  };
  for (let row = 0; row < 6; row++) for (let i = 0; i < 10; i++) {
    const h = hide(0.9 - row * 0.058, (((i + (row % 2) * 0.5 + r() * 0.5) / 10) * 2 - 1) * 2.5), under = max(0, -h.out.y);
    lock(h.p, h.back.multiplyScalar(1).addScaledVector(h.out, 0.75 - under * 0.2).add(v1.set(0, -under * 0.3, 0)), h.out, 0.55 + r() * 0.35 + row * 0.05 - under * 0.2, 0.082 + r() * 0.03, 0.16 + r() * 0.24, h.joints);
  }
  for (let i = 0; i < 15; i++) { const h = hide(0.56 - i * 0.034, (r() - 0.5) * 0.9); lock(h.p, h.back.addScaledVector(h.out, 1), h.out, 0.34 + r() * 0.24 - i * 0.004, 0.07, 0.2 + r() * 0.2, h.joints); }
  for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) {
    const [, x, y, z] = JOINTS[TAIL + j], a = ((i + r() * 0.6) / 7) * PI * 2, out = new THREE.Vector3(sin(a), cos(a), 0);
    lock(new THREE.Vector3(x, y, z - r() * 0.25).addScaledVector(out, 0.05), new THREE.Vector3(0, 0.05, -1).addScaledVector(out, 0.42 - j * 0.05), out, 0.62 + r() * 0.4, 0.085 + r() * 0.02, 0.1 + r() * 0.2, [[TAIL + j, 1]]);
  }
  for (const k of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      lock(new THREE.Vector3(k * (0.33 + i * 0.03), 1.02 - i * 0.07, 0.33), new THREE.Vector3(k * 0.25, 0.1, -1), new THREE.Vector3(k * 0.4, 0, -1).normalize(), 0.34 - i * 0.05, 0.055, 0.25, [[k > 0 ? 7 : 10, 1]]);
      lock(new THREE.Vector3(k * (0.33 + i * 0.03), 0.55 + i * 0.07, -1.03), new THREE.Vector3(k * 0.2, 0.25, -1), new THREE.Vector3(k * 0.3, 0, -1).normalize(), 0.36 - i * 0.05, 0.055, 0.25, [[k > 0 ? 14 : 17, 1]]);
    }
    lock(vec(worn([k * 0.2, 0.12, -0.1])), new THREE.Vector3(k * 1, 0.62, -0.75), new THREE.Vector3(k * 0.3, 1, 0.3).normalize(), 0.5, 0.075, 0.1, [[HEAD, 1]]);
    for (let i = 0; i < 6; i++) { const a = k * (0.35 + i * 0.45), at = vec(worn([sin(a) * 0.2, 0.03 + cos(a) * 0.15, -0.1])), out = new THREE.Vector3(sin(a), cos(a), 0.1).normalize(); lock(at, new THREE.Vector3(sin(a) * 0.9, cos(a) * 0.75, -0.8), out, 0.42 + r() * 0.2, 0.07, 0.14, [[HEAD, 1]]); }
  }
  PAWS.forEach(([x, y, z], i) => { for (const k of [-1, 0, 1]) s.add(new THREE.ConeGeometry(0.021, 0.12, 5).rotateX(1.95).translate(x + k * 0.05, y - 0.005, z + (i < 2 ? 0.2 : 0.22) - abs(k) * 0.02), 0xe9d3a8, HORN, (i < 2 ? FORE : HIND) + (i % 2) * 3 + 2); });
  mask(s, worn, HEAD, JAW);
  s.skin(Array.from({ length: 7 }, (_, j) => { const e = (j / 6) * PI; return disc(8).map(([a, b]): V3 => worn([a * sin(e) * 0.09, -0.115 + b * sin(e) * 0.03, 0.3 - cos(e) * 0.26])); }), { color: 0xffffff, kind: EYE, skin: () => [[HEAD, 1]], uv: () => [0, 2] });
  return s.done();
}

function vines() {
  const s = new Sculpt(), r = rng(8), hold = (): [number, number][] => [[WAIST, 1]];
  for (let i = 0; i < 8; i++) {
    const a = i * 0.79, at = (R: number, turn: number, y: number): V => new THREE.Vector3(cos(a + turn) * R, y, sin(a + turn) * R * 1.5);
    const path = new THREE.CatmullRomCurve3([at(1.7, 0, -0.3), at(1.25, 0.35, 0.6), at(0.72, 1.0, 1.5), at(0.42, 1.8, 2.12), at(0.5, 2.8, 1.75)]).getPoints(26);
    s.skin(sweep(path, (t) => { const w = 0.07 * (1 - t) ** 0.6 + 0.008; return [w, w]; }, disc(6), () => new THREE.Vector3(0.2, 1, 0.1)), { color: 0x4f8a35, kind: VINE, skin: hold });
    for (let j = 3; j < 26; j += 2) {
      const p = path[j], out = p.clone().setY(0).normalize().multiplyScalar(0.8).add(v1.set(r() - 0.5, 0.5 + r() * 0.5, r() - 0.5)), flower = j % 6 === 1, blades = flower ? 5 : 1, t = j / 26;
      const side = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).cross(out).normalize();
      for (let b = 0; b < blades; b++) {
        const way = side.clone().applyAxisAngle(v2.copy(out).normalize(), (b / 5) * PI * 2), long = flower ? 0.13 : 0.2 + r() * 0.08;
        const pts = Array.from({ length: 5 }, (_, i) => p.clone().addScaledVector(out, 0.05 + (flower ? 0.05 : 0.02) * i).addScaledVector(way, (i / 4) * long));
        s.skin(sweep(pts, (u) => [max(0.002, (flower ? 0.055 : 0.05) * sin(PI * min(1, u * 0.9 + 0.08)) ** 0.8), 0.006], LENS, () => out.clone()), { color: flower ? 0xff8fc0 : 0x7cc94a, kind: flower ? BLOOM : LEAF, skin: hold, uv: (_p, turn) => [turn, t] });
      }
    }
  }
  return s.done();
}

function crystals() {
  const s = new Sculpt(), r = rng(77), spot: [number, V3][] = [[CHEST, [0.3, 1.9, 0.5]], [CHEST, [-0.32, 1.85, 0.6]], [CHEST, [0.05, 2.05, 0.35]], [WAIST, [-0.15, 1.85, -0.1]], [HIP, [0.22, 1.85, -0.8]], [HIP, [-0.2, 1.85, -0.95]], [NECK, [0.18, 2.1, 1.0]], [NECK, [-0.16, 2.2, 1.05]], [7, [0.42, 0.8, 0.42]], [10, [-0.42, 0.75, 0.45]], [13, [0.42, 0.85, -0.6]], [16, [-0.42, 0.8, -0.65]], [TAIL + 1, [0, 1.9, -1.7]], [TAIL + 3, [0, 1.9, -2.5]], [CHEST, [0.38, 1.4, 0.7]], [CHEST, [-0.4, 1.45, 0.4]]];
  for (const [joint, at] of spot) for (let i = 0; i < 3; i++) {
    const p = vec(at), out = p.clone().sub(v1.set(0, 1.45, p.z)).normalize().add(v2.set(r() - 0.5, r() * 0.6, r() - 0.5).multiplyScalar(1.1)).normalize(), long = (0.3 + r() * 0.55) * (i ? 0.62 : 1), wide = long * 0.17, tip = [0, 0.74, 1];
    p.addScaledVector(out, -0.1);
    const g = new THREE.BufferGeometry(), ring = tip.map((t, k) => sweep([p, p.clone().addScaledVector(out, long)], () => [k === 2 ? 0.002 : wide, k === 2 ? 0.002 : wide], disc(6), () => new THREE.Vector3(0.3, 0.2, 1))[0].map((q) => vec(q).addScaledVector(out, t * long)));
    const pos: number[] = [], nor: number[] = [];
    for (let k = 0; k < 2; k++) for (let a = 0; a < 6; a++) for (const [u, w] of [[k, a], [k, a + 1], [k + 1, a], [k, a + 1], [k + 1, a + 1], [k + 1, a]]) pos.push(...ring[u][w % 6].toArray());
    for (let f = 0; f < pos.length; f += 9) { const n = v3.crossVectors(v1.fromArray(pos, f + 3).sub(v2.fromArray(pos, f)), new THREE.Vector3().fromArray(pos, f + 6).sub(v2)).normalize(); if (n.dot(v1.fromArray(pos, f).sub(p).addScaledVector(out, -v1.dot(out))) < 0) { n.negate(); for (let k = 0; k < 3; k++) [pos[f + 3 + k], pos[f + 6 + k]] = [pos[f + 6 + k], pos[f + 3 + k]]; } for (let k = 0; k < 3; k++) nor.push(n.x, n.y, n.z); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    s.add(g, 0xffffff, ICE, joint, [p.x, p.y, p.z]);
  }
  return s.done();
}

const VERT = `
attribute vec2 aKind; varying vec2 vK, vPage; varying vec3 vRest; varying float vSeed;
uniform vec4 uLook, uFlow; uniform float uForm;
void stir(inout vec3 p) {
  float t = aKind.y, s = color.r * 40.;
  p += (uFlow.xyz + vec3(sin(uTime * 5.1 - t * 6. + s), sin(uTime * 6.3 - t * 7. + s * 1.7) * .8, sin(uTime * 4.2 - t * 5. + s * 2.3)) * uFlow.w) * t;
}
`;
export const MASK_PAINT = `
float petal(vec2 p, float r, float d) { p = abs(p); float b = sqrt(r * r - d * d); return (p.y - b) * d > p.x * b ? length(p - vec2(0., b)) : length(p - vec2(-d, 0.)) - r; }
float between(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, w = b - a; return length(q - w * clamp(dot(q, w) / dot(w, w), 0., 1.)); }
vec3 bonePaint(vec2 u, vec3 base) {
  vec2 p = vec2(abs(u.x), u.y); float e = fwidth(u.x) + fwidth(u.y);
  #define INKED(d) smoothstep(e, -e * .5, d)
  float grain = vfbm(u * vec2(34., 12.)); base *= .9 + .2 * grain;
  float red = max(INKED(petal(p - vec2(0., .055), .16, .13)) - INKED(petal(p - vec2(0., .055), .125, .113)), INKED(petal(p - vec2(0., .055), .075, .064)));
  red = max(red, INKED(petal(mat2(.8, -.6, .6, .8) * (p - vec2(.085, .0)), .1, .088)));
  for (int i = 0; i < 3; i++) { float f = float(i); red = max(red, INKED(between(p, vec2(.13 - f * .012, .33 + f * .055), vec2(.24 - f * .035, .27 + f * .07)) - .0085 + abs(p.x - .19) * .03)); }
  for (int i = 0; i < 4; i++) { float f = float(i); red = max(red, INKED(between(p, vec2(0., .42 + f * .075), vec2(.05 - f * .009, .4 + f * .075)) - .0075)); }
  base = mix(base, vec3(.62, .07, .05) * (.8 + .4 * grain), red * smoothstep(.12, .3, grain + .1));
  float eye = between(p, vec2(${EYE_IN[0].toFixed(3)}, ${EYE_IN[2].toFixed(3)}), vec2(${EYE_OUT[0].toFixed(3)}, ${EYE_OUT[2].toFixed(3)})), nose = length((p - vec2(.034, .815)) * vec2(1., .55)) - .014;
  float dark = max(max(INKED(eye - .045), INKED(nose)), INKED(between(p, vec2(${EYE_IN[0].toFixed(3)}, ${EYE_IN[2].toFixed(3)}), vec2(.045, .45)) - .011));
  base = mix(base, vec3(.035, .015, .05), dark);
  return base * mix(1., .45, smoothstep(.055, .02, cracks(u * 9. + 3.)) * step(.35, vnoise(u * 14.)));
}
`;
const PAINT = CEL_HEAD + MASK_PAINT + 'uniform vec4 uLook; uniform float uForm; varying float vSeed; vec3 hot;';
const COLOUR = `@
  int kind = int(vK.x + .5); vec3 base = diffuseColor.rgb; vec2 u = vPage;
  hot = mix(mix(vec3(.46, .17, 1.), vec3(.06, .55, .72), uLook.y), vec3(1., .1, .2), uLook.z); hot = mix(hot, vec3(1., .4, .66), uLook.w);
  burn = vec3(.42, .36, .72); rimmed = .5;
  if (uForm < 1.) {
    float grain = vfbm(vRest.xy * 7. + vRest.z * 4.3), left = uForm * 1.3 - grain * .9 - .05; if (left < 0.) discard;
    own += hot * 3. * smoothstep(.07, .02, left);
  }
  float beat = .55 + .45 * sin(uTime * (3. + uLook.z * 11.) - vRest.z * 3.);
  if (kind == 0) {
    float fur = vnoise(vec2(u.x * 110., u.y * 26.) + vRest.z), grow = vnoise(vRest.zy * vec2(9., 5.));
    base *= .8 + .75 * smoothstep(.5, .6, fur * .6 + grow * .45);
    float vein = smoothstep(.11, .03, cracks(vRest.zy * 3.1 + vRest.x * 2.)) * smoothstep(.42, .6, vnoise(vRest.zy * 4. + 7.));
    own += mix(hot, vec3(1.), .25) * vein * beat * (.9 + uLook.z * 2.6);
  } else if (kind == 1) {
    float lick = u.y + (vnoise(vec2(u.x * 5. + vSeed * 90., u.y * 7. - uTime * 2.2)) - .5) * .55;
    if (lick > .99) discard;
    float mid = smoothstep(.42, .45, lick), tip = smoothstep(.72, .75, lick);
    base = vec3(0.); rimmed = 0.; own += mix(mix(vec3(.028, .018, .085) + hot * .025, hot * .2 + vec3(.012, .01, .05), mid), hot * (.72 + uLook.z * .8) + .06, tip) * (.55 + .45 * uAmb.b + uNight * .25);
  } else if (kind == 2) { burn = vec3(.6, .47, .74); base = bonePaint(u, base); rimmed = 1.; }
  else if (kind == 3) {
    burn = vec3(.55, .42, .66); rimmed = 1.;
    base = mix(base * (.72 + .4 * smoothstep(-.2, .5, sin(u.y * 150.))), vec3(.1, .05, .17), smoothstep(.5, .62, u.y));
    own += hot * smoothstep(.84, .9, u.y) * (.8 + uLook.z * 2.);
  } else if (kind == 4) {
    vec3 fire = mix(vec3(1., .33, .12), vec3(1., .12, .1), uLook.z);
    float core = u.y > 1.5 ? uLook.z * .5 : smoothstep(.0, .12, u.y) * smoothstep(1., .9, u.y);
    base = vec3(0.); own += (fire * (1.6 + uLook.z * 4.) + vec3(1., .8, .5) * smoothstep(.3, .45, u.y) * smoothstep(.72, .58, u.y) * (.9 + uLook.z)) * core * (1. - uLook.x * .85);
  } else if (kind < 8) { if (u.y > uLook.w * 1.15) discard; burn = kind == 7 ? vec3(.9, .5, .8) : vec3(.3, .55, .6); own += base * .12; rimmed = 1.; }
  else { base = vec3(.62, .85, 1.); burn = vec3(.45, .66, .98); rimmed = 1.; own += vec3(.03, .09, .14); }
  diffuseColor.rgb = base;`;
const SHADE = CEL + `
  if (kind == 0) reflectedLight.directDiffuse += hot * smoothstep(.56, .66, edge) * (.34 + .3 * beat * uLook.z);
  if (kind == 1) totalEmissiveRadiance += hot * smoothstep(.5, .58, edge) * .16;
  if (uLook.x > .003) {
    vec3 cut = normalize(floor(wn * 2.4 + .5) + .001), sky = airAt(reflect(-eye, cut)); float f = dot(cut, uSun);
    vec3 ice = mix(vec3(.26, .46, .86), vec3(.7, .9, 1.), smoothstep(.0, .08, f * sun)) * (uKey * .42 + uAmb * .85) + sky * .22 + smoothstep(.62, .7, edge) * vec3(.55, .8, 1.) * .6;
    ice = mix(ice, base * (uKey * .4 + uAmb * .8), kind == 2 || kind == 3 ? .4 : 0.) + smoothstep(.9, .96, dot(reflect(-eye, cut), uSun)) * uKey * 1.2;
    reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, ice, uLook.x * .94); totalEmissiveRadiance *= 1. - uLook.x * .9;
  }`;

export class Beast {
  group = new THREE.Group();
  pos = this.group.position;
  state: 'gone' | 'rise' | 'hunt' | 'aim' | 'leap' | 'rest' | 'frozen' | 'bound' = 'gone';
  wet = 0;
  chill = 0;
  private t = 0;
  private yaw = 0;
  private flinch = 0;
  private dir = new THREE.Vector3(0, 0, 1);

  private look = { uLook: { value: new THREE.Vector4() }, uFlow: { value: new THREE.Vector4(0, 0.05, 0, 0.05) }, uForm: { value: 1 } };
  private at = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private turn = JOINTS.map(() => new THREE.Quaternion());
  private home = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private off = JOINTS.map(([p, x, y, z]) => (p < 0 ? new THREE.Vector3(x, y, z) : new THREE.Vector3(x - JOINTS[p][1], y - JOINTS[p][2], z - JOINTS[p][3])));
  private bones = JOINTS.map(() => new THREE.Bone());
  private w = { go: 0, run: 0, low: 0, fly: 0, tired: 0, caught: 0, yaw: 0, pitch: 0, jaw: 0, swing: 0 };
  private foot = [0, 0, 0, 0];
  private stride = 0;
  private sink = 0;
  private sinkSpeed = 0;
  private lines: THREE.Object3D[] = [];
  private vines: THREE.Object3D[];
  private ice: THREE.Object3D[];
  private eyes = [1, -1].map((k) => ({ rest: vec(worn(face(k * 0.9, 0.305, 0.05))), glow: halo(0.42), trail: new Ribbon(18, 0.05) }));

  constructor(scene: THREE.Scene, private field: Field) {
    const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'beast', {
      uniforms: this.look, vHead: VERT, fHead: PAINT,
      v: { begin_vertex: '@\nvK = aKind; vPage = uv; vRest = position; vSeed = color.r; if (aKind.x > 7.5) transformed = mix(color.rgb, position, uLook.x);', skinning_vertex: '@\nstir(transformed);' },
      f: { color_fragment: COLOUR, lights_fragment_begin: SHADE },
    });
    const ink = contour(this.look, VERT, 'stir(transformed);', 'aKind.x < .5 ? mix(mix(vec3(.62, .3, 1.1), vec3(1.2, .2, .3), uLook.z), vec3(.5, .8, 1.1), uLook.x) : aKind.x < 1.5 ? mix(mix(vec3(.34, .15, .78), vec3(.8, .1, .2), uLook.z), vec3(.5, .8, 1.1), uLook.x) : aKind.x < 3.5 ? vec3(.36, .2, .3) : aKind.x > 7.5 ? vec3(.3, .6, 1.) : color * .7', 2);
    const skeleton = new THREE.Skeleton(this.bones, this.home.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    const dress = (g: THREE.BufferGeometry) => [paint, ink].map((m) => {
      const mesh = new THREE.SkinnedMesh(g, m);
      mesh.bindMode = THREE.DetachedBindMode;
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = m === paint;
      this.group.add(mesh);
      return mesh;
    });
    this.lines.push(dress(body())[1]);
    this.vines = dress(vines());
    this.ice = dress(crystals());
    for (const e of this.eyes) { this.group.add(e.glow); scene.add(e.trail.mesh); }
    this.group.visible = false;
    scene.add(this.group);
  }

  get alive() { return this.state !== 'gone' && this.state !== 'rise'; }
  centre = (out: V) => out.copy(this.pos).setY(this.pos.y + 1.4);
  eye = (out: V) => out.copy(this.eyes[0].glow.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.pos);

  spawn(x: number, z: number) {
    this.pos.set(x, this.field.groundAt(x, z), z);
    this.state = 'rise';
    this.t = this.wet = this.chill = this.flinch = this.sink = this.sinkSpeed = 0;
    for (const k of Object.keys(this.w) as (keyof typeof this.w)[]) this.w[k] = 0;
    this.look.uLook.value.set(0, 0, 0, 0);
    for (const e of this.eyes) e.trail.clear();
    this.group.visible = true;
  }
  remove() { this.state = 'gone'; this.group.visible = false; for (const e of this.eyes) e.trail.clear(); }
  bind() { if (this.alive && this.state !== 'frozen') { this.state = 'bound'; this.t = 0; this.flinch = 1; } }
  scorch() { if (this.alive && this.state !== 'frozen') { this.state = 'rest'; this.t = this.wet = 0; this.flinch = 1; } }

  update(dt: number, time: number, player: V, lure: V): 'aim' | 'leap' | 'freeze' | 'thaw' | null {
    if (this.state === 'gone') return null;
    let event: 'aim' | 'leap' | 'freeze' | 'thaw' | null = null;
    const f = this.field, { x, z } = this.pos;
    this.t += dt;
    this.wet = f.isRaining(x, z) || f.sample(f.depth, x, z) > 0.35 ? 7 : this.wet - dt;
    const cold = f.sample(f.season, x, z, 4, WINTER) * f.sample(f.life, x, z) > 0.45;
    this.chill = cold ? 1.5 : this.chill - dt;
    if (cold && this.wet > 0 && this.state !== 'frozen' && this.state !== 'rise') {
      this.state = 'frozen';
      this.t = 0;
      this.flinch = 1;
      event = 'freeze';
    }
    v1.subVectors(player, this.pos).setY(0);
    const dist = v1.length(), hunting = dist < 27, toward = Math.atan2(v1.x, v1.z), above = player.y + 1.2;
    if (!hunting) v1.subVectors(lure, this.pos).setY(0);
    const slow = this.chill > 0 ? 0.35 : this.wet > 0 ? 0.7 : 1;
    let speed = 0;
    if (this.state === 'rise') { if (this.t > 1.4) this.state = 'hunt'; }
    else if (this.state === 'hunt') {
      speed = (hunting ? 5.3 : 3.4) * slow * (v1.lengthSq() > 4 ? 1 : 0);
      this.dir.copy(v1).normalize();
      if (hunting && dist < 7.5) { this.state = 'aim'; this.t = 0; event = 'aim'; }
    } else if (this.state === 'aim') {
      this.dir.lerp(v1.normalize(), 1 - Math.exp(-dt * 6)).normalize();
      if (this.t > 0.75 / slow) { this.state = 'leap'; this.t = 0; event = 'leap'; }
    } else if (this.state === 'leap') { speed = 17 * slow; if (this.t > 0.5) { this.state = 'rest'; this.t = 0; this.sinkSpeed = -3.4; } }
    else if (this.state === 'rest') { if (this.t > 1.1) this.state = 'hunt'; }
    else if (this.state === 'frozen' && this.t > 5) { this.state = 'hunt'; this.wet = 0; event = 'thaw'; }
    else if (this.state === 'bound' && this.t > 5) this.state = 'hunt';

    this.pos.addScaledVector(this.dir, speed * dt);
    const hop = this.state === 'leap' ? Math.sin(Math.min(1, this.t / 0.5) * Math.PI) * 1.3 : 0;
    this.pos.y = f.groundAt(this.pos.x, this.pos.z) + hop;
    if (this.state !== 'frozen' && this.state !== 'bound') f.drain(this.pos.x, this.pos.z, 5.5, dt * 0.9);

    const want = Math.atan2(this.dir.x, this.dir.z), veer = Math.atan2(sin(want - this.yaw), cos(want - this.yaw)) * (1 - Math.exp(-dt * 7));
    this.yaw += veer;
    const g = this.group, still = this.state === 'frozen', rise = this.state === 'rise' ? this.t / 1.4 : 1;
    this.flinch = damp(this.flinch, 0, 6, dt);
    const jolt = 1 + sin(this.flinch * 14) * this.flinch * 0.12, shiver = still && this.t > 3.8 ? sin(time * 60) * 0.03 : this.state === 'bound' ? sin(time * 17) * 0.025 : 0;
    g.rotation.set(0, this.yaw, shiver);
    g.scale.set(jolt, 1 / jolt, jolt);
    if (!still) this.pose(dt, time, speed, hunting ? Math.atan2(sin(toward - this.yaw), cos(toward - this.yaw)) : 0, hunting ? Math.atan2(this.pos.y + 2.1 - above, max(1.5, dist)) : 0, veer / max(dt, 1e-3), hop);

    const L = this.look.uLook.value, crouch = this.w.low, burning = max(crouch, this.w.fly);
    L.set(damp(L.x, still ? 1 : 0, still ? 11 : 14, dt), damp(L.y, this.wet > 0 ? 1 : 0, 6, dt), damp(L.z, burning, 12, dt), damp(L.w, this.state === 'bound' ? 1.05 : 0, this.state === 'bound' ? 5 : 12, dt));
    this.look.uForm.value = rise;
    this.lines[0].visible = rise >= 1;
    this.vines[0].visible = this.vines[1].visible = L.w > 0.03;
    this.vines[1].visible &&= L.w > 0.97;
    this.ice[0].visible = L.x > 0.03;
    this.ice[1].visible = L.x > 0.95;
    const fire = still ? 0.05 : (0.35 + burning * 0.9) * smooth(0.5, 1, rise);
    for (const e of this.eyes) {
      this.on(HEAD, e.rest, e.glow.position);
      e.glow.material.color.setRGB(1, 0.24, 0.1).multiplyScalar(fire);
      e.glow.scale.setScalar(0.34 + burning * 0.4);
      e.trail.push(v2.copy(e.glow.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.pos), dt);
      e.trail.color.setRGB(1, 0.22, 0.1).multiplyScalar(clamp(speed / 6, 0, 1.6) * (still ? 0 : 1) * (0.6 + burning * 1.4));
    }
    return event;
  }

  private joint(j: number, x: number, y: number, z: number) {
    const p = JOINTS[j][0], q = this.turn[p];
    this.at[j].copy(this.off[j]).applyQuaternion(q).add(this.at[p]);
    this.turn[j].copy(q).multiply(spin(x, y, z));
  }
  private on(j: number, rest: V, out: V) { return out.copy(rest).sub(this.home[j]).applyQuaternion(this.turn[j]).add(this.at[j]); }

  private pose(dt: number, time: number, speed: number, aside: number, down: number, veer: number, hop: number) {
    const { w, at, turn, home, off } = this, s = this.state, t = this.t;
    const ease = (k: keyof typeof w, to: number, rate: number) => (w[k] = damp(w[k], to, rate, dt));
    const leaping = s === 'leap', fly = ease('fly', leaping ? 1 : 0, leaping ? 26 : 12), go = ease('go', speed > 0.2 && !leaping ? 1 : 0, 9), run = ease('run', leaping ? 0 : smooth(2.4, 4.8, speed), 5);
    const low = ease('low', s === 'aim' ? 1 : 0, leaping ? 22 : 9), tired = ease('tired', s === 'rest' ? 1 : 0, 6), caught = ease('caught', s === 'bound' ? 1 : 0, 7), swing = ease('swing', clamp(veer, -4, 4), 5);
    this.sinkSpeed += (-this.sink * 150 - this.sinkSpeed * 15) * dt;
    this.sink = clamp(this.sink + this.sinkSpeed * dt, -0.42, 0.1);
    const long = lerp(1.7, 2.75, run), stance = lerp(0.6, 0.36, run), R = (long * stance) / 2;
    this.stride = (this.stride + (dt * speed) / long) % 1;
    const step = this.stride * PI * 2, gather = cos(step) * run * go, breath = sin(time * lerp(2, 7, tired)), p = clamp(t / 0.5, 0, 1), wiggle = low * sin(time * 21) * smooth(0.25, 0.6, t);

    const pitch = low * 0.3 + fly * lerp(-0.5, 0.42, p) + caught * 0.12 - this.sink * 0.5;
    at[HIP].set(wiggle * 0.035 + sin(step) * 0.03 * go * (1 - run), 1.5 + sin(step * 2 + 0.6) * lerp(0.02, 0.07, run) * go - low * 0.16 + this.sink * 0.7 - caught * 0.2 - tired * 0.05 + breath * 0.008, -0.8 - low * 0.3 + fly * 0.1);
    turn[HIP].copy(spin(pitch - gather * 0.24, wiggle * 0.08 + sin(step) * 0.05 * go, -swing * 0.03 + sin(step) * 0.04 * go * (1 - run)));
    this.joint(WAIST, gather * 0.24 - fly * 0.1 * (1 - p), swing * 0.05 - sin(step) * 0.05 * go, 0);
    this.joint(CHEST, gather * 0.2 - low * 0.02 + breath * 0.012, swing * 0.06, sin(step) * 0.05 * go * (1 - run));
    const shake = tired * smooth(0.35, 0.5, t) * smooth(1, 0.8, t) * sin(time * 34), idle = (1 - low) * (1 - fly);
    ease('yaw', clamp(aside, -1, 1) + caught * sin(time * 5.3) * 0.5, 7); ease('pitch', clamp(down, -0.5, 0.6), 7);
    const stare = new THREE.Quaternion().setFromEuler(e1.set(w.pitch + 0.1 * low - fly * 0.35 + tired * 0.3 + caught * sin(time * 7.1) * 0.3 + sin(step * 2) * 0.05 * go + breath * 0.02, w.yaw + sin(time * 0.7) * 0.07 * idle, shake * 0.4 + sin(time * 0.9) * 0.05 * idle + swing * 0.03));
    at[NECK].copy(off[NECK]).applyQuaternion(turn[CHEST]).add(at[CHEST]);
    turn[NECK].copy(turn[CHEST]).slerp(stare, 0.45).multiply(spin(low * 0.42 + run * 0.22 + tired * 0.3 + fly * 0.25, 0, 0));
    at[HEAD].copy(off[HEAD]).applyQuaternion(turn[NECK]).add(at[NECK]);
    turn[HEAD].copy(stare);
    this.joint(JAW, ease('jaw', low * 0.22 + (leaping ? 0.8 : 0) + tired * (0.26 + 0.1 * breath) + caught * (0.3 + 0.2 * sin(time * 9)) + run * 0.06, 16), 0, 0);

    const sy = sin(this.yaw), cy = cos(this.yaw);
    PAWS.forEach((rest, i) => {
      const front = i < 2, k = rest[0] > 0 ? 1 : -1, u0 = (this.stride + lerp([0, 0.5, 0.75, 0.25][i], [0.46, 0.58, 0, 0.12][i], smooth(0.35, 0.65, run))) % 1;
      let z: number, y = 0, tip: number;
      if (u0 < stance) { const u = u0 / stance; z = lerp(R, -R, u); tip = smooth(0.55, 1, u) * 0.75; }
      else { const u = (u0 - stance) / (1 - stance); z = lerp(-R, R, u * u * (3 - 2 * u)); y = sin(PI * u ** 0.8) * lerp(0.2, 0.42, run); tip = lerp(0.75 + sin(PI * u) * 0.9, -0.12, smooth(0.35, 1, u)); }
      const f = v1.set(rest[0] * lerp(1, 0.72, go * run), rest[1] + y * go, rest[2] + z * go).clone();
      f.x += k * low * 0.07; f.z += low * (front ? 0.24 : -0.08) + tired * (front ? 0.1 : 0) + caught * (front ? 0.12 * sin(time * 6 + i * 3) : 0);
      const x0 = f.x * cy + f.z * sy, z0 = f.z * cy - f.x * sy;
      this.foot[i] = damp(this.foot[i], leaping ? 0 : clamp(this.field.groundAt(this.pos.x + x0, this.pos.z + z0) - this.pos.y + hop, -0.4, 0.4), 16, dt);
      f.y += this.foot[i];
      tip = lerp(tip * go, front ? lerp(-0.7, 0.2, p) : lerp(1.5, 0.5, p), fly);
      f.lerp(front ? v2.set(k * 0.24, lerp(1.25, 0.2, p * p), lerp(1.75, 1.45, p)) : v2.set(k * 0.26, lerp(0.2, 0.72, p), lerp(-1.85, -0.35, p * p)), fly);

      const j = (front ? FORE : HIND) + (i % 2) * 3, root = at[j].copy(off[j]).applyQuaternion(turn[front ? CHEST : HIP]).add(at[front ? CHEST : HIP]);
      const heel = v2.set(rest[0], rest[1], rest[2]).sub(home[j + 2]).applyAxisAngle(THREE.Object3D.DEFAULT_UP, 0).applyQuaternion(spin(tip, 0, 0)).negate().add(f).clone();
      const a = off[j + 1].length(), b = off[j + 2].length(), d = v1.subVectors(heel, root), far = clamp(d.length(), 0.2, (a + b) * 0.995);
      d.normalize();
      const c = clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1), fold = v3.set(k * 0.12, 0, front ? -1 : 1).applyQuaternion(turn[HIP]);
      fold.addScaledVector(d, -fold.dot(d)).normalize();
      at[j + 1].copy(root).addScaledVector(d, a * c).addScaledVector(fold, a * Math.sqrt(1 - c * c));
      at[j + 2].copy(root).addScaledVector(d, far);
      for (const n of [j, j + 1]) turn[n].setFromUnitVectors(v3.copy(off[n + 1]).normalize(), v2.subVectors(at[n + 1], at[n]).normalize());
      turn[j + 2].copy(spin(tip, 0, 0));
    });

    for (let i = 0; i < 4; i++) this.joint(TAIL + i, -0.1 + low * (0.3 - i * 0.02) + fly * -0.12 + tired * -0.12 + sin(time * 1.6 - i * 0.8) * 0.07 - gather * 0.1, sin(time * lerp(1.9, 7, low) - i * 0.9) * lerp(0.17, 0.26, low) - swing * 0.11, 0);

    const one = v3.setScalar(1);
    this.bones.forEach((b, i) => b.matrixWorld.compose(at[i], turn[i], one));
    const F = this.look.uFlow.value, wet = clamp(this.wet, 0, 1);
    F.set(damp(F.x, -swing * 0.12, 6, dt), damp(F.y, 0.1 + low * 0.5 - fly * 0.15 - wet * 0.42 - min(0, this.sinkSpeed) * 0.05, 7, dt), damp(F.z, -min(speed, 9) * 0.075 - fly * 0.2, 7, dt), lerp(0.055, 0.02, wet) + min(speed, 8) * 0.006 + low * 0.03);
  }
}
