import * as THREE from 'three';
import { CELL, HALF, HN, N, SIZE } from './field';

const hex = (...c: number[]) => ({ value: c.map((v) => new THREE.Color(v)) });

export const U = {
  uSeason: { value: null as THREE.Texture | null },
  uLife: { value: null as THREE.Texture | null },
  uHeight: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
  uPaint: { value: null as THREE.Texture | null },
  uLand: { value: null as THREE.Texture | null },
  uClouds: { value: null as THREE.Texture | null },
  uPuffs: { value: null as THREE.Texture | null },
  uRock: { value: null as THREE.Texture | null },
  uBark: { value: null as THREE.Texture | null },
  uWaves: { value: null as THREE.Texture | null },
  uWater: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  uPlayer: { value: new THREE.Vector3() },
  uFronts: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) },
  uFrontCol: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunTint: { value: new THREE.Color() },
  uStorm: { value: 0 },
  uAloft: { value: 0 },
  uEclipse: { value: 0 },
  uGale: { value: 0 },
  uBlow: { value: new THREE.Vector2() },
  uSunCol: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() },
  uMid: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() },
  uCloudMid: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
  uKey: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() },
  uBounce: { value: new THREE.Color() },
  uLamp: { value: new THREE.Vector4() },
  uLampCol: { value: new THREE.Color() },
  uSpark: { value: new THREE.Vector4() },
  uSparkCol: { value: new THREE.Color() },
  uPixel: { value: 0.001 },
  uLine: { value: 0.001 },
  uNight: { value: 0 },
  uWake: { value: 0 },
  uFill: { value: 0 },
  uFlash: { value: 0 },
  uGround: hex(0x74bd4a, 0x3a9d58, 0xe3edfc, 0xdba945, 0x58a245, 0x857c9c),
  uBase: hex(0x358f3c, 0x16764c, 0x9cb8e6, 0xb5741f, 0x2a7a40, 0x5f5879),
  uTip: hex(0xcdf06c, 0x8fe676, 0xffffff, 0xffe384, 0xa0de62, 0xb3a9c8),
  uLeafHi: hex(0xffe9f1, 0x9df07c, 0xffffff, 0xffe27a, 0xcdf06c, 0x9d96b2),
  uLeaf: hex(0xffa6ca, 0x33b469, 0xd3e4fb, 0xffa030, 0x5fb948, 0x7c7592),
  uLeafLo: hex(0xdf79b0, 0x116b60, 0x86a5e2, 0xc04f22, 0x1d6c55, 0x57506e),
};

