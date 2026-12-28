import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Maps } from './bake';
import { bedDistance, CELL, Field, fbm, HALF, HN, N, noise, rng, SIZE, smooth, START, TREE } from './field';
import { COMMON, FLAT_CARD_NORMAL, FRAG, HAZE, HEAVEN, patch, SUNLIGHT, U } from './glsl';
import { crowded, Village } from './village';

const { lerp } = THREE.MathUtils;
const PLOT = 12;
const BLADES = 3200;
const PLOTS = 13;
const POND = 20;
const GIANT_AT = [-34, -74];
export const GALE = 46;

const byteTex = (n: number) => {
  const t = new THREE.DataTexture(new Uint8Array(n * n * 4), n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  return t;
};

const SKY = [
  { t: 0, zen: 0x1a5ccc, mid: 0x4fa9f4, hor: 0xc6ebff, sun: 0xffefca, power: 1.16, amb: 0x84adff, fill: 0.62, lit: 0xffffff, half: 0xcfe0fc, dark: 0x8daae2 },
  { t: 0.3, zen: 0x2359bd, mid: 0x7fb4ea, hor: 0xffe7c0, sun: 0xffdb9a, power: 1.2, amb: 0x93a6f2, fill: 0.58, lit: 0xfff4dc, half: 0xf4cdb4, dark: 0x9c98cf },
  { t: 0.5, zen: 0x35429f, mid: 0xcf84ae, hor: 0xffb36a, sun: 0xffa254, power: 1.18, amb: 0x9a8ae0, fill: 0.52, lit: 0xffc987, half: 0xf47f8c, dark: 0x7d5aa8 },
  { t: 0.64, zen: 0x232a78, mid: 0xa04f9e, hor: 0xff805c, sun: 0xff7048, power: 0.95, amb: 0x7d6ad2, fill: 0.48, lit: 0xff9a7c, half: 0xc0589a, dark: 0x4c3a88 },
  { t: 0.78, zen: 0x141c58, mid: 0x44408e, hor: 0xcf6f94, sun: 0xff6050, power: 0.3, amb: 0x5a62c8, fill: 0.44, lit: 0xb884c6, half: 0x604f9e, dark: 0x2e2c6a },
  { t: 1, zen: 0x081440, mid: 0x163a86, hor: 0x4486c4, sun: 0xff5040, power: 0, amb: 0x3f68cc, fill: 0.42, lit: 0xa6c8ff, half: 0x4c6fc0, dark: 0x1f3272 },
].map((k) => ({ ...k, zen: new THREE.Color(k.zen), mid: new THREE.Color(k.mid), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun), amb: new THREE.Color(k.amb), lit: new THREE.Color(k.lit), half: new THREE.Color(k.half), dark: new THREE.Color(k.dark) }));
const MOON = new THREE.Color(0xa4c6ff);
const DAWN = [
  { t: 0, zen: 0x070b2c, mid: 0x2b2468, hor: 0xe06a3e, sun: 0xc3ceff, power: 0.5, amb: 0x5a66cc, fill: 0.54, lit: 0xb3a5ec, half: 0x5a4fa6, dark: 0x211d56 },
  { t: 0.5, zen: 0x142e7c, mid: 0x7454ac, hor: 0xffa062, sun: 0xffcf9a, power: 0.9, amb: 0x858ce4, fill: 0.56, lit: 0xf6bcc0, half: 0xa273b8, dark: 0x433a8a },
  { t: 1, zen: 0x2768cf, mid: 0x8abcf0, hor: 0xffe0aa, sun: 0xffd994, power: 1.02, amb: 0x8fabf4, fill: 0.56, lit: 0xffeed6, half: 0xf3c3b4, dark: 0x8b93d6 },
].map((k) => ({ ...k, zen: new THREE.Color(k.zen), mid: new THREE.Color(k.mid), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun), amb: new THREE.Color(k.amb), lit: new THREE.Color(k.lit), half: new THREE.Color(k.half), dark: new THREE.Color(k.dark) }));
const BANDS = [['uZenith', 'zen'], ['uMid', 'mid'], ['uHorizon', 'hor'], ['uCloudLit', 'lit'], ['uCloudMid', 'half'], ['uCloudShade', 'dark'], ['uAmb', 'amb']] as const;

const STORM = { zen: new THREE.Color(0x12143a), mid: new THREE.Color(0x2e2f72), hor: new THREE.Color(0xe08aa6), sun: new THREE.Color(0xc4b2ff), amb: new THREE.Color(0x5450b0), lit: new THREE.Color(0xcab4f4), half: new THREE.Color(0x5b4d9c), dark: new THREE.Color(0x201c48) };

export function leafTexture() {
  const c = document.createElement('canvas'), S = 256;
  c.width = c.height = S;
  const g = c.getContext('2d')!, r = rng(5);
  for (let i = 0; i < 64; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * (i < 26 ? 62 : 98), L = 13 + r() * 13, W = L * (0.42 + r() * 0.2), v = Math.round(70 + r() * 150);
    g.save();
    g.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
    g.rotate(a + (r() - 0.5) * 2.6);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    g.moveTo(-L, 0); g.bezierCurveTo(-L * 0.6, -W * 1.2, L * 0.3, -W * 1.1, L, 0); g.bezierCurveTo(L * 0.3, W * 1.1, -L * 0.6, W * 1.2, -L, 0);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function flowerTexture() {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, S = 128, r = rng(8);
  c.width = S * 4; c.height = S * 2;
  const kinds: [petals: number, wide: number, out: string, inner: string, heart: string][] = [
    [8, 0.36, '#ffd3e6', '#ff86b8', '#ffd24a'], [5, 0.55, '#ffffff', '#9ad8ff', '#ffe98a'], [6, 0.2, '#ffffff', '#b8dcff', '#dff1ff'], [13, 0.3, '#ffd23c', '#ff8a1c', '#c9500c'],
    [8, 0.36, '#ffffff', '#ffc9e0', '#ffcf3e'], [5, 0.55, '#c9b8ff', '#7d6cf0', '#fff2a8'], [6, 0.2, '#e6f6ff', '#9cc8ff', '#ffffff'], [13, 0.3, '#ffb32e', '#f2600f', '#8f2e08'],
  ];
  kinds.forEach(([n, wide, out, inner, heart], i) => {
    g.save();
    g.translate((i % 4) * S + S / 2, (i >> 2) * S + S / 2);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + (r() - 0.5) * 0.18, L = S * (0.4 + r() * 0.06), W = L * wide, shade = g.createLinearGradient(0, 0, L, 0);
      shade.addColorStop(0.1, inner); shade.addColorStop(0.62, out);
      g.save();
      g.rotate(a);
      g.fillStyle = shade;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.35, -W, L * 0.95, -W, L, -W * 0.12); g.lineTo(L * 0.94, 0); g.lineTo(L, W * 0.12); g.bezierCurveTo(L * 0.95, W, L * 0.35, W, 0, 0); g.fill();
      g.globalAlpha = 0.22; g.fillStyle = inner;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.35, W, L * 0.95, W, L * 0.94, 0); g.fill();
      g.restore();
    }
    g.fillStyle = heart;
    g.beginPath(); g.arc(0, 0, S * 0.085, 0, 6.283); g.fill();
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function crown(blobs: [x: number, y: number, z: number, r: number][], perBlob: number, card: number, seed: number) {
  const r = rng(seed), pos: number[] = [], nor: number[] = [], uv: number[] = [], extra: number[] = [], idx: number[] = [];
  for (const [bx, by, bz, br] of blobs)
    for (let i = 0; i < perBlob; i++) {
      const y = 1 - (2 * (i + 0.5)) / perBlob, a = i * 2.39996 + r(), s = Math.sqrt(1 - y * y), k = 0.72 + r() * 0.32;
      const n = [Math.cos(a) * s, y, Math.sin(a) * s];
      const base = pos.length / 3, spin = r() * 6.283, size = card * (0.75 + r() * 0.5);
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(bx + n[0] * br * k, by + n[1] * br * k, bz + n[2] * br * k);
        nor.push(n[0], n[1] * 0.8 + 0.35, n[2]);
        uv.push(u, v);
        extra.push(spin, size, r());
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(extra, 3));
  g.setIndex(idx);
  return g;
}

const LEAF_HEAD = `
attribute vec3 aCard; attribute vec4 aTree; attribute float aTurn;
#ifdef ISLE
  attribute float aOf; uniform vec4 uFree;
#endif
varying vec3 vLo, vMidLeaf, vHi; varying float vShade, vHigh, vCut;
`;
const LEAF_MAIN = `
#include <uv_vertex>
#ifdef HEART
  vec4 vS; float vL = uWake; float round_ = atan(position.z, position.x) + (aCard.z - .5) * .9 + position.y * .12;
  vS = pow(max(vec4(cos(round_ - 1.2), cos(round_ + .4), cos(round_ + 1.95), cos(round_ + 3.5)), 0.) + vec4(.42, 0., 0., 0.), vec4(3.)); vS /= vS.x + vS.y + vS.z + vS.w;
  vHigh = clamp((position.y - 7.5) / 8., 0., 1.);
#elif defined(ISLE)
  vec4 vS = vec4(equal(vec4(aOf), vec4(0., 1., 2., 3.))); float vL = dot(uFree, vS);
  vHigh = clamp((position.y - 1.8) / 5.2, 0., 1.);
#else
  vec4 vS = texture2D(uSeason, mapUv(aTree.xz));
  float vL = smoothstep(.2, .8, texture2D(uLife, mapUv(aTree.xz)).r);
  vHigh = clamp((position.y - 1.8) / 5.2, 0., 1.);
#endif
float ct = cos(aTurn), st = sin(aTurn);
#ifdef HEART
  const float MID = 11.4, WIDE = 6.5;
#else
  const float MID = 4.2, WIDE = 2.6;
#endif
vec3 lNor = normalize(vec3(ct*normal.x - st*normal.z, normal.y, st*normal.x + ct*normal.z));
vec3 lc = vec3(ct*position.x - st*position.z, position.y, st*position.x + ct*position.z) * aTree.w;
vec3 look_ = normalize(cameraPosition - aTree.xyz - lc); float hid = dot(vec3(lNor.x, lNor.y - .35, lNor.z), look_) + dot(lc - vec3(0., MID * aTree.w, 0.), look_) / (WIDE * aTree.w);
vec2 cr = uv - .5; float cs = cos(aCard.x + sin(uTime*1.3 + aCard.z*9.)*.12), sn = sin(aCard.x);
cr = vec2(cs*cr.x - sn*cr.y, sn*cr.x + cs*cr.y) * aCard.y * aTree.w * smoothstep(0., .4, vL - max(0., aCard.z)*.6) * smoothstep(-.8, -.5, hid);
lc.xz += sin(uTime*vec2(1.1, .8) + aTree.xz*.2 + lc.y*.3) * .05 * lc.y * .3;
vec3 lPos = aTree.xyz + lc + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])*cr.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])*cr.y;
vShade = aCard.z;
vLo = PAL(uLeafLo, vS, 1.); vMidLeaf = PAL(uLeaf, vS, 1.); vHi = PAL(uLeafHi, vS, 1.);
vec3 toMan = uPlayer + vec3(0., 1.2, 0.) - cameraPosition, toHere = lPos - cameraPosition; float man = dot(toMan, toMan), along = dot(toHere, toMan) / man;
vCut = man < 120. && along < .92 ? length(toHere - toMan * max(along, 0.)) : 9.;
`;

const DITHER = 'fract(52.98 * fract(dot(floor(gl_FragCoord.xy), vec2(.0671, .00584))))';
const CUTAWAY = `
  vec3 toMan = uPlayer + vec3(0., 1.2, 0.) - cameraPosition, toHere = vWp - cameraPosition;
  float along = dot(toHere, toMan) / dot(toMan, toMan);
  if (dot(toMan, toMan) < 120. && along < .92 && length(toHere - toMan * max(along, 0.)) < 1.5 - .7 * ${DITHER}) discard;`;

export function leafMesh(geo: THREE.InstancedBufferGeometry, map: THREE.Texture, kind: '' | 'HEART' | 'ISLE', uniforms: Record<string, THREE.IUniform> = {}) {
  const defines = kind ? { [kind]: 1 } : {};
  const mat = patch(new THREE.MeshLambertMaterial({ map, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }), 'leaf' + kind, {
    uniforms, vHead: LEAF_HEAD,
    fHead: 'varying vec3 vLo, vMidLeaf, vHi; varying float vShade, vHigh, vCut;',
    v: { uv_vertex: LEAF_MAIN, beginnormal_vertex: 'vec3 objectNormal = lNor;', begin_vertex: 'vec3 transformed = lPos;' },
    f: {
      normal_fragment_begin: FLAT_CARD_NORMAL,
      color_fragment: `if (vCut < 1.5 - .7 * ${DITHER}) discard; float tone = diffuseColor.r;`,
      lights_fragment_begin: SUNLIGHT + `
        vec3 vd = normalize(eyeTo); float front = max(dot(vd, uSun), 0.), side = 1. - abs(dot(wn, vd));
        float k = (dot(wn, uSun) * .5 + .5) * .66 + vHigh * .3 + (tone - .5) * .42 + (vShade - .5) * .16;
        k = mix(min(k, .3 + (tone - .5) * .34), k, sun);
        float bright = smoothstep(.36, .43, k);
        vec3 leaf = mix(mix(vLo, vMidLeaf, bright), vHi, smoothstep(.66, .73, k));
        float through = pow(front, 3.) * smoothstep(.3, .75, side + (tone - .5) * .5) * (.35 + .65 * sun);
        leaf = mix(leaf, vHi * 1.1, through * .85);
        reflectedLight.directDiffuse = leaf * (uKey * max(mix(.4, 1., bright), through) + uAmb * .85 + glows(cameraPosition + eyeTo, wn));
        #ifdef HEART
          reflectedLight.directDiffuse += leaf * (.14 + .55*uNight + .3*uStorm) * uWake;
        #endif`,
    },
  });
  const depth = patch(new THREE.MeshDepthMaterial({ map, alphaTest: 0.42 }), 'leafdepth' + kind, {
    uniforms, vHead: LEAF_HEAD, v: { uv_vertex: LEAF_MAIN, begin_vertex: 'vec3 transformed = lPos;' },
  });
  mat.defines = { ...mat.defines, ...defines };
  depth.defines = { ...depth.defines, ...defines };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

export const tube = (pts: number[][], r0: number, r1: number, seg = 10, sides = 6) => {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...(p as [number, number, number]))));
  const g = new THREE.TubeGeometry(curve, seg, 1, sides);
  const p = g.attributes.position, c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (sides + 1)) / seg, r = r0 + (r1 - r0) * t;
    curve.getPointAt(t, c);
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
    g.attributes.uv.setXY(i, (t * curve.getLength()) / 2.4, ((i % (sides + 1)) / sides) * Math.max(1, Math.round(r0 * 5)));
  }
  return g;
};

