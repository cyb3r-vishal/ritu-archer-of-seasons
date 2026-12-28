import * as THREE from 'three';
import { halo, TINT } from './actors';
import { along } from './beast';
import { MONSOON, rng, SPRING, SUMMER, WINTER, type Season } from './field';
import { petalCard } from './giant';
import { CEL, CEL_HEAD, COMMON, contour, INKED, patch, U } from './glsl';
import { DECK, SKY_Y } from './heights';
import { blob, disc, LENS, Sculpt, sweep, type V3 } from './sculpt';

type V = THREE.Vector3;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils, { sin, cos, max, min, abs, PI, round } = Math;
const vec = (p: V3) => new THREE.Vector3(...p), UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const LONG = 92, S = 128, STEP = LONG / (S - 1), GAP = 0.72;
const HIDE = 0, FIRE = 1, BONE = 2, EYE = 3, MOUTH = 4, HEART = 5, BUD = 6;
const GIRTH = [[1.5], [1.72], [2.1], [2.45], [2.7], [2.78], [2.7], [2.45], [2.1], [1.65], [1.15], [0.68], [0.3], [0.05]];
const girth = (s: number) => along(GIRTH, s)[0];
const HEARTS: { season: Season; s: number }[] = [{ season: SPRING, s: 0.15 }, { season: SUMMER, s: 0.32 }, { season: MONSOON, s: 0.49 }, { season: WINTER, s: 0.66 }];

export interface DragonCues {
  roar(): void;
  warn(at: V): void;
  orb(at: V): void;
  burst(at: V): void;
  hurt(from: V): void;
  gone(): void;
}