export const COMMON = `
uniform sampler2D uSeason, uLife, uHeight, uNoise, uClouds, uPaint, uLand;
uniform float uTime, uNight, uWake, uFill, uFlash, uStorm, uPixel, uLine, uAloft, uEclipse, uGale;
uniform vec2 uBlow;
uniform vec3 uPlayer, uSun, uSunCol, uZenith, uMid, uHorizon, uSunDir, uMoonDir, uSunTint, uCloudLit, uCloudMid, uCloudShade, uKey, uAmb, uBounce, uLampCol, uSparkCol;
uniform vec4 uLamp, uSpark;
uniform vec4 uFronts[4];
uniform vec3 uFrontCol[4];
uniform vec3 uGround[6], uBase[6], uTip[6], uLeaf[6], uLeafHi[6], uLeafLo[6];
#define PAL(p, s, l) mix(p[5], p[0]*s.x + p[1]*s.y + p[2]*s.z + p[3]*s.w + p[4]*max(0., 1. - s.x - s.y - s.z - s.w), l)
vec2 mapUv(vec2 p) { return p / ${SIZE.toFixed(1)} + .5; }
vec4 landAt(vec2 p) { return texture2D(uHeight, (mapUv(p) * ${(HN - 1).toFixed(1)} + .5) / ${HN.toFixed(1)}); }
float hAt(vec2 p) { return landAt(p).r; }
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vfbm(vec2 p) { return texture2D(uNoise, p / 16.).r; }
float vnoise(vec2 p) { return texture2D(uNoise, p / 16.).g; }
float cracks(vec2 p) { return texture2D(uNoise, p / 16.).b; }
vec3 airAt(vec3 d) {
  float h = max(d.y, 0.), s = max(dot(d, uSunDir), 0.);
  vec3 c = mix(mix(uHorizon, uMid, smoothstep(.0, .24, h)), uZenith, smoothstep(.1, .78, h));
  return c + uSunTint * (s * s * s * .1 + pow(s, 24.) * .22) * (1. - .6 * h);
}
float openSun(vec2 p) { return mix(1., smoothstep(.62, .48, textureLod(uNoise, p * .0051 + uTime * vec2(.0031, .0017), 2.).r), .72 * (1. - uNight) * (1. - uStorm) * (1. - uAloft)); }
float clump(vec4 paint, vec4 cloud) { return clamp(.5 + (cloud.r - .5) * 1.5 + (paint.r - .5) * .5 + (paint.g - .5) * .24, 0., 1.); }
vec3 turf(float k, vec4 s, float life) { return mix(mix(PAL(uBase, s, life), PAL(uGround, s, life), smoothstep(.2, .5, k)), PAL(uTip, s, life), smoothstep(.52, .88, k) * .7); }
vec3 frontGlow(vec2 p) {
  vec3 c = vec3(0.);
  if (uFronts[0].w + uFronts[1].w + uFronts[2].w + uFronts[3].w > 0.) {
    float ragged = (textureLod(uNoise, p * .9 / 16., 0.).g - .5) * 1.6;
    for (int i = 0; i < 4; i++) {
      float d = length(p - uFronts[i].xy) - uFronts[i].z + ragged;
      c += uFrontCol[i] * uFronts[i].w * exp(-d * d * (d > 0. ? 6. : .7));
    }
  }
  return c;
}
`;

export const TOP = `uniform sampler2D uWater; float topAt(vec2 p) { vec4 s = texelFetch(uWater, clamp(ivec2((p + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)}), ivec2(0), ivec2(${N - 1})), 0); return max(hAt(p), s.y + s.z > .05 ? s.x : -99.); }`;

export const STRIP = { low: 0.05, tall: 1.15 };

export const HEAVEN = `
vec4 cloudAt(vec3 d, float blur) {
  float el = asin(clamp(d.y, -1., 1.)), v = (el + ${STRIP.low}) / ${STRIP.tall};
  if (v < 0. || v > 1.) return vec4(0.);
  vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + .5 + uTime * .00025, v);
  vec4 nz = textureLod(uNoise, uv * vec2(30., 5.5) + uTime * vec2(.0011, -.0017), blur);
  uv += (nz.rg - .5) * vec2(.0016, .0062);
  vec4 t = textureLod(uClouds, uv, max(0., log2(uPixel * 652.)) + blur);
  float soft = mix(.3, .07, smoothstep(.1, .5, t.b)), cover = smoothstep(.5 - soft, .5 + soft, t.a + (nz.a - .5) * .3 + uStorm * .25);
  if (cover <= .002) return vec4(0.);
  vec3 E = normalize(vec3(-d.z, 0., d.x) + 1e-5), N = cross(E, d), n = vec3(t.rg * 2. - 1., 0.);
  n.z = sqrt(max(0., 1. - dot(n.xy, n.xy)));
  float near = max(dot(d, uSun), 0.), nl = dot(n, vec3(dot(uSun, E), dot(uSun, N), -dot(uSun, d) * .8)) + (nz.a - .5) * .3 - max(0., -dot(uSun, d)) * .5;
  vec3 c = mix(uCloudShade, uCloudMid, smoothstep(-.62, .1, nl + (t.b - .55) * .7));
  c = mix(c, uCloudLit, smoothstep(.06, .4, nl + (t.b - .5) * .2));
  c += uSunTint * smoothstep(.98, .5, t.a) * (pow(near, 5.) * .55 + pow(near, 40.) * 1.2) * (1. - uStorm);
  return vec4(mix(c, airAt(d), smoothstep(.3, .0, el) * .5 + .05), cover);
}
`;