export function bough(r: () => number, pts: number[][], r0: number, r1: number, forks: number, level: number, light = false, out: THREE.BufferGeometry[] = []) {
  out.push(tube(pts, r0, level ? r1 : 0.006, (light ? [1, 2, 3] : [3, 4, 7])[level], (light ? [3, 3, 4] : [3, 4, 6])[level]));
  if (!level) return out;
  const path = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...(p as [number, number, number])))), long = path.getLength();
  for (let i = 0; i < forks; i++) {
    const t = i ? 0.4 + (0.55 * (i + r() * 0.5)) / forks : 1, p = path.getPointAt(t), d = path.getTangentAt(t), a = i * 2.4 + r() * 1.2;
    const way = new THREE.Vector3(Math.cos(a), 0.3, Math.sin(a)).cross(d).normalize().multiplyScalar(i ? 0.85 : 0.3).addScaledVector(d, 0.6).add(new THREE.Vector3(0, 0.25, 0)).normalize(), L = long * (0.72 - 0.28 * t) * (0.8 + r() * 0.45), w = (r0 + (r1 - r0) * t) * (i ? 0.66 : 1);
    const at = (k: number, up: number) => { const q = p.clone().addScaledVector(way, L * k); return [q.x + (r() - 0.5) * L * 0.16 * k, q.y + L * up, q.z + (r() - 0.5) * L * 0.16 * k]; };
    bough(r, [p.toArray(), at(0.5, -0.03), at(1, 0.1)], w, w * 0.4, Math.max(2, forks - 1), level - 1, light, out);
  }
  return out;
}

export const BARK_NORMAL = '@\n normal = tilt(normal, -vViewPosition, vBu, (bk.rg * 2. - 1.) * .7); toonShift = (bk.b - .5) * .5;';