function model() {
  const s = new Sculpt(), r = rng(83);
  const on = (at: number, jaw = 0) => (): [number, number][] => [[0, at * (S - 1)], [0, jaw]];
  const flame = (p: V, dir: V, out: V, long: number, wide: number, curl: V, at: number, jaw = 0, sway = 1) => {
    const d = dir.clone().normalize(), q = p.clone(), pts = [q.clone()], n = long > 3 ? 14 : 8;
    for (let i = 1; i < n; i++) { q.addScaledVector(d, long / (n - 1)); pts.push(q.clone()); d.addScaledVector(curl, (i / n) * 0.4).normalize(); }
    s.skin(sweep(pts, (t) => { const k = t < 0.25 ? 0.5 + 2 * t : max(0.012, 1 - ((t - 0.25) / 0.75) ** 1.5); return [wide * k, wide * 0.32 * k]; }, LENS, () => out.clone()), { color: new THREE.Color(r(), r(), r()).getHex(), kind: FIRE, skin: on(at, jaw), sway: (t) => t * t * long * sway });
  };
  const horn = (pts: V3[], r0: number, r1: number, at = 0, jaw = 0, kind = BONE, sides = 8) => { const c = new THREE.CatmullRomCurve3(pts.map(vec)).getPoints(pts.length * 5); s.skin(sweep(c, (t) => { const w = lerp(r0, r1, t); return [w, w]; }, disc(sides), () => new THREE.Vector3(0.3, 0.2, 0.9)), { color: 0xffffff, kind, skin: on(at, jaw), uv: (_p, a, t) => [a, t] }); };

  const ridge = (pts: V3[], w: number, h: number) => s.skin(sweep(new THREE.CatmullRomCurve3(pts.map(vec)).getPoints(26), (t) => { const k = max(0.02, sin(PI * t ** 0.8)) ** 0.7; return [w * k, h * k]; }, disc(10), () => UP.clone()), { color: 0xffffff, kind: HIDE, skin: on(0), uv: (_p, a, t) => [a * 0.3, -0.02 - t * 0.05] });

  const rows = 170, sides = 20;
  s.skin(Array.from({ length: rows + 1 }, (_, j) => { const t = j / rows, g = girth(t); return Array.from({ length: sides }, (_, i): V3 => { const a = (i / sides) * PI * 2, c = cos(a); return [sin(a) * g, c * g * (c > 0 ? 1.08 : 0.88), -t * LONG]; }); }), { color: 0xffffff, kind: HIDE, skin: (p) => [[0, clamp(-p[2] / STEP, 0, S - 1.001)], [0, 0]] });
  for (let i = 0; i < 74; i++) {
    const t = 0.012 + (i / 74) * 0.95, g = girth(t), k = (i % 3) - 1;
    if (HEARTS.some((h) => abs(h.s - t) < 0.014)) continue;
    flame(new THREE.Vector3(k * 0.2, g * 0.98, -t * LONG), new THREE.Vector3(k * 0.16, 0.75, -1), new THREE.Vector3(1, 0, 0), (1.7 + r() * 1.5) * (0.45 + g * 0.26), 0.3 + g * 0.09, new THREE.Vector3(0, -0.25 - r() * 0.3, -0.6), t);
  }
  for (let i = 0; i < 16; i++) { const a = i * 2.4; flame(new THREE.Vector3(sin(a) * 0.2, cos(a) * 0.2, -LONG * 0.972), new THREE.Vector3(sin(a) * 0.8, cos(a) * 0.8, -1), new THREE.Vector3(cos(a), -sin(a), 0), 3.4 + r() * 2.8, 0.42, new THREE.Vector3(-sin(a) * 0.5, 0.2 - cos(a) * 0.5, -0.8), 0.972); }

  for (const at of [0.2, 0.55]) for (const k of [1, -1]) {
    const g = girth(at), z = -at * LONG, limb: V3[] = [[k * g * 0.6, -g * 0.35, z + 0.4], [k * g * 1.2, -g * 0.75, z], [k * (g + 1.5), -g * 0.95, z - 1.5], [k * (g + 1.5), -g - 1.1, z - 2.6], [k * (g + 1.2), -g - 2.1, z - 1.9]], c = new THREE.CatmullRomCurve3(limb.map(vec)).getPoints(22);
    s.skin(sweep(c, (t) => { const w = lerp(1.05, 0.4, t ** 0.7) * (t > 0.96 ? 0.6 : 1); return [w, w * 0.85]; }, disc(10), () => UP.clone()), { color: 0xffffff, kind: HIDE, skin: on(at), uv: (_p, a, t) => [a * 0.3, at + t * 0.09] });
    for (let i = -1; i <= 1; i++) horn([[k * (g + 1.2) + i * 0.3, -g - 2, z - 1.9], [k * (g + 1.2) + i * 0.62, -g - 2.7, z - 1.3], [k * (g + 1.2) + i * 0.8, -g - 3.5, z - 1.7]], 0.24, 0.02, at);
    for (let i = 0; i < 4; i++) flame(new THREE.Vector3(k * (g + 1.4), -g * 0.95 - i * 0.25, z - 1.6 - i * 0.2), new THREE.Vector3(k * 0.5, 0.35 - i * 0.2, -1), new THREE.Vector3(1, 0.2, 0), 1.7 + r(), 0.28, new THREE.Vector3(0, 0.3, -0.5), at);
  }

  const half = (rows: number[][], n: number, down: number, up: number) => Array.from({ length: n + 1 }, (_, j) => { const [y, z, w, h] = along(rows, j / n); return Array.from({ length: 18 }, (_, i): V3 => { const a = (i / 18) * PI * 2, c = cos(a); return [sin(a) * max(0.004, w), y + c * max(0.004, h) * (c > 0 ? up : down), z]; }); });
  s.skin(half([[0.1, -2, 1.42, 1.4], [0.2, -1, 1.72, 1.52], [0.36, 0, 1.84, 1.5], [0.4, 0.9, 1.7, 1.32], [0.28, 1.8, 1.3, 1], [0.16, 2.8, 1.02, 0.72], [0.12, 3.8, 0.94, 0.6], [0.16, 4.7, 1, 0.66], [0.16, 5.3, 0.74, 0.5], [0.12, 5.62, 0.02, 0.02]], 34, 0.34, 1), { color: 0xffffff, kind: HIDE, skin: on(0), uv: (_p, a, t) => [a, -0.02 - (1 - t) * 0.07] });
  s.skin(half([[-0.4, -0.7, 0.9, 0.3], [-0.5, 0.2, 1.24, 0.5], [-0.56, 1.4, 1.02, 0.5], [-0.58, 2.8, 0.82, 0.4], [-0.56, 4, 0.76, 0.36], [-0.52, 4.8, 0.56, 0.28], [-0.5, 5.1, 0.02, 0.02]], 26, 1, 0.3), { color: 0xffffff, kind: HIDE, skin: on(0, 1), uv: (_p, a, t) => [a * 0.5 + 0.25, -0.02 - (1 - t) * 0.07] });
  s.skin(half([[-0.12, 0.1, 0.9, 0.3], [-0.16, 2, 0.88, 0.24], [-0.14, 4.6, 0.7, 0.2], [-0.12, 5.1, 0.02, 0.02]], 10, 1, 0.2), { color: 0xffffff, kind: MOUTH, skin: on(0) });
  s.skin(half([[-0.42, 0.1, 0.9, 0.3], [-0.4, 2, 0.74, 0.2], [-0.4, 4.4, 0.5, 0.16], [-0.42, 4.8, 0.02, 0.02]], 10, 0.2, 1), { color: 0xffffff, kind: MOUTH, skin: on(0, 1) });
  horn([[0, -0.2, 0.6], [0, -0.06, 2], [0, -0.02, 3.2], [0, 0.16, 4.1]], 0.42, 0.05, 0, 1, MOUTH);
  for (const k of [1, -1]) {
    for (let i = 0; i < 11; i++) {
      const t = i / 10, z = lerp(1.5, 5.15, t), w = along([[1.32], [1.08], [0.92], [0.95], [0.62]], t)[0], big = i === 9 ? 1.1 : i === 5 ? 0.62 : 0.3 + 0.14 * (i % 2);
      horn([[k * w * 0.95, 0, z], [k * w * 0.98, -big * 0.6, z + 0.04], [k * w * 0.9, -big, z - big * 0.2]], 0.13 + big * 0.07, 0.01, 0, 0, BONE, 6);
      if (i < 10) horn([[k * w * 0.8, -0.44, z - 0.2], [k * w * 0.86, -0.44 + big * 0.5, z - 0.16], [k * w * 0.8, -0.44 + big * 0.85, z - 0.24]], 0.11 + big * 0.06, 0.01, 0, 1, BONE, 6);
    }
    s.skin(blob(0, 0, 0, 0.2, 0.36, 0.46, 14, 9).map((row) => row.map(([x, y, z]): V3 => [k * (1.36 - z * 0.24) + x, 1.02 + y + z * 0.12, 1.35 + z])), { color: 0xffffff, kind: EYE, skin: on(0), uv: (p) => [(p[2] - 1.35) / 0.46, (p[1] - 1.02) / 0.36] });
    ridge([[k * 0.42, 0.98, 3.3], [k * 0.94, 1.26, 2.4], [k * 1.3, 1.44, 1.5], [k * 1.46, 1.5, 0.5], [k * 1.62, 1.86, -0.7], [k * 1.9, 2.5, -1.7]], 0.3, 0.2);
    ridge([[k * 1.02, 0.5, 2.9], [k * 1.4, 0.44, 1.9], [k * 1.72, 0.3, 0.8], [k * 1.98, 0.42, -0.5], [k * 2.4, 0.7, -1.5]], 0.24, 0.17);
    s.skin(blob(k * 0.5, 0.56, 4.72, 0.3, 0.3, 0.62, 12, 8), { color: 0xffffff, kind: HIDE, skin: on(0), uv: () => [0.1, -0.02] });
    s.skin(blob(k * 0.56, 0.6, 5.16, 0.13, 0.1, 0.2, 8, 6), { color: 0xffffff, kind: MOUTH, skin: on(0) });
    for (const [y, out, long] of [[0.42, 1, 11], [0.2, 0.55, 7]]) { const pts = Array.from({ length: 22 }, (_, i) => { const t = i / 21; return new THREE.Vector3(k * (0.85 + out * 2.8 * sin(t * PI * 0.62)), y + 0.5 * sin(t * PI) - t * t * 0.8, 4.7 + 0.9 * sin(t * PI * 0.4) - t * long); }); s.skin(sweep(pts, (t) => { const w = 0.13 * (1 - t) ** 0.8 + 0.012; return [w, w]; }, disc(6), () => UP.clone()), { color: k > 0 ? 0x4080ff : 0xff8040, kind: FIRE, skin: on(0), sway: (t) => t * t * 5 }); }
    const trunk: V3[] = [[k * 0.72, 1.6, -0.5], [k * 1.25, 3, -1.6], [k * 2.1, 4.3, -3.2], [k * 2.5, 5.9, -5], [k * 2.4, 7.6, -6.4]], curve = new THREE.CatmullRomCurve3(trunk.map(vec)), bud = (p: V) => s.skin(blob(p.x, p.y, p.z, 0.2, 0.24, 0.2, 8, 6), { color: 0xffffff, kind: BUD, skin: on(0) });
    horn(trunk, 0.36, 0.07);
    bud(vec(trunk[4]));
    for (const [t, x, y, z, long] of [[0.22, 0.9, 0.9, 0.5, 1.7], [0.42, 1, 0.35, -0.5, 2], [0.58, -0.35, 1, 0.45, 2.3], [0.74, 1, 0.8, 0, 1.7], [0.88, -0.6, 0.6, -0.8, 1.4]]) {
      const p = curve.getPoint(t), d = new THREE.Vector3(k * x, y, z).normalize(), m = p.clone().addScaledVector(d, long * 0.5), e = p.clone().addScaledVector(d, long).add(new THREE.Vector3(0, long * 0.3, 0));
      horn([p, m, e].map((o): V3 => [o.x, o.y, o.z]), 0.19, 0.04);
      bud(e);
    }
    horn([[k * 1.66, 0.7, -0.6], [k * 2.5, 0.9, -1.4], [k * 3, 1.5, -2.6]], 0.3, 0.02, 0, 0, HIDE);
    for (let i = 0; i < 6; i++) flame(new THREE.Vector3(k * (0.5 + i * 0.1), -0.92 - (i % 2) * 0.1, 0.6 + i * 0.55), new THREE.Vector3(k * 0.35, -0.8, -0.8), new THREE.Vector3(1, 0, 0.2), 1.5 + r() * 1.3, 0.2, new THREE.Vector3(0, -0.2, -0.8), 0, 1);
  }
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * PI * 2 * 0.86 + PI * 1.14 + (r() - 0.5) * 0.2, row = i % 3, out = new THREE.Vector3(sin(a), cos(a), 0);
    flame(new THREE.Vector3(sin(a) * 1.5, 0.15 + cos(a) * 1.45, -0.7 - row * 0.8), new THREE.Vector3(out.x * 0.9, out.y * 0.9, -0.8), new THREE.Vector3(out.y, -out.x, 0), 3.4 + r() * 3.4, 0.5, new THREE.Vector3(-out.x * 0.35, -out.y * 0.35 + 0.1, -1), 0, 0, 0.8);
  }

  HEARTS.forEach(({ s: at }, n) => {
    const z = -at * LONG, y = girth(at) * 1.05, tone = new THREE.Color().setRGB(n / 3, 0, 0).getHex();
    for (const [count, lean, long, wide, turn] of [[8, 1.05, 1.9, 0.5, 0], [7, 0.55, 2, 0.46, 0.4], [4, 0.16, 1.8, 0.38, 0.2]]) for (let i = 0; i < count; i++) {
      const a = (i / count) * PI * 2 + turn, o = new THREE.Vector3(sin(a), 0, cos(a)), pts = Array.from({ length: 7 }, (_, j) => { const t = j / 6; return new THREE.Vector3(0, y - 0.1, z).addScaledVector(o, 0.32 + sin(lean) * long * t * (1.1 - 0.35 * t)).addScaledVector(UP, cos(lean) * long * t + 0.25 * long * t * t); });
      s.skin(sweep(pts, (t) => [max(0.01, wide * sin(PI * min(1, 0.16 + t * 0.86)) ** 0.7), 0.05], LENS, () => o.clone()), { color: tone, kind: HEART, skin: on(at), uv: (_p, u, t) => [u, t] });
    }
    s.skin(blob(0, y + 0.7, z, 0.62, 0.8, 0.62, 12, 8), { color: tone, kind: HEART, skin: on(at), uv: () => [0.5, 1] });
  });
  return s.done();
}