const HEAPED = 'varying vec2 vQ, vSpin; varying vec3 vN, vP, vR, vT; varying float vSeed; varying vec4 vBack;';
export const HEAP_V = HEAPED + `
void heapAt(vec3 p, vec3 out_, float size, float which, float s, float air) {
  vN = out_; vSeed = s; vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vT = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float a = s * 6.283 + sin(uTime * .16 + s * 30.) * .22; vSpin = vec2(cos(a), sin(a));
  vec2 q = position.xy; vQ = (vec2(mod(which, 2.), floor(which * .5)) + q + .5) * .5;
  vP = p + (vR * (q.x * vSpin.x - q.y * vSpin.y) + vT * (q.x * vSpin.y + q.y * vSpin.x)) * size;
  vec3 off = vP - cameraPosition; float f = length(off) * air; vBack = vec4(airAt(normalize(vec3(off.x, max(off.y, 0.) * .3 + 1., off.z))), 1. - exp(-f * f));
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}
`;
export const HEAP = 'uniform sampler2D uPuffs;' + HEAPED + `
struct Heap { vec3 n; float light, thin, body, alpha; };
Heap heap(float gone) {
  vec4 nz = texture2D(uNoise, vQ * 2.3 + vSeed * 7. + uTime * vec2(.011, -.017)), t = texture2D(uPuffs, vQ + (nz.rg - .5) * .026);
  float cover = t.a + (nz.a - .5) * .26 - gone * (.7 + .8 * nz.r), w = fwidth(cover) + .02; if (cover < .5 - w) discard;
  vec2 b = t.rg * 2. - 1.; b = vec2(b.x * vSpin.x - b.y * vSpin.y, b.x * vSpin.y + b.y * vSpin.x);
  vec3 n = normalize(normalize(vR * b.x + vT * b.y + cross(vR, vT) * sqrt(max(0., 1. - dot(b, b)))) * 1.2 + vN * .6);
  return Heap(n, dot(n, uSun) * .75 + n.y * .42 + (nz.a - .5) * .25 - .12, smoothstep(.8, .5, cover), t.b, clamp((cover - .5) / w + .5, 0., 1.));
}
`;

export const FRAG = COMMON + `
uniform sampler2D uRock, uBark, uWaves;
vec4 rockAt(vec3 p, vec3 dx, vec3 dy, float size, float bump, inout vec3 n) {
  vec3 w = pow(abs(n), vec3(5.)); w /= w.x + w.y + w.z;
  p /= size;
  float lod = .25 * log2(max(dot(dx, dx) * dot(dy, dy), 1e-20)) + log2(1024. / size) - .4;
  vec4 x = w.x > .03 ? textureLod(uRock, p.zy, lod) : vec4(.5), y = w.y > .03 ? textureLod(uRock, p.xz, lod) : vec4(.5), z = w.z > .03 ? textureLod(uRock, p.xy, lod) : vec4(.5);
  vec2 a = (x.rg * 2. - 1.) * w.x, b = (y.rg * 2. - 1.) * w.y, c = (z.rg * 2. - 1.) * w.z;
  n = normalize(n + vec3(b.x + c.x, a.y + c.y, a.x + b.y) * bump);
  return x * w.x + y * w.y + z * w.z;
}
vec3 tilt(vec3 n, vec3 p, vec2 uv, vec2 slope) {
  vec3 a = cross(dFdy(p), n), b = cross(n, dFdx(p)); vec2 s = dFdx(uv), t = dFdy(uv);
  vec3 u = a * s.x + b * t.x, v = a * s.y + b * t.y;
  return normalize(n + (u * slope.x + v * slope.y) * inversesqrt(max(dot(u, u), dot(v, v)) + 1e-12));
}
float toonShift = 0., toonEdge = .1;
#define ROLLING clamp(uSun.y, .07, .46)
vec3 glows(vec3 at, vec3 n) {
  vec3 q = uLamp.xyz - at, k = uSpark.xyz - at; float d = length(q), e = length(k);
  return uLampCol * uLamp.w * (exp(-d * .7) + smoothstep(5.2, 3.2, d) * .07) * smoothstep(-.5, .5, dot(n, q / d)) + uSparkCol * uSpark.w * exp(-e * .2) * smoothstep(-.6, .4, dot(n, k / e));
}
vec3 painted(vec3 base, vec3 n, vec3 at, float sun) {
  float nl = dot(n, uSun) + toonShift, k = (smoothstep(0., toonEdge, nl) * .76 + smoothstep(.36, .5, nl) * .24) * sun;
  float turning = smoothstep(-.12, .02, nl) * smoothstep(.16, .04, nl) * sun;
  return base * (uKey * (k + turning * vec3(.16, .02, -.02)) + mix(uBounce, uAmb, n.y * .5 + .5) + glows(at, n));
}
`;