export function ranges(list: number[][], foot = 0, great = false) {
  return list.map(([near, far, tall, haze, n], ring) => {
    const A = 480, R = 22, pos: number[] = [], idx: number[] = [], r = rng(ring * 7 + 5);
    const peaks = Array.from({ length: n }, (_, i) => {
      const a = ((i + r() * 0.7) / n) * Math.PI * 2, d = lerp(near, far, 0.42 + r() * 0.2), h = tall * (0.5 + 0.5 * r());
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, h, w: h * (1.5 + r() * 0.6) };
    });
    if (great && ring === 2) peaks.push({ x: Math.cos(-1.76) * 480, z: Math.sin(-1.76) * 480, h: 214, w: 270 });
    for (let j = 0; j <= R; j++)
      for (let i = 0; i <= A; i++) {
        const a = ((i % A) / A) * Math.PI * 2, d = lerp(near, far, j / R), x = Math.cos(a) * d, z = Math.sin(a) * d;
        let h = 0;
        peaks.forEach((p, k) => {
          const dx = x - p.x, dz = z - p.z, off = Math.hypot(dx, dz) / p.w;
          if (off > 1.5) return;
          const ridge = Math.abs(Math.sin(Math.atan2(dz, dx) * 2.5 + k * 1.7 + noise(x * 2.4 / p.w + k, z * 2.4 / p.w) * 3)), t = off * (0.74 + 0.4 * ridge);
          h = Math.max(h, p.h * Math.max(0, 1 - t) ** 1.3);
        });
        h += (fbm(x * 5 / tall + ring * 9, z * 5 / tall) - 0.5) * tall * 0.2 * Math.min(1, h / tall * 3);
        pos.push(x, foot + h - 10, z);
        if (i < A && j < R) { const o = j * (A + 1) + i; idx.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...U, uHaze: { value: haze }, uTall: { value: tall }, uFoot: { value: foot } },
      vertexShader: 'varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: FRAG + `
        uniform float uHaze, uTall, uFoot; varying vec3 vP, vN;
        void main() {
          vec3 n = normalize(vN); if (n.y < 0.) n = -n;
          vec4 ro = rockAt(vP, dFdx(vP), dFdy(vP), uTall * .62, .42, n);
          float high = (vP.y - uFoot) / uTall, snow = smoothstep(.2, .27, high + (ro.b - .5) * .5 + (n.y - .6) * .55);
          float nl = dot(n, uSun), lit = smoothstep(-.02, .08, nl) * .78 + smoothstep(.34, .5, nl) * .22;
          vec3 stone = mix(vec3(.2, .24, .34), vec3(.44, .46, .56), ro.b) * mix(vec3(.55, 1., .62), vec3(1.), smoothstep(.02, .3, high));
          vec3 c = mix(stone, vec3(.93, .96, 1.), snow) * (uKey * lit + uAmb * (.85 + .3 * snow));
          vec3 d = normalize(vP - cameraPosition); d.y = max(d.y, 0.) * .5 + .02;
          gl_FragColor = vec4(mix(c, airAt(normalize(d)), clamp(uHaze + smoothstep(.3, -.08, high) * .5 + uStorm * .15, 0., .96)), 1.);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    return mesh;
  });
}

class Herd {
  private shown: Uint8Array;
  private balls: THREE.Sphere[];
  constructor(spots: { x: number; y: number; z: number; r: number }[], private leafy: boolean, private parts: { attr: THREE.InstancedBufferAttribute; all: Float32Array }[], private count: (n: number) => void, private band?: (distance: number) => boolean) {
    this.balls = spots.map((s) => new THREE.Sphere(new THREE.Vector3(s.x, s.y, s.z), s.r));
    this.shown = new Uint8Array(spots.length).fill(2);
  }
  cull(views: THREE.Frustum[], field: Field, eye: THREE.Vector3) {
    let changed = false, n = 0;
    this.balls.forEach((b, i) => {
      const on = (!this.band || this.band(eye.distanceTo(b.center))) && views.some((v) => v.intersectsSphere(b)) && (!this.leafy || field.sample(field.life, b.center.x, b.center.z) > 0.18) ? 1 : 0;
      if (on !== this.shown[i]) { this.shown[i] = on; changed = true; }
    });
    if (!changed) return;
    this.shown.forEach((on, i) => {
      if (!on) return;
      for (const { attr, all } of this.parts) for (let c = 0; c < attr.itemSize; c++) attr.array[n * attr.itemSize + c] = all[i * attr.itemSize + c];
      n++;
    });
    for (const { attr } of this.parts) attr.needsUpdate = true;
    this.count(n);
  }
}
const part = (attr: THREE.InstancedBufferAttribute) => ({ attr, all: new Float32Array(attr.array) });

export class World {
  scene = new THREE.Scene();
  valley = new THREE.Group();
  sunLight = new THREE.DirectionalLight(0xffffff, 3);
  private season = byteTex(N);
  private life = byteTex(N);
  private water = new THREE.DataTexture(new Float32Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.FloatType);
  private rain = new Float32Array(N * N);
  private bedMask = new Uint8Array(N * N);
  solids: { x: number; z: number; r: number; top: number }[] = [];
  village: Village;
  private plots: THREE.Mesh<THREE.InstancedBufferGeometry>[] = [];
  private bladeIndex: THREE.BufferAttribute[] = [];
  private ponds: THREE.Mesh[] = [];
  private pondWet = new Uint8Array((N / POND) ** 2);
  private herds: Herd[] = [];
  private slabs: { geo: THREE.BufferGeometry; index: THREE.BufferAttribute[] }[] = [];
  private motes!: THREE.InstancedBufferGeometry;
  leaves!: THREE.Mesh;
  private crowns: { x: number; y: number; z: number; r: number }[] = [];
  private view = new THREE.Frustum();
  private viewM = new THREE.Matrix4();
  private uDense = { value: 1 };
  private uReach = { value: 60 };
  rows = 1080;
  private skipped = 0;
  private beat = 0;

  constructor(private field: Field, maps: Maps) {
    const { scene } = this;
    for (const [name, map] of Object.entries(maps)) U[name as keyof Maps].value = map;
    const land = new Uint16Array(HN * HN * 4), h = field.height, half = THREE.DataUtils.toHalfFloat, n3 = new THREE.Vector3();
    for (let j = 0; j < HN; j++)
      for (let i = 0; i < HN; i++) {
        const at = (a: number, b: number) => h[Math.min(HN - 1, Math.max(0, b)) * HN + Math.min(HN - 1, Math.max(0, a))];
        n3.set(at(i - 1, j) - at(i + 1, j), (2 * SIZE) / (HN - 1), at(i, j - 1) - at(i, j + 1)).normalize();
        land.set([half(at(i, j)), half(n3.x), half(n3.z), 0], (j * HN + i) * 4);
      }
    const heightTex = new THREE.DataTexture(land, HN, HN, THREE.RGBAFormat, THREE.HalfFloatType);
    heightTex.magFilter = heightTex.minFilter = THREE.LinearFilter;
    heightTex.needsUpdate = true;
    U.uHeight.value = heightTex;
    U.uSeason.value = this.season;
    U.uLife.value = this.life;
    U.uWater.value = this.water;
    for (let k = 0; k < N * N; k++) this.bedMask[k] = 255 * (1 - smooth(2.2, 4.4, bedDistance(field.cx(k % N), field.cx((k / N) | 0))));

    scene.fog = new THREE.Fog(0xffffff);
    const s = this.sunLight;
    s.castShadow = true;
    s.shadow.mapSize.set(1536, 1536);
    s.shadow.normalBias = 0.35;
    s.shadow.bias = -0.0006;
    const c = s.shadow.camera;
    c.left = c.bottom = -48;
    c.right = c.top = 48;
    c.near = 10;
    c.far = 260;
    scene.add(s, s.target);

    scene.add(this.sky(), this.valley);
    this.valley.add(...this.ground(), ...this.waterMesh(), this.air(), ...ranges([[124, 222, 36, 0.14, 15], [236, 366, 84, 0.36, 12], [392, 600, 142, 0.56, 9]], 0, true), ...this.makeGrass(), this.wildflowers());
    this.forest();
    this.heartTree();
    this.village = new Village(this.valley, field, this.solids);
    this.shade(land);
    this.valley.add(this.gale());
    this.setTime(0);
  }

  private shade(land: Uint16Array) {
    const h = this.field.height, step = SIZE / (HN - 1), open = new Float32Array(HN * HN), at = (i: number, j: number) => h[Math.min(HN - 1, Math.max(0, j)) * HN + Math.min(HN - 1, Math.max(0, i))];
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      let round = 0;
      for (const d of [3, 7]) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) round += at(i + Math.round(a * d), j + Math.round(b * d)) / 16;
      open[j * HN + i] = 1 - THREE.MathUtils.clamp((round - at(i, j)) * 0.3, 0, 0.5);
    }
    for (const s of this.solids) {
      const reach = s.r < 0.6 ? s.r * 9.5 : s.r * 1.9 + 1.4, deep = s.r < 0.6 ? 0.5 : 0.62, n = Math.ceil(reach / step), ci = Math.round((s.x + HALF) / step), cj = Math.round((s.z + HALF) / step);
      for (let j = Math.max(0, cj - n); j <= Math.min(HN - 1, cj + n); j++) for (let i = Math.max(0, ci - n); i <= Math.min(HN - 1, ci + n); i++) open[j * HN + i] *= 1 - deep * (1 - smooth(0.15, 1, Math.hypot(i * step - HALF - s.x, j * step - HALF - s.z) / reach));
    }
    for (let k = 0; k < HN * HN; k++) land[k * 4 + 3] = THREE.DataUtils.toHalfFloat(open[k]);
    U.uHeight.value!.needsUpdate = true;
  }

  private sky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: U,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: COMMON + HEAVEN + `
        varying vec3 vD;
        float dart(vec2 p, float seed) {
          float turn = floor(uTime / 9. + seed), k = fract(uTime / 9. + seed) * 9.; if (k > .9) return 0.;
          vec2 a = vec2(hash1(vec2(turn, seed)) - .5, .35 + .4 * hash1(vec2(seed, turn))), dir = normalize(vec2(hash1(vec2(turn, 3.)) - .5, -.35)), q = p - a - dir * k * .9;
          float along = dot(q, dir), off = abs(dot(q, vec2(-dir.y, dir.x)));
          return smoothstep(.0035, .0, off) * smoothstep(-.34, 0., along) * step(along, 0.) * smoothstep(.9, .4, k);
        }
        void main() {
          vec3 d = normalize(vD), c = airAt(d);
          float h = max(d.y, 0.), r = 0., n = 0., over = 0.;
          vec2 q = d.xz / (h + .16), w = vec2(0.);
          vec2 qx = dFdx(q), qy = dFdy(q); float sharp_ = .5 * log2(max(dot(qx, qx), dot(qy, qy)) + 1e-9) + 5.;
          #define WISP(p, size) textureLod(uNoise, (p) / 16., sharp_ + size).r

          if (uStorm > .01) {
            vec3 G = normalize(vec3(-34., 50., -74.) - cameraPosition), X = normalize(cross(G, vec3(0., 1., 0.))); vec2 e = vec2(dot(d, X), dot(d, cross(X, G)));
            r = length(e) + step(dot(d, G), 0.) * 2.; float a = 1.9 * log(r + .06) + uTime * .05, near = smoothstep(1.3, .35, r); w = mat2(cos(a), -sin(a), sin(a), cos(a)) * e;
            n = mix(vfbm(q * .55 + uTime * .02) * .62 + vfbm(q * 1.7 - uTime * .035) * .38, vfbm(w * 3.1 + 3.) * .68 + vfbm(w * 9. + 7.) * .32, near) + .16 * smoothstep(.2, .7, r) * near;
            float front = uStorm * 3.7 - .35 + (n - .5) * 1.1, come = smoothstep(front + .28, front - .28, r), brow = come * (1. - come) * 4.;
            over = smoothstep(.36, .46, n + brow * .14) * smoothstep(.0, .2, h) * smoothstep(.05, .3, r) * come;
          }
          vec4 cl = over < .99 ? cloudAt(d, 0.) : vec4(0.); float shut = cl.a * .85;
          if (max(over, cl.a) < .99) {
            if (uNight > .02 && h > .02) {
              float way = max(exp(-pow(dot(d, vec3(.33, .47, -.82)), 2.) * 9.) - .03, 0.) * 1.03, show = uNight * smoothstep(.02, .25, h);
              if (way > 0.) {
                float dust = WISP(q * 1.3 + 11., .4);
                c += (mix(vec3(.16, .3, .85), vec3(.75, .38, .85), smoothstep(.35, .65, WISP(q * .7 + 3., -.5))) * way * smoothstep(.28, .7, dust) * .42 + vec3(.5, .6, 1.) * way * way * smoothstep(.5, .8, dust) * .3) * show;
              }
              for (int i = 0; i < 2; i++) {
                vec3 sp = d * (i == 0 ? 95. : 230.), id = floor(sp), f = fract(sp) - .5; float rnd = hash1(id.xy + id.z * 31.7);
                if (rnd < (i == 0 ? .992 : .972) - way * .02) continue;
                float star = smoothstep(.12 + .3 * fract(rnd * 419.), 0., length(f)) * (.6 + .4 * sin(uTime * (1.2 + 4. * fract(rnd * 77.)) + rnd * 900.));
                if (i == 0) star += .5 * (smoothstep(.02, .0, abs(f.y)) * smoothstep(.45, .0, abs(f.x)) + smoothstep(.02, .0, abs(f.x)) * smoothstep(.45, .0, abs(f.y))) * step(.7, fract(rnd * 419.));
                c += mix(vec3(.7, .84, 1.), vec3(1., .84, .7), fract(rnd * 173.)) * star * (i == 0 ? 2.6 : 1.2) * show;
              }
              c += vec3(.8, .92, 1.) * (dart(q * .5, 0.) + dart(q * .5 + .3, .37)) * 2.4 * show;
            }

            float up = smoothstep(-.07, .015, uSunDir.y);
            if (uAloft < .5 && up > 0.) { float sd = max(dot(d, uSunDir), 0.); c += uSunTint * (pow(sd, 1400.) * 1.2 + pow(sd, 90.) * .22 + smoothstep(.9997, .99982, sd) * 6.) * up; }
            float mu = smoothstep(-.06, .03, uMoonDir.y);
            if (mu * uNight > .001) {
              float mr = acos(clamp(dot(d, uMoonDir), -1., 1.)) / .062, off = max(mr - 1., 0.);
              c += vec3(.45, .62, 1.) * (exp(-off * 1.7) * .34 + exp(-off * .32) * .13) * uNight * mu;
              if (mr < 1.) {
                vec3 mx = normalize(cross(uMoonDir, vec3(0., 1., 0.))), my = cross(mx, uMoonDir);
                vec2 mp = vec2(dot(d, mx), dot(d, my)) / .062;
                float round_ = sqrt(max(0., 1. - dot(mp, mp))), lit = smoothstep(-.05, .12, dot(normalize(mx * mp.x + my * mp.y - uMoonDir * round_), normalize(uSunDir - uMoonDir * 1.9)));
                vec3 face = mix(vec3(.62, .74, 1.), vec3(1., .98, .92), smoothstep(.42, .5, textureLod(uNoise, (mp * 1.5 + 4.) / 16., 0.).r));
                c = mix(c, face * mix(.35, 1.25, uNight), lit * smoothstep(1., .95, mr) * mu);
              }
            }

            if (h > .16 && uStorm < .99) {
              vec2 s = vec2(dot(q, vec2(.86, .5)), dot(q, vec2(-.5, .86))); float gather = smoothstep(.42, .7, WISP(s * .33 + 5. + uTime * .002, -1.6));
              if (gather > 0.) c = mix(c, uCloudLit, smoothstep(.45, .8, WISP(vec2(s.x * .55 + uTime * .004, s.y * 3.1) + WISP(s * .5, -1.) * 1.6, .9)) * gather * smoothstep(.16, .5, h) * .5 * (1. - uStorm));
            }
          }
          c = mix(c, cl.rgb, cl.a);
          if (uStorm > .01) {
            c += vec3(1., .5, .46) * (exp(-r * r * 9.) * .85 + exp(-r * 3.4) * .3) * uStorm;
            vec3 roof = mix(uCloudMid, uCloudShade, smoothstep(.45, .5, n) * .6 + smoothstep(.56, .62, n) * .4);
            c = mix(c, roof + vec3(1., .52, .55) * (smoothstep(.47, .4, n) * .8 + .12) * exp(-r * 2.6), over * .94);
            c += vec3(.62, .5, 1.) * uFlash * over * smoothstep(.42, .62, vfbm(w * 1.3 + floor(uTime * 9.) * 1.7)) * 1.6;
            shut = max(shut, over);
          }
          if (uAloft > .5) {
            vec3 X = normalize(cross(uSunDir, vec3(0., 1., 0.))), Y = cross(X, uSunDir); vec2 e = dot(d, uSunDir) < 0. ? vec2(99.) : vec2(dot(d, X), dot(d, Y)) / .088, gone = vec2(.8, .6) * (1. - uEclipse) * 2.7;
            float r = length(e), w = uPixel * 14. + .004, disc = smoothstep(1. + w, 1. - w, r), dark = smoothstep(1.05 + w, 1.05 - w, length(e - gone)) * smoothstep(0., .25, uEclipse), crown_ = r < 1. ? 0. : exp(-(r - 1.) * .55) * .16;
            if (r >= 1. && r < 6. && uEclipse > .01) {
              vec2 way = e / r; float lod = max(0., log2(uPixel * 1240. / r));
              float ray = textureLod(uNoise, (way * 3.4 + 7. + r * .16 - uTime * .01) / 16., lod).r * .6 + textureLod(uNoise, (way * 9. + r * .1 + uTime * .013) / 16., lod + 1.4).r * .4;
              crown_ += exp(-(r - 1.) * 1.25) * smoothstep(.36, .74, ray) * 1.5 + exp(-(r - 1.) * 5.5) * .9;
            }
            c += mix(vec3(.72, .8, 1.), uSunTint, .45) * crown_ * uEclipse * (1. - cl.a * .8);
            c += uSunTint * exp(-max(r - 1., 0.) * .5) * .5 * (1. - uEclipse);
            c = mix(c, uSunTint * 5. + 2., disc * (1. - dark)); c = mix(c, vec3(.012, .008, .035), dark * smoothstep(1.9, 1.2, r) * uEclipse);
            c += (vec3(1., .72, .5) * 3. * exp(-length(e + vec2(.8, .6)) * 5.) + uSunTint * smoothstep(.09, .0, abs(r - 1.02)) * .7) * uEclipse;
            shut *= 1. - disc;
          }
          c += vec3(.55, .48, .9) * uFlash * (.3 + cl.a * .9);
          gl_FragColor = vec4(c, shut);
        }`,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
    sky.frustumCulled = false;
    sky.renderOrder = 1;
    return sky;
  }

  private ground() {
    const g = new THREE.PlaneGeometry(SIZE, SIZE, HN - 1, HN - 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < HN * HN; i++) g.attributes.position.setY(i, this.field.height[i]);
    g.computeVertexNormals();
    const m = patch(new THREE.MeshLambertMaterial(), 'ground', {
      vHead: 'varying vec3 vWp, vNw; varying float vOpen;', fHead: 'varying vec3 vWp, vNw; varying float vOpen;',
      v: { begin_vertex: '@\n vWp = position; vNw = normal; vOpen = landAt(position.xz).a;' },
      f: {
        color_fragment: `
          vec2 p = vWp.xz; vec3 dx = dFdx(vWp), dy = dFdy(vWp), nw = normalize(vNw), eye = vWp - cameraPosition; float seen = exp(-length(eye) * .016);
          float mean = .25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-20));
          vec4 land = textureLod(uLand, mapUv(p), mean + 3.36), fine = textureLod(uPaint, p.yx * .13 + .3, mean + 7.06);
          float stroke = (fine.r + fine.g - 1.) * .5;
          vec2 uvw = mapUv(p + (land.gb - .5) * 3. + (fine.rg - .5) * 1.3);
          vec4 S = texture2D(uSeason, uvw), L = texture2D(uLife, uvw), here = texture2D(uLife, mapUv(p));
          float life = smoothstep(.15, .75, L.r), winter = S.z * life;
          vec3 grass = turf(land.r + stroke * .3, S, life), col = grass;
          float lod = log2(max(dot(dx, dx), dot(dy, dy))) * .5;
          float field_ = smoothstep(.5, .62, land.a) * life * (1. - winter) * smoothstep(.75, .5, seen);
          if (field_ > .02) col = mix(col, vec3(1., .62, .8) * S.x + vec3(.75, .85, 1.) * S.y + vec3(1., .62, .16) * S.w + vec3(1.) * max(0., 1. - S.x - S.y - S.w), smoothstep(.87, .93, textureLod(uPaint, p * .37, lod + 8.57).b) * field_ * .8);
          float wet = smoothstep(.0, .06, here.g), bed = here.b * (1. - winter * .6);
          bed = smoothstep(.36, .56, bed + (fine.r - .5) * .4 * bed * (1. - bed) * 4.);
          if (bed > .01) {
            float split = smoothstep(.02, .1, textureLod(uNoise, (p * .8 + (land.gb - .5) * .6) / 16., lod + 4.7).b);
            col = mix(col, mix(vec3(.3, .24, .32), vec3(.5, .35, .27), life) * (.8 + stroke * .7 + (land.g - .5) * .7) * mix(mix(.52, 1., split), 1., wet) * mix(1., .55, wet), bed);
          }
          float rock = smoothstep(.94, .8, nw.y + (land.g - .5) * .22), damp_ = max(here.a, bed * wet * .6);
          toonEdge = ROLLING; toonShift = stroke * .12;
          if (rock > .01) {
            vec3 rn = normalize(vNw); vec4 ro = rockAt(vWp, dx, dy, 9., .62, rn);
            vec3 stone = mix(vec3(.3, .27, .4), mix(vec3(.6, .52, .47), vec3(.42, .5, .44), S.y), life) * (.5 + 1. * ro.b);
            stone = mix(stone, grass * .9, smoothstep(.6, .72, rn.y + (.5 - ro.b) * .3) * life * .85);
            rock = smoothstep(.36, .6, rock + (ro.a - .5) * .3);
            col = mix(col, stone, rock); nw = normalize(mix(nw, rn, rock)); toonEdge = mix(toonEdge, .1, rock); toonShift *= 1. - rock;
          }
          damp_ *= 1. - winter;
          diffuseColor.rgb = col * (1. - .32 * damp_) * mix(vec3(.4, .45, .66), vec3(1.), vOpen); `,
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(nw, 0.)).xyz);',
        emissivemap_fragment: `
          totalEmissiveRadiance += frontGlow(p);
          if (damp_ + winter > .01) {
            vec3 bounce = reflect(normalize(eye), nw); float gl = max(dot(bounce, uSun), 0.), g8 = gl * gl; g8 *= g8; g8 *= g8; float g24 = g8 * g8 * g8;
            totalEmissiveRadiance += (uSunCol * g24 * .4 + mix(uHorizon, uMid, min(1., abs(bounce.y) * 4.)) * .12) * damp_ + uSunCol * g24 * g24 * step(.74, land.b) * winter * .7 * seen;
          }`,
      },
    });
    const out: THREE.Mesh[] = [], K = 4, q = (HN - 1) / K, at = g.attributes.position;
    for (let b = 0; b < K; b++)
      for (let a = 0; a < K; a++) {
        const geo = new THREE.BufferGeometry(), box = new THREE.Box3(), v = new THREE.Vector3();
        geo.setAttribute('position', at);
        geo.setAttribute('normal', g.attributes.normal);
        const index = [2, 1].map((step) => {
          const idx: number[] = [];
          for (let j = b * q; j < (b + 1) * q; j += step)
            for (let i = a * q; i < (a + 1) * q; i += step) {
              const o = j * HN + i, u = o + step * HN;
              idx.push(o, u, o + step, u, u + step, o + step);
            }
          return new THREE.Uint32BufferAttribute(idx, 1);
        });
        for (const i of index[1].array) box.expandByPoint(v.fromBufferAttribute(at, i));
        geo.boundingBox = box;
        geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        geo.setIndex(index[1]);
        this.slabs.push({ geo, index });
        const mesh = new THREE.Mesh(geo, m);
        mesh.receiveShadow = true;
        mesh.renderOrder = 0.5;
        out.push(mesh);
      }
    return out;
  }

  private makeGrass() {
    const position = new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.42, 0.38, 0, 0.42, 0.38, 0, -0.26, 0.74, 0, 0.26, 0.74, 0, 0, 1, 0], 3);
    const normal = new THREE.Float32BufferAttribute(new Array(7).fill([0, 1, 0]).flat(), 3);
    this.bladeIndex = [[0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6], [0, 1, 3, 0, 3, 2, 2, 3, 6], [0, 1, 6]].map((i) => new THREE.Uint16BufferAttribute(i, 1));
    const r = rng(11), off = new Float32Array(BLADES * 4);
    for (let i = 0; i < BLADES; i++) off.set([(0.7548776662 * i + r() * 0.012) % 1, (0.5698402910 * i + r() * 0.012) % 1, r(), r()], i * 4);
    const aOff = new THREE.InstancedBufferAttribute(off, 4);
    const m = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'grass', {
      uniforms: { uDense: this.uDense, uReach: this.uReach },
      vHead: 'attribute vec4 aOff; uniform float uDense, uReach; varying vec3 vLo, vHi, vWp; varying float vT, vL;',
      fHead: 'varying vec3 vLo, vHi, vWp; varying float vT, vL;',
      v: {
        uv_vertex: `
          vec2 org = modelMatrix[3].xz, turnTile = mod(floor(org / ${PLOT.toFixed(1)}), 2.), so = turnTile.x > .5 ? aOff.yx : aOff.xy;
          if (turnTile.y > .5) so.x = 1. - so.x;
          vec2 gp = org + (so - .5) * ${PLOT.toFixed(1)};
          float dist = length(gp - uPlayer.xz), thin = mix(1., .15, smoothstep(5., uReach * .75, dist)), share = uDense * thin;
          float here = 1. - smoothstep(share * .8, share, float(gl_InstanceID) / ${BLADES.toFixed(1)});
          vec2 gu = mapUv(gp); vec4 lf = texture2D(uLife, gu);
          vec4 vS = texture2D(uSeason, gu); float vR = aOff.w; vT = position.y;
          vL = smoothstep(.15, .7, lf.r + (vR - .5) * .3);
          vec4 land = landAt(gp); float gh = land.r;
          vec3 gn = vec3(land.g, sqrt(max(0., 1. - land.g * land.g - land.b * land.b)), land.b);
          float keep = here * (1. - smoothstep(.72, 1., dist / uReach)) * smoothstep(.76, .87, gn.y) * (1. - smoothstep(.15, .7, lf.b)) * step(abs(gp.x), ${(HALF - 2).toFixed(1)}) * step(abs(gp.y), ${(HALF - 2).toFixed(1)});
          vec2 wind = texture2D(uNoise, gp * .0044 - uTime * vec2(.034, .019)).gr;
          float tall = mix(.3, dot(vS, vec4(.5, .92, .26, .78)) + .55 * max(0., 1. - dot(vS, vec4(1.))), vL) * (.4 + .56 * fract(vR * 7.3)) * (.62 + .76 * vnoise(gp * .25)) * keep
            * mix(.5, 1., smoothstep(.3, 1.2, dist)) * mix(.3, 1., smoothstep(.5, 2.4, length(gp - cameraPosition.xz)));
          float bend = (wind.x + .12 * sin(uTime * 3.2 + vR * 20.)) * tall * position.y * position.y * .85;
          float turn = aOff.z * 6.283; vec2 side = vec2(cos(turn), sin(turn));
          float wide = position.x * min(.17, .05 * inversesqrt(share)) * step(.01, tall) * (1. + .5 * vS.y);
          vec3 lPos = vec3(gp.x + side.x * wide, gh - .04 + position.y * tall, gp.y + side.y * wide);
          lPos.xz += vec2(.871, .490) * bend + vec2(side.y, -side.x) * position.y * position.y * tall * .28;
          lPos.y -= bend * bend * .35;
          vec2 dp = gp - uPlayer.xz;
          lPos.xz += dp / (dist + .001) * smoothstep(1.4, .3, dist) * position.y * .45;
          vWp = lPos;
          vec3 mid = turf(textureLod(uLand, gu, 1.).r + (vR - .5) * .24, vS, vL), top = PAL(uTip, vS, vL);
          vec3 open_ = mix(vec3(.4, .45, .66), vec3(1.), land.a); vLo = mid * vec3(.6, .7, .84) * open_; mid *= open_; top *= mix(open_, vec3(1.), .4); vHi = mix(mid, top, .35 + .45 * fract(vR * 5.1)) + top * smoothstep(.52, .74, wind.x) * .28;`,
        beginnormal_vertex: 'vec3 objectNormal = gn;',
        begin_vertex: 'vec3 transformed = lPos - modelMatrix[3].xyz;',
      },
      f: {
        normal_fragment_begin: FLAT_CARD_NORMAL,
        color_fragment: 'diffuseColor.rgb = mix(vLo, vHi, vT * (.35 + .65 * vT)); toonEdge = ROLLING;',
        emissivemap_fragment: `
          float through = pow(max(0., dot(normalize(vWp - cameraPosition), uSun)), 4.);
          totalEmissiveRadiance += vHi * uSunCol * through * vT * .5 * vL * vAir.w + frontGlow(vWp.xz) * vT * 1.4;`,
      },
    });
    for (let i = 0; i < PLOTS * PLOTS; i++) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', position);
      g.setAttribute('normal', normal);
      g.setAttribute('aOff', aOff);
      g.setIndex(this.bladeIndex[0]);
      g.boundingSphere = new THREE.Sphere();
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true;
      mesh.userData = { x: NaN, z: NaN, bare: true };
      this.plots.push(mesh);
    }
    return this.plots;
  }

  private wildflowers() {
    const g = new THREE.InstancedBufferGeometry(), r = rng(61), n = 2600;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(4).fill([0, 1, 0]).flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => r()), 4));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, patch(new THREE.MeshLambertMaterial({ map: flowerTexture(), alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide }), 'flower', {
      vHead: 'attribute vec4 aSeed;',
      v: {
        uv_vertex: `
          #include <uv_vertex>
          vec2 gp = aSeed.xy * 44.; gp += 44. * floor((uPlayer.xz - gp) / 44. + .5);
          vec2 gu = mapUv(gp); vec4 lf = texture2D(uLife, gu), S = texture2D(uSeason, gu), land = landAt(gp);
          vec3 gn = vec3(land.g, sqrt(max(0., 1. - land.g * land.g - land.b * land.b)), land.b);
          float kind = S.x > .5 ? 0. : S.y > .5 ? 1. : S.z > .5 ? 2. : S.w > .5 ? 3. : mod(floor(aSeed.w * 9.), 2.);
          vMapUv = (vec2(kind, step(.5, fract(aSeed.z * 7.))) + uv) * vec2(.25, .5);
          float dist = length(gp - uPlayer.xz), drift = smoothstep(.44, .6, textureLod(uNoise, gp * .019, 1.).g + (aSeed.w - .5) * .16);
          float size = (.11 + .13 * aSeed.z) * (kind == 2. ? .6 : 1.) * drift * smoothstep(21., 16., dist) * smoothstep(.45, .8, lf.r) * (1. - smoothstep(.1, .4, lf.b)) * smoothstep(.8, .88, gn.y);
          float up = (kind == 2. ? .2 : .3 + .24 * aSeed.w) * (.8 + .5 * vnoise(gp * .25)), sway = textureLod(uNoise, gp * .0044 - uTime * vec2(.034, .019), 0.).g;
          vec3 at = vec3(gp.x, land.r + up, gp.y); at.xz += vec2(.871, .49) * (sway - .3 + .06 * sin(uTime * 3. + aSeed.w * 20.)) * up * .6 + (gp - uPlayer.xz) / (dist + .01) * smoothstep(1.3, .3, dist) * .4;
          vec3 face = normalize(normalize(cameraPosition - at) + vec3((aSeed.z - .5) * .8, .9, (aSeed.w - .5) * .8)), side = normalize(cross(vec3(0., 1., 0.), face)), over = cross(face, side);
          float turn = aSeed.z * 40.; vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * position.xy * size;`,
        beginnormal_vertex: 'vec3 objectNormal = gn;',
        begin_vertex: 'vec3 transformed = at + side * q.x + over * q.y;',
      },
      f: { normal_fragment_begin: FLAT_CARD_NORMAL, emissivemap_fragment: 'toonEdge = ROLLING; totalEmissiveRadiance += diffuseColor.rgb * .1;' },
    }));
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  private layGrass(player: THREE.Vector3) {
    const f = this.field, ox = Math.floor(player.x / PLOT), oz = Math.floor(player.z / PLOT), half = PLOTS >> 1, reach = this.uReach.value;
    for (let gz = oz - half; gz <= oz + half; gz++)
      for (let gx = ox - half; gx <= ox + half; gx++) {
        const wrap = (v: number) => ((v % PLOTS) + PLOTS) % PLOTS, mesh = this.plots[wrap(gz) * PLOTS + wrap(gx)], u = mesh.userData, g = mesh.geometry;
        const x = (gx + 0.5) * PLOT, z = (gz + 0.5) * PLOT;
        if (u.x !== x || u.z !== z) {
          let lo = 1e9, hi = -1e9;
          u.bare = true;
          for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
            const px = x + (a * PLOT) / 6, pz = z + (b * PLOT) / 6, h = f.terrainAt(px, pz), s = Math.hypot(f.terrainAt(px + 0.7, pz) - h, f.terrainAt(px, pz + 0.7) - h) / 0.7;
            lo = Math.min(lo, h); hi = Math.max(hi, h);
            if (s < 0.95 && Math.abs(px) < HALF && Math.abs(pz) < HALF) u.bare = false;
          }
          u.x = x; u.z = z;
          mesh.position.set(x, (lo + hi) / 2, z);
          g.boundingSphere!.radius = Math.hypot(PLOT * 0.75, (hi - lo) / 2 + 1.2);
        }
        const d = Math.hypot(Math.max(0, Math.abs(player.x - x) - PLOT / 2), Math.max(0, Math.abs(player.z - z) - PLOT / 2));
        mesh.visible = !u.bare && d < reach;
        if (!mesh.visible) continue;
        g.instanceCount = Math.ceil(BLADES * this.uDense.value * (1 - 0.85 * smooth(5, reach * 0.75, d)));
        const lod = this.bladeIndex[d < 9 ? 0 : d < 26 ? 1 : 2];
        if (g.index !== lod) g.setIndex(lod);
      }
  }

  private forest() {
    const r = rng(23), spots: { x: number; z: number; s: number; kind: number; a: number }[] = [];
    for (let tries = 0; tries < 6000 && spots.length < 250; tries++) {
      const x = (r() - 0.5) * 186, z = (r() - 0.5) * 186, s = 0.75 + r() * 0.75;
      if (fbm(x * 0.03 + 5, z * 0.03) < 0.45 || bedDistance(x, z) < 5) continue;
      if (Math.hypot(x - START.x, z - START.z) < 9 || Math.hypot(x - TREE.x, z - TREE.z) < 20) continue;
      if (Math.abs(x) < 7 && z > 0 && z < START.z) continue;
      if (spots.some((o) => Math.hypot(o.x - x, o.z - z) < 2.6 * (o.s + s) * 0.9)) continue;
      spots.push({ x, z, s, kind: fbm(x * 0.02 + 60, z * 0.02) > 0.5 ? 0 : 1, a: r() * 6.283 });
    }
    for (let i = spots.length; i--; ) if (crowded(spots[i].x, spots[i].z)) spots.splice(i, 1);
    const map = leafTexture();
    const bark = patch(new THREE.MeshLambertMaterial({ color: 0x86604a }), 'bark', {
      vHead: 'varying vec4 vS; varying float vL, vUp; varying vec2 vBu; varying vec3 vWp;', fHead: 'varying vec4 vS; varying float vL, vUp; varying vec2 vBu; varying vec3 vWp;',
      v: { begin_vertex: '@\n vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; transformed += normal * distance(vWp, cameraPosition) * uPixel * .36; vec2 tb = instanceMatrix[3].xz; vS = texture2D(uSeason, mapUv(tb)); vL = texture2D(uLife, mapUv(tb)).r; vUp = normal.y; vBu = uv;' },
      f: {
        color_fragment: CUTAWAY + `vec4 bk = texture2D(uBark, vBu); diffuseColor.rgb = mix(vec3(.24, .21, .32), diffuseColor.rgb, vL) * (.45 + 1.1 * bk.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTip[2], vS.z * vL * smoothstep(-.1, .6, vUp + (bk.a - .5) * .8));`,
        normal_fragment_maps: BARK_NORMAL,
      },
    });
    const grown = (grow: (r: () => number, light: boolean) => THREE.BufferGeometry[]) => {
      const tape: number[] = [], full = grow(() => { tape.push(r()); return tape[tape.length - 1]; }, false);
      let i = 0;
      return [full, grow(() => tape[i++], true)].map((g) => mergeGeometries(g));
    };
    const kinds = [
      {
        crown: crown([[0, 4.7, 0, 1.6], [1.6, 3.7, 0.4, 1.15], [-1.5, 3.9, 0.6, 1.2], [0.2, 3.6, -1.6, 1.15], [0.3, 6, 0.2, 1.05], [-0.7, 5.3, -0.9, 0.95], [1, 5.1, 0.9, 0.95], [-0.1, 3.7, 1.6, 0.95]], 19, 1.35, 3),
        trunks: grown((r, light) => [
          ...bough(r, [[0, -0.6, 0], [0.12, 1.2, 0.05], [-0.05, 2.6, 0], [0.05, 4.4, 0]], 0.34, 0.07, 3, 2, light),
          ...bough(r, [[0, 1.7, 0], [0.7, 2.7, 0.2], [1.5, 3.8, 0.4]], 0.15, 0.045, 3, 2, light),
          ...bough(r, [[0, 2.0, 0], [-0.6, 2.9, 0.3], [-1.4, 4.1, 0.6]], 0.14, 0.045, 3, 2, light),
          ...bough(r, [[0, 2.2, 0], [0.1, 3.0, -0.7], [0.2, 3.9, -1.5]], 0.13, 0.045, 3, 2, light),
        ]),
      },
      {
        crown: crown([[0, 2.4, 0, 1.45], [0, 3.7, 0, 1.2], [0.05, 4.9, 0, 0.95], [0, 6.0, 0.05, 0.66], [0, 6.9, 0, 0.4]], 22, 1.2, 9),
        trunks: grown((r, light) => [
          tube([[0, -0.6, 0], [0.05, 2.5, 0], [0, 7.3, 0]], 0.26, 0.012, light ? 4 : 10, light ? 4 : 6),
          ...Array.from({ length: 10 }, (_, i) => { const a = i * 2.4, R = 1.35 - i * 0.1, h = 1.5 + i * 0.5; return bough(r, [[0, h, 0], [Math.cos(a) * R * 0.5, h + 0.1, Math.sin(a) * R * 0.5], [Math.cos(a) * R, h + 0.42, Math.sin(a) * R]], 0.075 - i * 0.004, 0.02, 2, 1, light); }).flat(),
        ]),
      },
    ];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    kinds.forEach((k, kind) => {
      const mine = spots.filter((s) => s.kind === kind), tree = new Float32Array(mine.length * 4), turn = new Float32Array(mine.length);
      const trunks = k.trunks.map((g) => new THREE.InstancedMesh(g, bark, mine.length));
      mine.forEach((s, i) => {
        const y = this.field.terrainAt(s.x, s.z);
        tree.set([s.x, y, s.z, s.s], i * 4);
        turn[i] = -s.a;
        m4.compose(new THREE.Vector3(s.x, y, s.z), q.setFromAxisAngle(up, s.a), new THREE.Vector3(s.s, s.s, s.s));
        trunks.forEach((t) => t.setMatrixAt(i, m4));
      });
      k.crown.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4));
      k.crown.setAttribute('aTurn', new THREE.InstancedBufferAttribute(turn, 1));
      k.crown.instanceCount = mine.length;
      for (const t of trunks) { t.castShadow = t.receiveShadow = true; t.frustumCulled = false; }
      this.valley.add(...trunks, leafMesh(k.crown, map, ''));
      const spots3 = mine.map((s, i) => ({ x: s.x, y: tree[i * 4 + 1] + 3.6 * s.s, z: s.z, r: 5 * s.s }));
      this.crowns.push(...spots3);
      this.herds.push(
        ...trunks.map((t, far) => new Herd(spots3, false, [part(t.instanceMatrix)], (n) => { t.count = n; }, (d) => d > 34 === !!far)),
        new Herd(spots3, true, [part(k.crown.attributes.aTree as THREE.InstancedBufferAttribute), part(k.crown.attributes.aTurn as THREE.InstancedBufferAttribute)], (n) => { k.crown.instanceCount = n; }),
      );
      mine.forEach((s, i) => this.solids.push({ x: s.x, z: s.z, r: (kind ? 0.26 : 0.34) * s.s, top: tree[i * 4 + 1] + 9 }));
    });

    const ball = new THREE.IcosahedronGeometry(1, 3);
    ball.deleteAttribute('uv');
    ball.deleteAttribute('normal');
    const rg = mergeVertices(ball, 1e-3), p = rg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const d = 0.7 + fbm(p.getX(i) * 1.3 + 9, p.getY(i) * 1.3 + p.getZ(i)) * 0.6;
      p.setXYZ(i, p.getX(i) * d, p.getY(i) * d * 0.75, p.getZ(i) * d);
    }
    rg.computeVertexNormals();
    const stone = patch(new THREE.MeshLambertMaterial({ color: 0xc2b3ab }), 'stone', {
      vHead: 'varying vec4 vS; varying float vL; varying vec3 vWp, vNw;', fHead: 'varying vec4 vS; varying float vL; varying vec3 vWp, vNw;',
      v: { begin_vertex: '@\n vec2 tb = instanceMatrix[3].xz; vS = texture2D(uSeason, mapUv(tb)); vL = texture2D(uLife, mapUv(tb)).r; vWp = (instanceMatrix * vec4(position, 1.)).xyz; vNw = mat3(instanceMatrix) * normal;' },
      f: {
        color_fragment: `vec3 nw = normalize(vNw); vec4 ro = rockAt(vWp, dFdx(vWp), dFdy(vWp), 4.2, .6, nw);
          diffuseColor.rgb = mix(vec3(.33, .3, .43), diffuseColor.rgb, vL) * (.5 + ro.b);
          float top = smoothstep(.56, .66, nw.y + (.5 - ro.b) * .5) * vL; diffuseColor.rgb = mix(diffuseColor.rgb, vS.z > .4 ? uTip[2] : PAL(uGround, vS, 1.) * (.75 + .5 * ro.b), top);`,
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(nw, 0.)).xyz);',
      },
    });
    const rocks = new THREE.InstancedMesh(rg, stone, 150), stones: { x: number; y: number; z: number; r: number }[] = [];
    for (let i = 0; i < 150; ) {
      const x = (r() - 0.5) * 180, z = (r() - 0.5) * 180, b = bedDistance(x, z);
      if (b < 2.6 || (b > 7 && r() < 0.75) || Math.hypot(x - TREE.x, z - TREE.z) < 9 || Math.hypot(x - START.x, z - START.z) < 6) continue;
      const s = (0.3 + r() * r() * 1.6) * (crowded(x, z) ? 0 : 1);
      q.setFromEuler(new THREE.Euler(r() * 0.5, r() * 6, r() * 0.5));
      stones.push({ x, y: this.field.terrainAt(x, z), z, r: s * 1.9 });
      if (s > 0.55) this.solids.push({ x, z, r: s * 0.85, top: this.field.terrainAt(x, z) + s * 0.55 });
      rocks.setMatrixAt(i++, m4.compose(new THREE.Vector3(x, this.field.terrainAt(x, z) - s * 0.15, z), q, new THREE.Vector3(s * (0.8 + r() * 0.6), s, s)));
    }
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    this.herds.push(new Herd(stones, false, [part(rocks.instanceMatrix)], (n) => { rocks.count = n; }));
    this.valley.add(rocks);
  }

  private heartTree() {
    const r = rng(77), twig = rng(5), parts: THREE.BufferGeometry[] = [], blobs: [number, number, number, number][] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283, tw = 1.5, R = 3.2 + r() * 1.3;
      const tip = [Math.cos(a + tw * 1.6) * (4 + r() * 1.6), 8.8 + r() * 2.6, Math.sin(a + tw * 1.6) * (4 + r() * 1.6)];
      parts.push(tube([
        [Math.cos(a) * R, -1.1, Math.sin(a) * R], [Math.cos(a) * R * 0.5, 0.35, Math.sin(a) * R * 0.5],
        [Math.cos(a + tw * 0.4) * 0.75, 2.4, Math.sin(a + tw * 0.4) * 0.75], [Math.cos(a + tw) * 0.62, 5, Math.sin(a + tw) * 0.62],
        [Math.cos(a + tw * 1.4) * 1.5, 7.2, Math.sin(a + tw * 1.4) * 1.5], tip,
      ], 0.52, 0.12, 26, 7));
      bough(twig, [tip, [tip[0] * 1.14, tip[1] + 0.75, tip[2] * 1.14], [tip[0] * 1.22, tip[1] + 1.9, tip[2] * 1.22]], 0.125, 0.04, 4, 2, false, parts);
      const b = a + tw * 1.6, d = 3.6 + r() * 1.8;
      blobs.push([Math.cos(b) * d, 9.6 + r() * 2.4, Math.sin(b) * d, 2.1 + r() * 0.7]);
    }
    blobs.push([0, 12.6, 0, 2.9], [1, 11, 1, 2.7], [-1.2, 11.2, -0.8, 2.6]);
    for (let i = 0; i < 11; i++) { const a = i * 2.4 + r(), d = 2 + r() * 5.4; blobs.push([Math.cos(a) * d, 14.6 - d * 0.62 + r() * 0.8, Math.sin(a) * d, 1.3 + r() * 0.5]); }
    const y = this.field.terrainAt(TREE.x, TREE.z);
    const trunk = new THREE.Mesh(mergeGeometries(parts), patch(new THREE.MeshLambertMaterial({ color: 0x8d6b78 }), 'heartbark', {
      vHead: 'varying vec3 vWp; varying vec2 vBu;', fHead: 'varying vec3 vWp; varying vec2 vBu;', v: { begin_vertex: '@\n vWp = position; vBu = uv; transformed += normal * distance(vWp, cameraPosition) * uPixel * .36;' },
      f: {
        color_fragment: 'vec4 bk = texture2D(uBark, vBu); diffuseColor.rgb *= .45 + 1.1 * bk.b;',
        normal_fragment_maps: BARK_NORMAL,
        emissivemap_fragment: `
          float turn = atan(vWp.z, vWp.x) * 3. + vWp.y * .7, ridge = 1. - abs(2. * vnoise(vec2(turn * 1.7, vWp.y * .8)) - 1.);
          float vein = smoothstep(.72, 1., ridge + (.42 - bk.a) * .35);
          float level = mix(-1.2, 9.5, uFill), reach = smoothstep(level + .4, level - .8, vWp.y);
          vec3 g = mix(vec3(.25, .85, 1.), vec3(1., .6, .5), uWake);
          totalEmissiveRadiance += g * reach * (vein * (2.2 + .5*sin(uTime*3. - vWp.y*1.4)) * (1. - .8*uWake) + .06) * step(.01, uFill) + g * .5 * exp(-abs(vWp.y - level) * 3.) * step(.02, uFill) * (1. - uWake);`,
      },
    }));
    this.solids.push({ x: TREE.x, z: TREE.z, r: 1.5, top: y + 8 });
    trunk.position.set(TREE.x, y, TREE.z);
    trunk.castShadow = trunk.receiveShadow = true;
    const g = crown(blobs, 64, 1.75, 41);
    g.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array([TREE.x, y, TREE.z, 1]), 4));
    g.setAttribute('aTurn', new THREE.InstancedBufferAttribute(new Float32Array([0]), 1));
    g.instanceCount = 1;
    this.valley.add(trunk, leafMesh(g, leafTexture(), 'HEART'));
  }

  private waterMesh() {
    const g = new THREE.PlaneGeometry(SIZE - CELL, SIZE - CELL, N - 1, N - 1).rotateX(-Math.PI / 2), y = this.field.terrainAt(TREE.x, TREE.z);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: U,
      vertexShader: COMMON + HAZE + `
        uniform sampler2D uWater; varying vec4 vW; varying vec3 vWp; varying vec2 vRun;
        vec4 cell(ivec2 c) { return texelFetch(uWater, clamp(c, ivec2(0), ivec2(${N - 1})), 0); }
        float level(ivec2 c, float here) { vec4 o = cell(c); return o.y + o.z >= .02 ? o.x : here; }
        void main() {
          ivec2 c = ivec2(floor((position.xz + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)}));
          vec4 w = cell(c); float y = w.x;
          if (w.y + w.z < .02) {
            float sum = 0., n = 0.;
            for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { vec4 o = cell(c + ivec2(i, j)); if (o.y + o.z >= .02) { sum += o.x; n += 1.; } }
            y = n > 0. ? min(sum / n, w.x + .1) : w.x - .6;
          }
          vec2 slope = vec2(level(c - ivec2(1, 0), y) - level(c + ivec2(1, 0), y), level(c - ivec2(0, 1), y) - level(c + ivec2(0, 1), y));
          vRun = slope / (length(slope) + .02) * min(w.w, 5.);
          vW = w; vWp = vec3(position.x, y, position.z); breathe(vWp - cameraPosition);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.);
        }`,
      fragmentShader: FRAG + HEAVEN + `
        varying vec4 vW, vAir; varying float vThick; varying vec3 vWp; varying vec2 vRun;
        const vec3 CROWN = vec3(${TREE.x.toFixed(2)}, ${(y + 11.4).toFixed(2)}, ${TREE.z.toFixed(2)});
        void main() {
          float d = vW.y, ice = smoothstep(.04, .2, vW.z);
          if (d + vW.z < .012) discard;
          vec2 p = vWp.xz; float t = uTime;
          vec4 L = texture2D(uLife, mapUv(p)), S = texture2D(uSeason, mapUv(p));
          float fast = clamp(vW.w * .13, 0., 1.), life = smoothstep(.2, .7, L.r), k = fract(t * .42);
          vec3 flat_ = normalize(cross(dFdy(vWp), dFdx(vWp))); if (flat_.y < 0.) flat_ = -flat_;
          vec4 big = texture2D(uWaves, p * .07 + t * vec2(.012, .02));
          vec4 run = mix(texture2D(uWaves, p * .2 - vRun * k * .3), texture2D(uWaves, p * .2 + .37 - vRun * fract(k + .5) * .3), abs(k * 2. - 1.));
          vec2 rip = ((big.rg - .5) * (1. - fast * .5) + (run.rg - .5) * (.55 + fast)) * 2.;
          if (L.a > .04) {
            vec2 q = p * 1.7, id = floor(q), e = fract(q) - .5; float r = hash1(id), age = fract(t * 1.3 + r * 7.), out_ = length(e + (vec2(hash1(id + 9.), hash1(id + 5.)) - .5) * .4);
            rip += normalize(e + 1e-4) * sin((out_ - age * .42) * 60.) * smoothstep(.07, .0, abs(out_ - age * .42)) * (1. - age) * L.a * 1.8;
          }
          vec3 n = normalize(flat_ + vec3(rip.x, 0., rip.y) * (mix(.2, .4, fast) + uStorm * .12) * (1. - ice * .85));
          vec3 v = normalize(cameraPosition - vWp), r = reflect(-v, n); r.y = abs(r.y) + .001;
          float fres = .025 + .975 * pow(1. - max(dot(n, v), 0.), 4.6);
          vec3 sky = airAt(r); vec4 cl = cloudAt(r, 1.5); sky = mix(sky, cl.rgb, cl.a);
          vec3 bank = PAL(uLeafLo, S, life) * (uKey * .5 + uAmb); float leafy = (run.a - .5) * 2.6 + (big.a - .5) * 1.4;
          sky = mix(bank, sky, smoothstep(.05, .17, r.y + leafy * .03));
          vec3 to = CROWN - vWp; float along_ = dot(to, r), miss = length((to - r * along_) * vec3(1., 1.55, 1.)), stem = length(to.xz - r.xz * dot(to.xz, r.xz) / max(dot(r.xz, r.xz), .001));
          if (along_ > 0.) {
            float high = r.y * dot(to.xz, r.xz) / max(dot(r.xz, r.xz), .001);
            sky = mix(sky, vec3(.24, .15, .2) * (uKey + uAmb), smoothstep(1., .7, stem + leafy * .1) * step(high, 10.) * .8);
            vec3 bloom_ = mix(vec3(.25, .24, .34), mix(vec3(.8, .4, .62), vec3(1., .74, .84), smoothstep(-.4, .5, leafy)), uWake);
            sky = mix(sky, bloom_ * (uKey * .8 + uAmb), smoothstep(6.8, 5.6, miss + leafy * .7) * (.3 + .6 * uWake));
          }
          vec2 q = p - v.xz / max(v.y, .25) * min(d, 1.6) * .3 + n.xz * d * .55;
          vec4 stone = texture2D(uRock, q * .21), dab = texture2D(uPaint, q * .11);
          vec3 bed = mix(vec3(.93, .8, .55), vec3(.5, .56, .56), smoothstep(.45, .62, stone.a * .6 + dab.r * .45)) * (.55 + .75 * stone.b);
          bed = mix(bed, vec3(.16, .42, .3), smoothstep(.55, .8, dab.g) * .5 * life);
          vec2 warp = (run.rg - .5) * .5 + (big.rg - .5) * 1.1; float away = distance(cameraPosition, vWp);
          float net = min(smoothstep(.36, .0, cracks(q * .78 + warp + t * vec2(.07, .04))), smoothstep(.36, .0, cracks(q * .97 + 3.7 - warp - t * vec2(.05, .075)))) * smoothstep(.3, .75, big.b + .12) * smoothstep(46., 10., away);
          vec3 deep = mix(vec3(.015, .2, .35), vec3(.03, .38, .45), exp(-d * .8)), gone = exp(-d * vec3(2.7, .78, .58));
          vec3 col = bed * gone * (uKey * .75 + uAmb * .85) + deep * (1. - gone) * (uKey * .62 + uAmb * .95);
          col += uKey * vec3(.8, 1., .84) * (net * net * 1.5 + net * .25) * exp(-d * .9) * smoothstep(.02, .3, d) * .75 * (1. - ice);
          col += uKey * vec3(.1, .5, .42) * pow(max(dot(-v, uSun) * .5 + .5, 0.), 3.) * smoothstep(.5, .8, big.a) * .3;
          col = mix(col, sky, clamp(fres * .94 + .05, 0., 1.));
          float gl = max(dot(r, uSun), 0.), chip = texture2D(uWaves, p * .83 + t * vec2(.09, -.07)).a * .6 + texture2D(uWaves, p * 2.3 - t * vec2(.13, .1)).a * .7;
          col += uSunCol * (smoothstep(.56, .7, pow(gl, 34.) * (.16 + chip * 1.25)) * 1.8 + pow(gl, 9.) * .12) * (1. - uStorm * .85);
          float lace = mix(run.b, big.b, .25), edge = .06 + .035 * sin(t * 1.3 + big.a * 9.);
          float foam = smoothstep(.04, .012, abs(d - edge)) * smoothstep(.3, .55, lace + .2) * .85 + smoothstep(.6, .72, fast * .62 + lace * .5) * smoothstep(.03, .2, d);
          col = mix(col, vec3(1.) * (uKey * .75 + uAmb * .9), clamp(foam, 0., .92) * (1. - ice));
          float a = clamp(d * 5. + .06 + foam, 0., 1.);
          if (ice > 0.) {
            float split = cracks(p * .75), crack = smoothstep(.14, .02, split), plate = texture2D(uPaint, p * .09).r, under = smoothstep(.2, .02, cracks(p * .75 - v.xz * .22));
            vec3 frost = mix(vec3(.3, .62, .9), vec3(.86, .95, 1.), smoothstep(.35, .6, plate) * .65 + crack * .6 + under * .22) * (uKey * .8 + uAmb * .9) + sky * fres * .7 + uSunCol * smoothstep(.4, .6, pow(gl, 40.) * (.5 + chip)) * .9;
            col = mix(col, frost, ice); a = mix(a, .96, ice);
          }
          col += frontGlow(p) * .5 + glows(vWp, n) * .35;
          gl_FragColor = vec4(mix(col, vAir.rgb, vThick), a);
        }`,
    });
    const K = N / POND, f = this.field;
    for (let b = 0; b < K; b++)
      for (let a = 0; a < K; a++) {
        const geo = new THREE.BufferGeometry(), idx: number[] = [], box = new THREE.Box3(), v = new THREE.Vector3();
        geo.setAttribute('position', g.attributes.position);
        for (let j = b * POND; j < Math.min(N - 1, (b + 1) * POND); j++)
          for (let i = a * POND; i < Math.min(N - 1, (a + 1) * POND); i++) {
            const o = j * N + i;
            idx.push(o, o + N, o + 1, o + N, o + N + 1, o + 1);
            box.expandByPoint(v.set(f.cx(i), f.bed[o], f.cx(j)));
          }
        geo.setIndex(idx);
        box.max.addScalar(CELL).y += 5;
        geo.boundingBox = box;
        geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        const mesh = new THREE.Mesh(geo, m);
        mesh.renderOrder = 1;
        this.ponds.push(mesh);
      }
    return this.ponds;
  }

  private gale() {
    const g = new THREE.InstancedBufferGeometry(), r = rng(29), homes: number[] = [];
    const drop = (x: number, y: number, z: number, wide: number, tall: number, n: number, heart: number) => { for (let i = 0; i < n; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * wide; homes.push(x + Math.cos(a) * d, y + (r() - 0.4) * tall, z + Math.sin(a) * d, r() * 0.999 + heart); } };
    for (const s of this.crowns) drop(s.x, s.y, s.z, s.r * 0.46, s.r * 0.6, 13, 0);
    drop(TREE.x, this.field.terrainAt(TREE.x, TREE.z) + 11.5, TREE.z, 6.2, 5, 520, 1);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(new Float32Array(homes), 4));
    g.instanceCount = homes.length / 4;
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: U,
      vertexShader: COMMON + HAZE + `
        attribute vec4 aHome; varying vec2 vQ; varying vec3 vC;
        void main() {
          float k = fract(aHome.w), heart = floor(aHome.w); vec2 to = vec2(${GIANT_AT[0].toFixed(1)}, ${GIANT_AT[1].toFixed(1)}) - aHome.xz; float far = length(to), s = uGale - max(far - 20., 0.) / ${GALE.toFixed(1)} - k * (2.4 + heart * 2.);
          vec3 p = aHome.xyz; vec4 S = texture2D(uSeason, mapUv(p.xz)); vec2 wind = to / far;
          float swept = s < 2. ? 1.9 * s * s : 7.6 + 7.6 * (s - 2.), a = s * (2.6 + k * 3.) + k * 40., b = s * (1.9 + k * 2.) + k * 17.;
          p.xz += wind * swept * (.6 + k * .7) + vec2(sin(s * 2.1 + k * 40.), cos(s * 1.7 + k * 31.)) * min(s, 1.6);
          p.y += (step(.55, k) * 1.5 - 1.15) * min(s, 6.) + sin(s * 1.6 + k * 23.) * min(s, 2.) * .7;
          p.y = max(p.y, hAt(p.xz) + .1 + .25 * abs(sin(s * 4. + k * 9.)));
          vec3 u = vec3(cos(a), sin(b) * .5, sin(a)), v = normalize(cross(u, vec3(sin(b), cos(b), .3)));
          float size = (.3 + .26 * k) * (1. + clamp(length(p - cameraPosition) / 34., 0., 1.6)) * smoothstep(0., .3, s) * smoothstep(9.5 + k * 3., 8.5 + k * 3., s);
          vec3 leaf = mix(PAL(uLeaf, S, 1.), vec3(1., .56, .72), heart), dry = mix(vec3(.56, .3, .16), vec3(.4, .3, .36), k);
          vC = mix(leaf, dry, smoothstep(1.6, 6.5, s) * .7) * (.25 + uKey * (.35 + .65 * abs(dot(cross(u, v), uSun))) + uAmb) + vec3(.4, .3, .6) * uFlash * .4;
          vQ = position.xy * 2.; p += (u * position.x * .62 + v * position.y) * size; breathe(p - cameraPosition); vC = mix(vC, vAir.rgb, vThick);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { if (abs(vQ.x) > 1. - vQ.y * vQ.y) discard; gl_FragColor = vec4(vC * (abs(vQ.x) < .09 ? 1.25 : .9 + .15 * vQ.y), 1.); }',
    });
    const mesh = (this.leaves = new THREE.Mesh(g, m));
    mesh.frustumCulled = false;
    return mesh;
  }

  private air() {
    const g = (this.motes = new THREE.InstancedBufferGeometry()), n = 4200, r = rng(3);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => r()), 4));
    g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: U,
      vertexShader: COMMON + `
        attribute vec4 aSeed; varying vec2 vQ; varying vec4 vC; varying float vSoft;
        void main() {
          const vec3 B = vec3(46., 20., 46.);
          vec3 c = cameraPosition;
          vec2 xz = aSeed.xz * B.xz + uBlow * (.6 + aSeed.w * .7); xz += B.xz * floor((c.xz - xz) / B.xz + .5);
          vec4 s = texture2D(uSeason, mapUv(xz)), l = texture2D(uLife, mapUv(xz));
          float life = smoothstep(.3, .7, l.r), k = aSeed.w, t = uTime;
          bool rain = l.a > .3, snow = s.z > .5 && life > .5, petal = s.x > .5 && life > .5, ember = s.w > .5 && life > .5;
          float fall = rain ? 21. : snow ? 1.5 + k : petal ? .9 + k * .5 : ember ? -1.4 - k * 1.8 : life > .5 ? .12 : -.35 - k * .3;
          float y = aSeed.y * B.y - t * fall; y += B.y * floor((c.y - y) / B.y + .5);
          vec3 p = vec3(xz.x, y, xz.y);
          if (!rain) p.xz += vec2(sin(t * .7 + k * 40.), cos(t * .5 + k * 30.)) * (petal ? 1.3 : .7);
          float size = rain ? 1. : snow ? .05 + .06 * k : petal ? .13 : ember ? (k > .5 ? .06 : 0.) : life > .5 ? (k > .82 ? .07 : 0.) : (k > .45 ? .05 : 0.);
          vec2 q = position.xy; float a = t * (1. + k * 2.) + k * 20.;
          if (petal) { q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.y *= .35 + .65 * abs(sin(a * .7)); }
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          p += rain ? right * q.x * .018 + vec3(.05, 1., .03) * q.y * .85 : (right * q.x + up * q.y) * size;
          float glow = .5 + .5 * sin(t * 2. + k * 50.);
          vC = rain ? vec4(mix(uHorizon, vec3(.8, .9, 1.), .5), .34) : snow ? vec4(vec3(1.05) * (1. - .45 * uNight), .9) : petal ? vec4(vec3(1., .4, .6) * (1. - .4 * uNight), .95)
            : ember ? vec4(vec3(2.2, 1.05, .25), .9 * glow) : life > .5 ? vec4(vec3(1.6, 1.25, .45) * (1. + 2. * uNight), .7 * glow) : vec4(.32, .28, .42, .6);
          vSoft = rain ? 0. : petal ? -1. : 1.; vQ = position.xy * 2.;
          if (p.y < hAt(xz) - .1) p.y = -99.;
          vec4 mv = viewMatrix * vec4(p, 1.);
          vC.a *= smoothstep(1., 3.5, -mv.z) * smoothstep(23., 15., length(xz - c.xz));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying vec2 vQ; varying vec4 vC; varying float vSoft; void main(){ float d = length(vQ); if (vSoft < 0. ? abs(vQ.x) > (1. - vQ.y * vQ.y) * .62 : d > 1.) discard; gl_FragColor = vec4(vC.rgb * (vSoft < 0. ? .82 + .3 * vQ.y : 1.), vC.a * mix(1., 1. - d * d, max(vSoft, 0.))); }',
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  }

  setTime(t: number, storm = 0) {
    let i = 0;
    while (i < SKY.length - 2 && t > SKY[i + 1].t) i++;
    const a = SKY[i], b = SKY[i + 1], k = THREE.MathUtils.clamp((t - a.t) / (b.t - a.t), 0, 1);
    for (const [name, key] of BANDS) U[name].value.lerpColors(a[key], b[key], k);
    U.uNight.value = smooth(0.66, 0.96, t);
    U.uStorm.value = storm;
    U.uAloft.value = U.uEclipse.value = 0;
    const aim = (v: THREE.Vector3, az: number, el: number) => v.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const sunEl = 0.46 - 0.66 * t, moonEl = -0.3 + 0.95 * smooth(0.3, 1, t);
    aim(U.uSunDir.value, -2.45 + t * 0.35, sunEl);
    aim(U.uMoonDir.value, -0.8 + t * 0.25, moonEl);
    const tint = U.uSunTint.value.lerpColors(a.sun, b.sun, k);
    const sun = lerp(a.power, b.power, k) * smooth(-0.05, 0.1, sunEl), moon = 0.54 * smooth(0.02, 0.3, moonEl) * smooth(0.6, 0.9, t);
    const hue = moon > sun ? MOON : tint, flash = U.uFlash.value;
    let power = Math.abs(sun - moon), fill = lerp(a.fill, b.fill, k);
    U.uSun.value.copy(moon > sun ? U.uMoonDir.value : U.uSunDir.value);
    U.uSunCol.value.copy(hue).multiplyScalar(Math.min(1, power * 1.4));
    const key = U.uKey.value.copy(hue), amb = U.uAmb.value;
    tint.multiplyScalar(smooth(-0.2, -0.02, sunEl));
    if (storm > 0) {
      for (const [name, c] of BANDS) U[name].value.lerp(STORM[c], storm);
      U.uSunCol.value.lerp(STORM.sun, storm);
      key.lerp(STORM.sun, storm);
      tint.multiplyScalar(1 - storm * 0.8);
      power = lerp(power, 0.5, storm);
    }
    fill += flash * 0.7;
    U.uBounce.value.copy(amb).lerp(U.uHorizon.value, 0.4).multiplyScalar(fill * 0.8);
    this.sunLight.intensity = 1;
    key.multiplyScalar(power);
    amb.multiplyScalar(fill);
  }

  setDawn(k: number) {
    const i = k < 0.5 ? 0 : 1, a = DAWN[i], b = DAWN[i + 1], f = THREE.MathUtils.clamp((k - a.t) / 0.5, 0, 1), fill = lerp(a.fill, b.fill, f) + U.uFlash.value * 0.7;
    for (const [name, key] of BANDS) U[name].value.lerpColors(a[key], b[key], f);
    U.uAloft.value = 1;
    U.uEclipse.value = 1 - smooth(0.02, 0.98, k);
    U.uNight.value = 0.85 * (1 - smooth(0.15, 0.65, k));
    U.uStorm.value = 0;
    U.uSunDir.value.set(0.16, 0.36, -0.92).normalize();
    U.uMoonDir.value.set(0, -1, 0);
    U.uSun.value.copy(U.uSunDir.value);
    U.uSunTint.value.lerpColors(a.sun, b.sun, f);
    const power = lerp(a.power, b.power, f);
    U.uSunCol.value.copy(U.uSunTint.value).multiplyScalar(Math.min(1, power * 1.1));
    U.uKey.value.copy(U.uSunTint.value).multiplyScalar(power);
    U.uAmb.value.multiplyScalar(fill);
    U.uBounce.value.copy(U.uCloudMid.value).multiplyScalar(0.62);
  }

  setDetail(dense: number, reach: number, fineGround: boolean) {
    for (const s of this.slabs) s.geo.setIndex(s.index[+fineGround]);
    this.uDense.value = dense;
    this.uReach.value = reach;
    this.motes.instanceCount = Math.round(4200 * Math.min(1, 0.35 + dense * 0.65));
  }

  update(dt: number, player: THREE.Vector3, look: THREE.Vector3, camera: THREE.Camera) {
    U.uTime.value += dt;
    U.uPlayer.value.copy(player);
    U.uBlow.value.x -= dt * U.uStorm.value * 4.6;
    U.uBlow.value.y -= dt * U.uStorm.value * 9.4;
    this.leaves.visible = U.uGale.value > 0 && U.uGale.value < 20;
    if (this.valley.visible) this.layGrass(player);
    camera.updateMatrixWorld();
    if (camera instanceof THREE.PerspectiveCamera) {
      const tall = 2 * Math.tan((camera.fov * Math.PI) / 360);
      U.uPixel.value = tall / this.rows;
      U.uLine.value = tall / Math.min(this.rows, 1000);
    }
    this.view.setFromProjectionMatrix(this.viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const views = [this.view, this.sunLight.shadow.getFrustum()];
    if (this.valley.visible) for (const h of this.herds) h.cull(views, this.field, camera.position);
    const { sunLight: s } = this;
    const tx = Math.round((player.x + look.x * 22) / 2) * 2, tz = Math.round((player.z + look.z * 22) / 2) * 2;
    s.target.position.set(tx, this.valley.visible ? 4 : player.y, tz);
    s.position.copy(U.uSun.value).multiplyScalar(130).add(s.target.position);
    if (U.uSun.value.y < 0.2) s.position.y += 130 * (0.2 - U.uSun.value.y);

    this.skipped += dt;
    if (this.beat++ % 2 || !this.valley.visible) return;
    const f = this.field, sb = this.season.image.data as Uint8Array, lb = this.life.image.data as Uint8Array, wb = this.water.image.data as unknown as Float32Array;
    const past = this.skipped, { rain, pondWet } = this, K = N / POND;
    this.skipped = 0;
    for (const c of f.rains) {
      const j0 = Math.max(0, Math.floor((c.z - c.r + HALF) / CELL)), j1 = Math.min(N - 1, Math.ceil((c.z + c.r + HALF) / CELL));
      const i0 = Math.max(0, Math.floor((c.x - c.r + HALF) / CELL)), i1 = Math.min(N - 1, Math.ceil((c.x + c.r + HALF) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++)
        if (Math.hypot(f.cx(i) - c.x, f.cx(j) - c.z) < c.r) rain[j * N + i] = Math.min(1, rain[j * N + i] + past * 3.8);
    }
    pondWet.fill(0);
    for (let k = 0, o = 0; k < N * N; k++, o += 4) {
      const d = f.depth[k], ice = f.ice[k];
      if (rain[k] > 0) rain[k] = Math.max(0, rain[k] - past * 0.8);
      lb[o] = f.life[k] * 255;
      lb[o + 1] = Math.min(255, d * 64);
      lb[o + 2] = this.bedMask[k];
      lb[o + 3] = rain[k] * 255;
      wb[o] = f.bed[k] + ice + d;
      wb[o + 1] = d;
      wb[o + 2] = ice;
      wb[o + 3] = f.speed[k];
      if (d + ice >= 0.012) {
        const i = k % N, j = (k / N) | 0, a = (i / POND) | 0, b = (j / POND) | 0, a0 = (Math.max(0, i - 1) / POND) | 0, b0 = (Math.max(0, j - 1) / POND) | 0;
        pondWet[b * K + a] = pondWet[b * K + a0] = pondWet[b0 * K + a] = pondWet[b0 * K + a0] = 1;
      }
    }
    this.ponds.forEach((m, i) => { m.visible = pondWet[i] > 0; });
    this.life.needsUpdate = this.water.needsUpdate = true;
    if (!f.painted) return;
    f.painted = false;
    for (let k = 0; k < N * N * 4; k++) sb[k] = f.season[k] * 255;
    this.season.needsUpdate = true;
  }
}