const VERT = `
attribute vec2 aKind; attribute vec4 skinWeight; uniform sampler2D uSpine; uniform float uJaw, uCharge, uPeace, uFlinch; uniform vec4 uGiven; uniform vec3 uTint[4];
varying vec2 vK, vPage; varying vec3 vRest, vTone; varying float vOn;
void lay(inout vec3 p, inout vec3 n) {
  float s = skinWeight.x, t = aKind.y; p.z += s * ${STEP.toFixed(5)};
  if (skinWeight.y > .5) { float a = uJaw * .62, c = cos(a), d = sin(a); vec3 q = p - vec3(0., -.35, -.2); p = vec3(q.x, c * q.y - d * q.z, d * q.y + c * q.z) + vec3(0., -.35, -.2); n = vec3(n.x, c * n.y - d * n.z, d * n.y + c * n.z); }
  if (t > 0.) p += vec3(sin(uTime * 2.7 - t * .5 + color.r * 40.), cos(uTime * 2.2 - t * .6 + color.g * 40.) * .75, 0.) * t * .15;
  if (aKind.x > 5.5) p -= n * .15 * (1. - uPeace);
  ivec2 i = ivec2(int(s), 0), j = ivec2(min(int(s) + 1, ${S - 1}), 0); float f = fract(s);
  vec3 P = mix(texelFetch(uSpine, i, 0).xyz, texelFetch(uSpine, j, 0).xyz, f), T = normalize(mix(texelFetch(uSpine, i + ivec2(0, 1), 0).xyz, texelFetch(uSpine, j + ivec2(0, 1), 0).xyz, f)), Y = normalize(mix(texelFetch(uSpine, i + ivec2(0, 2), 0).xyz, texelFetch(uSpine, j + ivec2(0, 2), 0).xyz, f));
  mat3 F = mat3(cross(Y, T), Y, T); p = P + F * p; n = F * n;
}
`;
const PAINT = CEL_HEAD + 'uniform float uCharge, uPeace, uFlinch; uniform vec4 uGiven; uniform vec3 uTint[4]; varying vec3 vTone; varying float vOn;';
const COLOUR = `@
  int kind = int(vK.x + .5); vec2 u = vPage; vec3 base = vec3(.2); burn = vec3(.46, .4, .82); gloss = .1; rimmed = 1.35; float evil = 1. - uPeace;
  if (kind == 0) {
    float top = abs(u.x - .5) * 2., belly = smoothstep(.3, .25, top) * step(-.01, u.y); vec2 q = vec2(u.x * 30., u.y * 108.); q.x += .5 * mod(floor(q.y), 2.);
    vec2 e = vec2(fract(q.x) - .5, fract(q.y)); float d = length(vec2(e.x, e.y * .6)), rim_ = smoothstep(.4, .5, d), r = hash1(floor(q));
    vec3 dark = mix(vec3(.17, .13, .38), vec3(.32, .25, .62), (1. - e.y) * .8 + r * .25) * (.8 + .35 * top), pearl = mix(vec3(.98, .84, .62), vec3(1., .96, .86), (1. - e.y) * .7 + r * .3);
    base = mix(mix(dark, vec3(.07, .05, .17), rim_), mix(pearl, vec3(.86, .55, .28), rim_ * .8), uPeace);
    float b = fract(u.y * 74.); vec3 plate = mix(vec3(.62, .42, .44), vec3(.88, .68, .52), b) * mix(1., .6, smoothstep(.86, .95, b)); base = mix(base, mix(plate, vec3(1., .82, .5) * (.75 + .3 * b), uPeace), belly);
    float seam = smoothstep(.16, .03, cracks(vec2(u.x * 7., u.y * 26.))), pulse = .55 + .45 * sin(uTime * 2.2 - vOn * 26.); own += vec3(1.3, .55, .14) * seam * (.18 + .3 * pulse + uCharge * 1.5) * evil * (1. - belly * .7);
    for (int i = 0; i < 4; i++) { float k = uGiven[i] * smoothstep(.105, .03, abs(vOn - (.15 + .17 * float(i))) + (r - .5) * .03) * (1. - belly); base = mix(base, uTint[i] * mix(.95, .55, rim_), k * .85); own += uTint[i] * k * .1; }
    own += vec3(1.2, 1., 1.3) * uFlinch * .5;
  } else if (kind == 1) {
    float hair = vnoise(vec2(u.x * 26. + vTone.r * 60., u.y * 3.)), t = smoothstep(.0, 1., u.y + (hair - .5) * .3);
    base = mix(mix(vec3(.24, .1, .5), vec3(.98, .3, .72), t), mix(vec3(1., .72, .34), vec3(1., .97, .86), t), uPeace) * (.8 + .35 * hair);
    burn = vec3(.62, .5, .95); own += mix(vec3(.95, .22, .7), vec3(1., .8, .45), uPeace) * t * t * (.34 + .5 * uCharge);
  } else if (kind == 2) { float g = vnoise(vec2(u.x * 14., u.y * 4. + vRest.y)); base = mix(vec3(.5, .4, .46), vec3(.97, .9, .76), smoothstep(-.1, .5, u.y + (g - .5) * .6)); burn = vec3(.6, .5, .74); }
  else if (kind == 3) {
    vec2 p = u; float slit = smoothstep(.34, .24, abs(p.x) * 2.2 + p.y * p.y * .5), ring_ = length(p * vec2(.8, 1.)); base = vec3(.06, .02, .08); gloss = 0.;
    own += mix(vec3(1.7, .75, .12), vec3(.75, 1.05, 1.2), uPeace) * (smoothstep(1., .55, ring_) + .5) * (1. - slit * .96) * (1. + uCharge * 1.6);
    own += vec3(1.4) * smoothstep(.2, .1, length(p - vec2(.3, .42)));
  } else if (kind == 4) { base = vec3(.42, .07, .16); own += vec3(1.5, .62, .16) * smoothstep(3.6, -.6, vRest.z) * (.25 + uCharge * .7); }
  else if (kind == 5) {
    int i = int(vTone.r * 3. + .5); float free_ = uGiven[i]; vec3 tint = uTint[i]; float vein = smoothstep(.5, .0, abs(u.x * 2. - 1.)) * (1. - u.y);
    base = mix(tint, vec3(1.), .25 + .35 * u.y); own += tint * (.45 + .5 * u.y + .3 * sin(uTime * 4.)) * (1. - free_ * .75) + tint * vein * .3; burn = vec3(.7, .6, .95); gloss = .3;
  } else { base = mix(vec3(.34, .24, .36), vec3(1., .72, .84), uPeace); own += vec3(1.5, .8, 1.) * uPeace * (.6 + .3 * sin(uTime * 2. + vRest.x * 3.)); }
  burn = mix(burn, vec3(.92, .68, .7), uPeace * .6); own += base * uPeace * .16;
  diffuseColor.rgb = base;`;