const INK_SHADOW = `@
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
float inkShadow(sampler2DShadow map, vec2 size, float bias, vec4 c) {
  c.xyz /= c.w; c.z += bias;
  vec2 e = abs(c.xy * 2. - 1.); float rim = max(e.x, e.y);
  if (rim > 1. || c.z > 1.) return vAir.w;
  vec2 o = 1.2 / size;
  float s = texture(map, c.xyz) * .4 + .15 * (texture(map, c.xyz + vec3(o.x, o.y * .4, 0.)) + texture(map, c.xyz - vec3(o.x, o.y * .4, 0.)) + texture(map, c.xyz + vec3(o.x * .4, -o.y, 0.)) + texture(map, c.xyz - vec3(o.x * .4, -o.y, 0.)));
  return max(smoothstep(.22, .72, s), smoothstep(.86, 1., rim)) * vAir.w;
}
#endif`;

export const SUNLIGHT = `
float sun = vAir.w;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  if (receiveShadow) sun = inkShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, vDirectionalShadowCoord[0]);
#endif
vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz), eyeTo = -(vec4(vViewPosition, 0.) * viewMatrix).xyz;
`;
export const CEL_HEAD = `
varying vec2 vK, vPage; varying vec3 vRest;
vec3 burn = vec3(.6, .56, .84), own = vec3(0.); float gloss = 0., shift = 0., rimmed = 1.;
float line(float x, float at, float w) { float e = fwidth(x) * .75 + 1e-4; return smoothstep(w + e, w - e, abs(x - at)); }
`;
export const CEL = SUNLIGHT + `
  vec3 eye = -normalize(eyeTo), at = cameraPosition + eyeTo, fill = mix(uBounce, uAmb, wn.y * .5 + .5);
  float raw = dot(wn, uSun), nl = raw + shift, k = smoothstep(-.02, .035, nl) * sun, turning = smoothstep(-.1, -.01, nl) * smoothstep(.1, .02, nl) * sun;
  vec3 c = mix(base * burn * (uKey * .24 + fill * 1.22), base * (uKey + fill), k);
  c += base * uKey * turning * vec3(.2, .02, .0);
  float edge = 1. - max(dot(wn, eye), 0.);
  if (gloss > 1.5) { vec3 R = reflect(-eye, wn); float m = dot(R, uSun) * .5 + R.y * .35; c = c * mix(.62, 1.1, smoothstep(-.2, -.1, m)) + vec3(1., .86, .5) * (uKey * .8 + uAmb) * smoothstep(.52, .58, m); }
  else c += gloss * (uKey * .32 * (.35 + .65 * k) + uAmb * .3) * vec3(.8, .82, 1.);
  float rim = smoothstep(.6, .7, edge) * smoothstep(-.25, .3, raw) * rimmed;
  c += rim * (uKey * .42 * vAir.w + uMid * .16) + smoothstep(.62, .78, edge) * uAmb * base * .5;
  c += base * glows(at, wn);
  reflectedLight.directDiffuse = c; totalEmissiveRadiance += own;`;
const LIGHT = SUNLIGHT + 'reflectedLight.directDiffuse = painted(diffuseColor.rgb, wn, cameraPosition + eyeTo, sun);';

export const HAZE = `
varying vec4 vAir; varying float vThick;
void breathe(vec3 off) {
  vec3 at = cameraPosition + off; float far = length(off), k = far * mix(.0047, .0019, uAloft) * (1. + .4 * exp(-max(at.y - 1., 0.) * .16));
  vec3 toward = off / max(far, .001); toward.y = max(toward.y, 0.) * .6 + .015;
  vAir = vec4(airAt(normalize(toward)), openSun(at.xz)); vThick = 1. - exp(-k * k);
}
`;
const HAZE_F = 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vAir.rgb, vThick);';

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };
type Chunks = Record<string, string>;

export function patch<T extends THREE.Material>(
  material: T,
  key: string,
  opt: { vHead?: string; fHead?: string; v?: Chunks; f?: Chunks; uniforms?: Record<string, THREE.IUniform> } = {},
): T {
  const lit = material instanceof THREE.MeshLambertMaterial, air = 'varying vec4 vAir; varying float vThick;\n';
  const v = lit ? { project_vertex: '@\nbreathe((vec4(mvPosition.xyz, 0.) * viewMatrix).xyz);', ...opt.v } : opt.v;
  const f = lit ? { shadowmap_pars_fragment: INK_SHADOW, lights_lambert_fragment: '', lights_fragment_begin: LIGHT, lights_fragment_maps: '', lights_fragment_end: '', ...(material.fog && { fog_fragment: HAZE_F }), ...opt.f } : opt.f;
  material.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, U, opt.uniforms);
    const apply = (src: string, map: Chunks = {}) =>
      Object.entries(map).reduce((s, [chunk, code]) => s.replace(`#include <${chunk}>`, () => code.replace('@', `#include <${chunk}>`)), src);
    shader.vertexShader = COMMON + (lit ? HAZE : '') + (opt.vHead ?? '') + '\n' + apply(shader.vertexShader, v);
    shader.fragmentShader = FRAG + (lit ? air : '') + (opt.fHead ?? '') + '\n' + apply(shader.fragmentShader, f);
  };
  material.customProgramCacheKey = () => key + lit;
  return material;
}

export const INKED = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

export const FLAT_CARD_NORMAL = 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;';

export const contour = (uniforms: Record<string, THREE.IUniform> = {}, head = '', move = '', hue = 'color', wide = 1, most = 0.006 * wide) => new THREE.ShaderMaterial({
  side: THREE.BackSide, vertexColors: true, uniforms: { ...U, ...uniforms },
  vertexShader: COMMON + HAZE + head + `
varying vec3 vInk;
#include <skinning_pars_vertex>
void main() {
  vec3 transformed = position, objectNormal = normal;
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  ${move}
  vec4 mv = modelViewMatrix * vec4(transformed, 1.);
  mv.xyz += normalize(normalMatrix * objectNormal) * clamp(-mv.z * uLine * 1.5, .0012, ${most.toFixed(4)}) * ${wide.toFixed(2)};
  gl_Position = projectionMatrix * mv;
  breathe((vec4(mv.xyz, 0.) * viewMatrix).xyz);
  vec3 c = ${hue}; vInk = (c * c * .5 + c * .08) * (uAmb + uKey * .4) + vec3(.012, .006, .022);
}`,
  fragmentShader: 'varying vec3 vInk; varying vec4 vAir; varying float vThick; void main() { gl_FragColor = vec4(mix(vInk, vAir.rgb, vThick), 1.); }',
});