type State = 'gone' | 'enter' | 'roam' | 'spit' | 'warn' | 'charge' | 'reel' | 'bare' | 'free';
interface Prey { pos: V; vel: V; safe: number }

export class Dragon {
  state: State = 'gone';
  freed: Season[] = [];
  turn = 0;
  aimed = -1;
  called: { to: V; speed: number; nimble: number; jaw: number } | null = null;
  path: ((back: number, out: V) => V) | null = null;
  pos = new THREE.Vector3();
  orbs = Array.from({ length: 9 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: -1 }));
  private dir = new THREE.Vector3(0, 0, 1);
  private up = new THREE.Vector3(0, 1, 0);
  private speed = 0;
  private t = 0;
  private wave = 0;
  private left = 1;
  private shots = 0;
  private near = -1;
  private life = HEARTS.map(() => 1);
  private sunLife = 1;
  private trail = Array.from({ length: Math.ceil(LONG / GAP) + 4 }, () => ({ p: new THREE.Vector3(), u: new THREE.Vector3(0, 1, 0) }));
  private bones = Array.from({ length: S }, () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), u: new THREE.Vector3() }));
  private spine = new THREE.DataTexture(new Float32Array(S * 3 * 4), S, 3, THREE.RGBAFormat, THREE.FloatType);
  private look = { uSpine: { value: this.spine }, uJaw: { value: 0 }, uCharge: { value: 0 }, uPeace: { value: 0 }, uFlinch: { value: 0 }, uGiven: { value: new THREE.Vector4() }, uTint: { value: HEARTS.map((h) => TINT[h.season]) } };
  private group = new THREE.Group();
  private cards = HEARTS.map((h) => petalCard(h.season));
  private sun = halo(9);
  private darts: THREE.InstancedMesh;

  constructor(scene: THREE.Scene, private on: DragonCues) {
    const g = model(), paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'dragon', {
      uniforms: this.look, vHead: VERT, fHead: PAINT,
      v: { beginnormal_vertex: 'vec3 laid = position, objectNormal = normal; lay(laid, objectNormal);', begin_vertex: 'vec3 transformed = laid; vK = aKind; vPage = uv; vRest = position; vTone = color.rgb; vOn = skinWeight.x / 127.;' },
      f: { color_fragment: COLOUR, lights_fragment_begin: CEL },
    });
    const ink = contour(this.look, VERT, 'lay(transformed, objectNormal);', 'aKind.x < .5 ? mix(vec3(.16, .1, .34), vec3(.7, .42, .2), uPeace) : aKind.x < 1.5 ? mix(vec3(.4, .1, .5), vec3(.8, .5, .2), uPeace) : aKind.x < 2.5 ? vec3(.4, .28, .3) : vec3(.4, .3, .5)', 2, 0.07);
    for (const m of [paint, ink]) { const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; this.group.add(mesh); }
    for (const c of this.cards) { c.renderOrder = 5; c.material.depthTest = false; this.group.add(c); }
    this.sun.renderOrder = 5;
    this.group.add(this.sun);
    this.darts = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      ...INKED, uniforms: U,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; vec4 c = viewMatrix * instanceMatrix * vec4(0., 0., 0., 1.); c.xy += position.xy * length(instanceMatrix[0].xyz); gl_Position = projectionMatrix * c; }',
      fragmentShader: COMMON + `varying vec2 vQ;
        void main() {
          float r = length(vQ) * 2.1; vec2 w = vQ / max(length(vQ), .001); float ray = vnoise(w * 2.6 + uTime * vec2(1.3, -.9)) * .7 + vnoise(w * 7. - uTime * 2.) * .3, hot = exp(-max(r - 1., 0.) * (5.5 - 4.6 * ray)) * smoothstep(2.1, 1.5, r), core = smoothstep(1.03, .97, r);
          gl_FragColor = vec4(mix(vec3(1.5, .42, 1.25) * hot + vec3(1.3, 1., .7) * smoothstep(.12, .0, abs(r - 1.04)), vec3(.02, .01, .05), core), max(core, hot * .55));
        }`,
    }), this.orbs.length);
    this.darts.frustumCulled = false;
    this.darts.renderOrder = 5;
    this.group.add(this.darts);
    this.group.visible = false;
    scene.add(this.group);
    this.spine.needsUpdate = true;
  }

  get here() { return this.state !== 'gone'; }
  get light() { return this.look.uPeace.value > 0 ? 0.7 + 0.3 * this.look.uPeace.value : (({ x, y, z, w }) => ((x + y + z + w) / 4) ** 1.6 * 0.7)(this.look.uGiven.value); }

  remove() {
    this.state = 'gone';
    this.group.visible = false;
    for (const o of this.orbs) o.t = -1;
  }
  rise(x: number, z: number) {
    this.pos.set(x, DECK - 40, z);
    this.dir.set(0.1, 1, 0.12).normalize();
    this.up.set(0, 0, 1);
    this.trail.forEach((o, i) => { o.p.copy(this.pos).addScaledVector(this.dir, -(i + 1) * GAP); o.u.copy(this.up); });
    this.state = 'enter';
    this.freed = [];
    this.life.fill(1);
    this.sunLife = 1;
    this.t = this.turn = this.wave = 0;
    this.speed = 40;
    const l = this.look;
    l.uJaw.value = l.uCharge.value = l.uPeace.value = l.uFlinch.value = 0;
    l.uGiven.value.set(0, 0, 0, 0);
    for (const o of this.orbs) o.t = -1;
    this.group.visible = true;
    this.called = this.path = null;
    this.lay(0);
  }
  private go(s: State) { this.state = s; this.t = 0; }
  private attack() { this.shots = 0; if (++this.turn % 3 !== 2) this.go('spit'); else { this.go('warn'); this.on.warn(this.eye(v2)); } }

  private steer(dt: number, goal: V, speed: number, nimble: number, weave = 1) {
    this.wave += dt;
    const to = v1.subVectors(goal, this.pos).normalize(), side = v2.crossVectors(UP, to).normalize();
    to.addScaledVector(side, sin(this.wave * 1.5) * 0.45 * weave).addScaledVector(UP, cos(this.wave * 1.13) * 0.24 * weave).normalize();
    const angle = this.dir.angleTo(to), was = v3.copy(this.dir);
    if (angle > 1e-4) this.dir.applyQuaternion(q2.identity().slerp(q1.setFromUnitVectors(this.dir, to), min(1, (nimble * dt) / angle))).normalize();
    this.speed = damp(this.speed, speed, 1.8, dt);
    this.pos.addScaledVector(this.dir, this.speed * dt);
    const lean = was.subVectors(this.dir, was).multiplyScalar(0.75 / max(dt, 1e-3)).add(UP);
    this.up.lerp(lean, 1 - Math.exp(-dt * 2.4)).addScaledVector(this.dir, -this.up.dot(this.dir)).normalize();
  }

  private lay(clock: number) {
    const { trail, bones, pos } = this, d = this.spine.image.data as unknown as Float32Array;
    while (pos.distanceTo(trail[0].p) >= GAP) { const o = trail.pop()!, first = trail[0].p; o.p.copy(pos).sub(first).setLength(GAP).add(first); o.u.copy(this.up); trail.unshift(o); }
    const gap = pos.distanceTo(trail[0].p);
    for (let i = 0; i < S; i++) {
      const b = bones[i], far = i * STEP;
      if (far <= gap) { const k = gap > 1e-4 ? far / gap : 0; b.p.lerpVectors(pos, trail[0].p, k); b.u.lerpVectors(this.up, trail[0].u, k); }
      else { const f = (far - gap) / GAP, j = min(trail.length - 2, f | 0), k = min(1, f - j); b.p.lerpVectors(trail[j].p, trail[j + 1].p, k); b.u.lerpVectors(trail[j].u, trail[j + 1].u, k); }
    }
    for (let i = 0; i < S; i++) {
      const b = bones[i];
      b.t.subVectors(bones[max(0, i - 1)].p, bones[min(S - 1, i + 1)].p).normalize();
      if (!i) b.t.lerp(this.dir, 0.7).normalize();
      b.u.addScaledVector(b.t, -b.u.dot(b.t)).normalize();
    }
    for (let i = 0; i < S; i++) {
      const b = bones[i], w = sin(i * 0.17 - clock * 2.6) * 0.75 * smoothstep(i, 4, 40);
      b.p.addScaledVector(v1.crossVectors(b.u, b.t), w);
      b.p.toArray(d, i * 4); b.t.toArray(d, (S + i) * 4); b.u.toArray(d, (S * 2 + i) * 4);
    }
    this.spine.needsUpdate = true;
  }

  heart(i: number, out: V, ahead = 0) {
    const s = HEARTS[i].s, k = (s * LONG - this.speed * ahead) / STEP, b = this.bones[clamp(round(k), 0, S - 1)];
    out.copy(b.p).addScaledVector(b.u, girth(s) * 1.05 + 0.9);
    return k < 0 ? out.addScaledVector(this.dir, -k * STEP) : out;
  }
  mouth(out: V) { const b = this.bones[0]; return out.copy(b.p).addScaledVector(b.t, 3.6).addScaledVector(b.u, -0.4); }
  eye(out: V) { const b = this.bones[0]; return out.copy(b.p).addScaledVector(b.t, 1.4).addScaledVector(b.u, 1.1); }
  loose(i: number) { return this.life[i] <= 0; }
  season(i: number) { return HEARTS[i].season; }
  *marks(from: V, season: Season): Generator<{ now: V; at: V; id: number; own: boolean }> {
    const far = (p: V) => p.distanceTo(from) / 72, now = new THREE.Vector3(), at = new THREE.Vector3();
    if (this.state === 'bare') yield { now: this.mouth(now), at: at.copy(now).addScaledVector(this.dir, this.speed * far(now)), id: 4, own: true };
    else if (this.state !== 'gone' && this.state !== 'free') for (let i = 0; i < HEARTS.length; i++) if (!this.loose(i)) { this.heart(i, now); yield { now, at: this.heart(i, at, far(now)), id: i, own: HEARTS[i].season === season }; }
    for (const [i, o] of this.orbs.entries()) if (o.t >= 0) yield { now: now.copy(o.p), at: at.copy(o.p).addScaledVector(o.v, far(o.p)), id: 5 + i, own: false };
  }
  live(k: number, out: V): V | null {
    if (k < 4) return this.here && !this.loose(k) ? this.heart(k, out) : null;
    if (k === 4) return this.state === 'bare' ? this.mouth(out) : null;
    return this.orbs[k - 5].t >= 0 ? out.copy(this.orbs[k - 5].p) : null;
  }

  strike(p: V): 'heart' | 'sun' | 'orb' | 'scale' | null {
    if (!this.here) return null;
    for (const o of this.orbs) if (o.t >= 0 && o.p.distanceTo(p) < 2.4) { this.end(o); return 'orb'; }
    if (this.state === 'free') return null;
    if (this.state === 'bare' && this.mouth(v2).distanceTo(p) < 4.2) return 'sun';
    let best = -1, near = 1e9;
    for (let i = 0; i < S; i++) { const d = this.bones[i].p.distanceToSquared(p); if (d < near) { near = d; best = i; } }
    for (let i = 0; i < 4; i++) if (!this.loose(i) && (this.heart(i, v2).distanceTo(p) < 3.2 || (abs(best - HEARTS[i].s * (S - 1)) < 5 && near < (girth(HEARTS[i].s) + 0.5) ** 2))) { this.near = i; return 'heart'; }
    return near < (girth(best / (S - 1)) + 0.35) ** 2 ? 'scale' : null;
  }
  answer(season: Season, power: number): 'wrong' | 'hit' | 'free' {
    const h = HEARTS[this.near];
    if (h.season !== season) return 'wrong';
    this.look.uFlinch.value = 1;
    if ((this.life[this.near] -= 0.16 + 0.2 * power) > 0.02) return 'hit';
    this.life[this.near] = 0;
    this.freed.push(season);
    this.go(this.freed.length === 4 ? 'bare' : 'reel');
    return 'free';
  }
  open(power: number) {
    this.look.uFlinch.value = 1;
    if ((this.sunLife -= 0.16 + 0.2 * power) > 0.02) return false;
    this.go('free');
    for (const o of this.orbs) if (o.t >= 0) this.end(o);
    return true;
  }
  private end(o: (typeof this.orbs)[number]) { o.t = -1; this.on.burst(o.p); }

  update(dt: number, clock: number, prey: Prey | null) {
    if (!this.here) return;
    this.t += dt;
    const { look, t, freed } = this, me = prey?.pos ?? v3.set(0, SKY_Y, 0), n = freed.length, goal = new THREE.Vector3();
    const mid = new THREE.Vector3(me.x, 0, me.z).clampLength(0, 52), circle = (far: number, high: number) => { const a = Math.atan2(this.pos.x - mid.x, this.pos.z - mid.z) + this.left * 0.75; return goal.set(mid.x + sin(a) * far, clamp(me.y + high, SKY_Y - 22, SKY_Y + 60), mid.z + cos(a) * far); };
    let jaw = 0.06 + 0.05 * sin(clock * 1.3), charge = 0;
    if (this.path) {
      this.path(0, this.pos);
      this.trail.forEach((o, i) => { this.path!((i + 1) * GAP, o.p); o.u.copy(UP); });
      this.dir.subVectors(this.pos, this.trail[0].p).normalize();
      this.up.copy(UP);
    } else if (this.called) { this.steer(dt, this.called.to, this.called.speed, this.called.nimble, 0.25); jaw = this.called.jaw; charge = jaw; }
    else switch (this.state) {
      case 'enter': {
        jaw = t > 1.4 && t < 3.6 ? 1 : 0.1;
        this.steer(dt, t < 1.7 ? goal.set(this.pos.x + 4, SKY_Y + 70, this.pos.z + 6) : t < 4.6 ? goal.set(me.x + 36, me.y + 26, me.z - 20) : circle(46, 8), t < 1.6 ? 44 : 27, t < 1.7 ? 0.5 : 1.25, 0.4);
        if (t > 1.5 && t - dt <= 1.5) this.on.roar();
        if (t > 6) this.go('roam');
        break;
      }
      case 'roam':
      case 'spit': {
        const wide = 45 + 7 * sin(this.wave * 0.31);
        this.steer(dt, circle(wide, 5 + 13 * sin(this.wave * 0.43)), 17 + n * 1.2, 0.95);
        if (this.state === 'roam') { if (prey && t > (this.turn ? 5 - n * 0.6 : 6)) this.attack(); break; }
        jaw = 0.75; charge = 0.4;
        if (prey && t > 0.5 + this.shots * 0.62) {
          const o = this.orbs.find((q) => q.t < 0);
          if (o) { this.mouth(o.p); o.v.subVectors(me, o.p).setLength(12).addScaledVector(this.dir, 7); o.t = 0; this.on.orb(o.p); }
          if (++this.shots >= 3 + min(2, n)) this.go('roam');
        }
        break;
      }
      case 'warn':
        jaw = 1; charge = 1;
        this.steer(dt, me, 9, 1.9, 0.15);
        if (t > 1.35) { this.on.roar(); this.go('charge'); }
        break;
      case 'charge': {
        jaw = 0.8; charge = 0.8;
        this.steer(dt, goal.copy(me).addScaledVector(this.dir, 14), 47, 0.85, 0.05);
        if (prey && prey.safe <= 0) for (let i = 0; i < 46; i += 2) if (this.bones[i].p.distanceTo(me) < girth(i / (S - 1)) + (i ? 0.9 : 2.6)) { this.on.hurt(this.bones[i].p); break; }
        if (t > 2.6 || (t > 0.6 && v2.subVectors(me, this.pos).dot(this.dir) < -14)) { this.left *= -1; this.go(n === 4 ? 'bare' : 'roam'); }
        break;
      }
      case 'reel':
        jaw = 0.9; charge = 1 - t / 3;
        this.steer(dt, goal.set(me.x + sin(clock * 2.6) * 50, me.y + 34 * cos(clock * 1.7), me.z + cos(clock * 2.6) * 50), 31, 1.9, 1.6);
        if (t > 2.4) this.attack();
        break;
      case 'bare': {
        const far = this.pos.distanceTo(me);
        jaw = smoothstep(t, 0.4, 1.4); charge = 1;
        this.steer(dt, me, far > 58 ? 34 : far > 40 ? 9 : 4, 1.7, 0.12);
        if (t > 9 && prey) { this.turn++; this.on.warn(this.eye(v2)); this.go('warn'); }
        break;
      }
      case 'free':
        look.uPeace.value = min(1, look.uPeace.value + dt / 2.4);
        jaw = t < 1.2 ? 1 : 0.05;
        this.steer(dt, circle(30, 9 + 7 * sin(clock * 0.6)), 19, 1.15);
        if (t > 4.2 && t - dt <= 4.2) this.on.gone();
        break;
    }
    look.uJaw.value = damp(look.uJaw.value, jaw, 7, dt);
    look.uCharge.value = damp(look.uCharge.value, charge, 5, dt);
    look.uFlinch.value = damp(look.uFlinch.value, 0, 7, dt);
    HEARTS.forEach((_h, i) => look.uGiven.value.setComponent(i, damp(look.uGiven.value.getComponent(i), this.loose(i) ? 1 : (1 - this.life[i]) * 0.4, 2.6, dt)));
    this.lay(clock);

    this.cards.forEach((c, i) => {
      c.visible = !this.loose(i) && this.state !== 'free' && !this.called;
      const b = this.bones[round(HEARTS[i].s * (S - 1))];
      this.heart(i, c.position).addScaledVector(b.u, 2.6);
      c.scale.setScalar(damp(c.scale.x, ((this.aimed === i ? 8 : 5.4) + 0.5 * sin(clock * 5 + i)) * min(1, c.position.distanceTo(me) / 16), 12, dt));
    });
    const glow = this.state === 'bare' ? look.uJaw.value : this.state === 'warn' || this.state === 'spit' ? look.uJaw.value * 0.4 : this.state === 'free' ? max(0, 1 - t / 1.2) : 0;
    this.mouth(this.sun.position);
    this.sun.scale.setScalar(9 + sin(clock * 9));
    this.sun.material.color.setRGB(2.6, 1.7, 0.7).multiplyScalar(glow);

    const m = new THREE.Matrix4();
    this.orbs.forEach((o, i) => {
      if (o.t >= 0) {
        o.t += dt;
        const to = v1.subVectors(me, o.p), far = to.length();
        o.v.lerp(to.setLength(20), 1 - Math.exp(-dt * (o.t < 5 ? 1.25 : 0.1)));
        o.p.addScaledVector(o.v, dt);
        if (prey && far < 2.3) { if (prey.safe <= 0) this.on.hurt(o.p); this.end(o); } else if (o.t > 8) this.end(o);
      }
      const size = o.t < 0 ? 0 : 2.5 * min(1, o.t * 4) * (1 + 0.06 * sin(clock * 11 + i));
      this.darts.setMatrixAt(i, m.makeScale(size, size, size).setPosition(o.p));
    });
    this.darts.instanceMatrix.needsUpdate = true;
  }
}
