import * as THREE from 'three';
import { rng, SIZE } from './field';
import { COMMON, STRIP } from './glsl';

const HEAD = `
varying vec2 vUv;
vec2 h2(vec2 p, vec2 per) { p = mod(p, per); vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973) + .013); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h2(i, per).x, h2(i + vec2(1, 0), per).x, f.x), mix(h2(i + vec2(0, 1), per).x, h2(i + vec2(1, 1), per).x, f.x), f.y);
}
float fb(vec2 p, vec2 per, int o) { float s = 0., a = .5, n = 0.; for (int i = 0; i < o; i++) { s += a * vn(p, per); n += a; p = p * 2. + 5.; per *= 2.; a *= .52; } return s / n; }
vec3 wo(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p); vec3 r = vec3(9., 9., 0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), h = h2(i + g, per); float d = length(g + h - f);
    if (d < r.x) r = vec3(d, r.x, fract(h.x * 7.3 + h.y * 3.1)); else if (d < r.y) r.y = d;
  }
  return r;
}
vec2 dabs(vec2 u, float n, float lean) {
  vec2 p = u * n, i = floor(p), per = vec2(n), out_ = vec2(.5, 0.); float best = -1.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = i + vec2(x, y), h = h2(g, per), k = h2(g + vec2(31., 17.), per);
    float a = lean * (vn((g + h) * 4. / n, vec2(4.)) * 6.283) + (k.x - .5) * 1.7, c = cos(a), s = sin(a), order = fract(h.x * 17.3 + k.y * 5.1);
    if (order < best) continue;
    vec2 q = p - g - h; q = vec2(c * q.x + s * q.y, c * q.y - s * q.x);
    float hair = vn(vec2(q.x * 1.3, q.y * 11.) + h * 40., vec2(64.)) - .5, d = max(abs(q.x) / (.92 + .5 * k.y) + hair * .5, abs(q.y) / (.38 + .2 * h.y) + hair * .22);
    if (d > 1.) continue;
    best = order; out_ = vec2(fract(h.x * 7.7 + k.y * 3.3) + q.x * .13 + hair * .22, smoothstep(.72, 1., d));
  }
  return clamp(out_, 0., 1.);
}
`;

const NOISE = 'vec4 surf(vec2 u) { vec3 w = wo(u * 16., vec2(16.)); return vec4(fb(u * 16., vec2(16.), 5), vn(u * 16. + 3., vec2(16.)), min(1., (w.y - w.x) * 2.), fb(u * 64., vec2(64.), 3)); }';

const PAINT = 'vec4 surf(vec2 u) { return vec4(dabs(u, 8., 1.).x, dabs(u + .37, 21., 1.).x, dabs(u + .71, 52., 1.).x, fb(vec2(u.x * 9., u.y * 90.), vec2(9., 90.), 3)); }';

const ROCK = `vec4 surf(vec2 u) {
  vec2 q = u + (vec2(fb(u * 5., vec2(5.), 3), fb(u * 5. + 7., vec2(5.), 3)) - .5) * .12;
  vec3 w = wo(q * vec2(4., 6.), vec2(4., 6.)), s = wo(q * vec2(11., 15.), vec2(11., 15.)); vec2 paint = dabs(u, 26., .4);
  float a = w.z * 43., b = s.z * 57., rim = smoothstep(.07, .015, w.y - w.x), chip = smoothstep(.06, .01, s.y - s.x);
  vec2 plane = vec2(cos(a), sin(a)) * (.25 + .45 * fract(w.z * 13.)) + vec2(cos(b), sin(b)) * .22;
  float tone = .52 + (w.z - .5) * .26 + (s.z - .5) * .16 + (paint.x - .5) * .16;
  tone += rim * (fract(w.z * 91.) > .45 ? .2 : -.22) + chip * (fract(s.z * 37.) > .6 ? .1 : -.08);
  return vec4(.5 + plane * .5, clamp(tone, 0., 1.), clamp(w.z * .6 + s.z * .25 + paint.x * .15, 0., 1.));
}`;

const BARK = `vec4 surf(vec2 u) {
  vec2 q = u + vec2(0., (fb(u * vec2(3., 4.), vec2(3., 4.), 3) - .5) * .16);
  vec3 w = wo(q * vec2(3., 11.), vec2(3., 11.)); float fibre = fb(vec2(q.x * 5., q.y * 44.), vec2(5., 44.), 3);
  float split = smoothstep(.12, .02, w.y - w.x), tone = .5 + (w.z - .5) * .34 + (fibre - .5) * .4 - split * .34;
  return vec4(.5 + (fibre - .5) * .3, .5 + (fract(w.z * 7.) - .5) * .8, clamp(tone, 0., 1.), 1. - split);
}`;

const WAVES = `vec4 surf(vec2 u) {
  float h = 0.;
  for (int i = 0; i < 18; i++) { float f = float(i); vec2 k = floor(vec2(cos(f * 2.4), sin(f * 2.4)) * (2. + f * .8) + .5); h += (1. - abs(sin(3.14159 * dot(k, u) + f * 1.7))) / (1.6 + length(k)); }
  vec2 q = u + (vec2(fb(u * 5., vec2(5.), 3), fb(u * 5. + 3., vec2(5.), 3)) - .5) * .14;
  vec3 w = wo(q * 8., vec2(8.)), s = wo(q * 19., vec2(19.));
  float lace = max(1. - smoothstep(.02, .24, w.y - w.x), (1. - smoothstep(.02, .3, s.y - s.x)) * .7);
  return vec4(0., 0., lace, h * .32 + fb(u * 24., vec2(24.), 3) * .12);
}`;

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

export type Maps = Awaited<ReturnType<typeof bake>>;

export async function bake(renderer: THREE.WebGLRenderer) {
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()), scene = new THREE.Scene(), camera = new THREE.Camera(), shape = new THREE.PlaneGeometry(2, 2);
  const card = (fragmentShader: string, uniforms = {}) => {
    const m = new THREE.Mesh(shape, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VERT, fragmentShader, uniforms }));
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const target = (size: number, type: THREE.TextureDataType, mips: boolean) => new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, type, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: mips ? anisotropy : 1,
  });
  const draw = (m: THREE.Mesh, to: THREE.WebGLRenderTarget) => {
    for (const c of scene.children) c.visible = c === m;
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  };
  const plans = { uNoise: [512, 0, NOISE], uPaint: [1024, 0, PAINT], uRock: [1024, 0, ROCK], uBark: [512, 0, BARK], uWaves: [512, 0.06, WAVES] } as const;
  const cards = Object.entries(plans).map(([name, [size, slope, surf]]) => ({ name, size, slope, mesh: card(`${HEAD}${surf} void main() { gl_FragColor = surf(vUv); }`) }));
  const from = { value: null as THREE.Texture | null }, uE = { value: 0 }, uK = { value: 0 };
  const slopes = card(`varying vec2 vUv; uniform sampler2D from; uniform float uE, uK;
    #define H(x, y) texture2D(from, vUv + vec2(x, y)).a
    void main() { vec4 c = texture2D(from, vUv); gl_FragColor = vec4(.5 - vec2(H(uE, 0.) - H(-uE, 0.), H(0., uE) - H(0., -uE)) * uK, c.ba); }`, { from, uE, uK });

  const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const out: Record<string, THREE.Texture> = {}, spare = target(4, THREE.UnsignedByteType, false);
  renderer.setRenderTarget(spare);
  await renderer.compileAsync(scene, camera);
  for (const { name, size, slope, mesh } of cards) {
    const final = target(size, THREE.UnsignedByteType, true);
    if (slope) {
      const raw = target(size, hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, false);
      draw(mesh, raw);
      from.value = raw.texture;
      uE.value = 1 / size;
      uK.value = (size / 4) * slope;
      draw(slopes, final);
      raw.dispose();
    } else draw(mesh, final);
    out[name] = final.texture;
  }
  const land = target(2048, THREE.UnsignedByteType, true);
  draw(card(`${COMMON} varying vec2 vUv; void main() {
    vec2 p = (vUv - .5) * ${SIZE.toFixed(1)}; vec4 near = texture2D(uNoise, p * .034), wide = texture2D(uNoise, p * .0125);
    gl_FragColor = vec4(clump(texture2D(uPaint, p * .021), wide), near.r, near.a, wide.g); }`, { uNoise: { value: out.uNoise }, uPaint: { value: out.uPaint } }), land);
  out.uLand = land.texture;
  for (const c of scene.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
  shape.dispose();
  spare.dispose();
  out.uClouds = paintClouds(renderer, out.uNoise);
  out.uPuffs = paintPuffs(renderer, out.uNoise);
  renderer.setRenderTarget(null);
  return out as Record<keyof typeof plans | 'uClouds' | 'uPuffs' | 'uLand', THREE.Texture>;
}

function paintClouds(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
  const r = rng(29), puffs: number[] = [];
  let base = 0, tall = 1, seed = 0;
  const puff = (x: number, y: number, z: number, R: number, fx: number, fy: number, fr: number) => {
    for (const turn of Math.abs(x) > 2.4 ? [0, -Math.sign(x) * 6.28319] : [0]) puffs.push(x + turn, y, z, R, fx + turn, fy, fr, 0, base, tall, seed, 0);
  };
  const grow = (x: number, y: number, z: number, R: number, level: number, fx: number, fy: number, fr: number) => {
    puff(x, y, z, R, fx, fy, fr);
    if (!level || R < 0.005) return;
    for (let i = 0, n = level > 1 ? 13 : 8; i < n; i++) {
      const a = (r() * 1.3 - 0.15) * Math.PI, far = 0.35 + 0.65 * Math.sqrt(r()), dx = Math.cos(a) * far, dy = Math.sin(a) * far, dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
      grow(x + (dx * R * 0.86) / Math.cos(Math.min(y, 1)), y + dy * R * 0.86, z + dz * R * 0.86, R * (0.28 + r() * 0.24), level - 1, x, y, R * 1.45);
    }
  };
  const cloud = (az: number, low: number, wide: number, high: number, towers: number) => {
    base = low; tall = high; seed = r() * 40;
    for (let t = 0; t < towers; t++) {
      const top = high * (t ? 0.38 + r() * 0.42 : 1), mid = az + (t ? (r() < 0.5 ? -1 : 1) * wide * (0.16 + r() * 0.34) : 0), n = Math.max(3, Math.round(3 + (top / wide) * 7));
      for (let i = 0; i < n; i++) {
        const h = (i + r() * 0.6) / n, R = (wide * 0.13 + top * 0.12) * (1 - 0.42 * h) * (0.8 + r() * 0.45);
        grow(mid + (r() - 0.5) * wide * (t ? 0.5 : 0.72) * (1 - 0.66 * h ** 1.3), low + h * Math.max(0, top - R * 1.3) + R * 0.35, (r() - 0.5) * R, R, wide > 0.3 ? 2 : 1, mid, low + top * 0.35, Math.max(wide * 0.5, top * 0.62));
      }
    }
  };
  for (const [az, wide, high, towers] of [[-0.98, 0.95, 0.66, 4], [-1.72, 0.5, 0.2, 3], [-2.95, 0.75, 0.46, 4], [0.3, 0.9, 0.5, 4], [1.45, 1, 0.6, 4], [2.35, 0.6, 0.34, 3]]) cloud(az, 0.015, wide, high, towers);
  for (let i = 0; i < 30; i++) cloud((r() - 0.5) * 6.28, 0.005 + r() * 0.05, 0.16 + r() * 0.22, 0.035 + r() * 0.07, 2);
  for (let i = 0; i < 17; i++) { const low = 0.2 + r() * 0.62; cloud((r() - 0.5) * 6.28, low, 0.09 + r() * 0.17, 0.02 + r() * 0.05, 2); }

  const wide = Math.min(4096, renderer.capabilities.maxTextureSize);
  return paint(renderer, noise, puffs, wide, wide / 4, [-Math.PI, -STRIP.low, Math.PI * 2, STRIP.tall], 1);
}

function paintPuffs(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
  const r = rng(61), puffs: number[] = [];
  for (let k = 0; k < 4; k++) {
    const cx = (k % 2) + 0.5, cy = (k >> 1) + 0.5, seed = r() * 40, put = (x: number, y: number, z: number, R: number, fx: number, fy: number, fr: number) => puffs.push(x, y, z, R, fx, fy, fr, 0, k >> 1, 1, seed, 0);
    const grow = (x: number, y: number, z: number, R: number, level: number, fx: number, fy: number, fr: number) => {
      put(x, y, z, R, fx, fy, fr);
      if (!level) return;
      for (let i = 0, n = level > 1 ? 15 : 8; i < n; i++) {
        const a = level > 1 ? ((i + r() * 0.7) / n) * 6.283 : r() * 6.283, far = 0.4 + 0.6 * Math.sqrt(r()), dx = Math.cos(a) * far, dy = Math.sin(a) * far, dz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
        grow(x + dx * R * 0.9, y + dy * R * 0.9, z + dz * R * 0.86, R * (0.3 + r() * 0.2), level - 1, x, y, R * 1.45);
      }
    };
    grow(cx, cy, 0, 0.25, 2, cx, cy, 0.4);
  }
  return paint(renderer, noise, puffs, 1024, 1024, [0, 0, 2, 2], 0);
}

function paint(renderer: THREE.WebGLRenderer, noise: THREE.Texture, puffs: number[], w: number, h: number, frame: number[], curve: number) {
  const size = [w, h] as const, scene = new THREE.Scene(), camera = new THREE.Camera(), fine = curve ? 1 : 2.6;
  const g = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(puffs), 12);
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  ['aAt', 'aForm', 'aCloud'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(data, 4, i * 4)));
  g.instanceCount = puffs.length / 12;
  const raw = new THREE.WebGLRenderTarget(...size, { generateMipmaps: false, minFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const heap = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(g, new THREE.ShaderMaterial({
    uniforms: { uNoise: { value: noise }, uFrame: { value: new THREE.Vector4(...frame) } },
    vertexShader: `uniform vec4 uFrame; attribute vec4 aAt, aForm, aCloud; varying vec2 vQ, vP; varying vec4 vAt, vForm, vCloud;
      void main() {
        vQ = position.xy * 1.35; vAt = aAt; vForm = aForm; vCloud = aCloud;
        vP = aAt.xy + vQ * aAt.w * vec2(1. / cos(min(aAt.y, 1.1) * ${curve}.), 1.);
        gl_Position = vec4((vP - uFrame.xy) / uFrame.zw * 2. - 1., 0., 1.);
      }`,
    fragmentShader: `uniform sampler2D uNoise; varying vec2 vQ, vP; varying vec4 vAt, vForm, vCloud;
      void main() {
        vec2 w = (texture2D(uNoise, vP * ${(1.27 * fine).toFixed(2)} + vCloud.z).rg * .9 + texture2D(uNoise, vP * ${(4.1 * fine).toFixed(2)} + vCloud.z * 1.7).rg * .5 - .7) * ${curve ? '1.' : '.7'};
        vec2 q = vQ + w * .62; float d = dot(q, q);
        if (d > 1. || vP.y < vCloud.x + w.x * .02) discard;
        float z = sqrt(1. - d), high = clamp((vP.y - vCloud.x) / vCloud.y, 0., 1.);
        vec2 f = (vP - vForm.xy) * vec2(cos(min(vP.y, 1.1) * ${curve}.), 1.) / vForm.z;
        vec3 n = normalize(vec3(q, z) * .62 + normalize(vec3(f, .6)) * .8);
        gl_FragDepth = clamp(.5 - (vAt.z + z * vAt.w) * .4, 0., 1.);
        gl_FragColor = vec4(n.xy * .5 + .5, high * .72 + .28 * smoothstep(-.8, .5, q.y + z * .5), 1.);
      }`,
  }));
  heap.frustumCulled = false;
  scene.add(heap);
  const color = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setClearColor(0x808080, 0);
  renderer.setRenderTarget(raw);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setClearColor(color, alpha);
  const out = new THREE.WebGLRenderTarget(...size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping });
  const soft = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { from: { value: raw.texture }, px: { value: new THREE.Vector2(1 / size[0], 1 / size[1]) } }, vertexShader: VERT,
    fragmentShader: `uniform sampler2D from; uniform vec2 px; varying vec2 vUv;
      void main() {
        vec4 near = vec4(0.), far = vec4(0.), c = texture2D(from, vUv); near += vec4(c.rgb * c.a, c.a) * 2.; float n = 2.;
        for (int i = 0; i < 24; i++) { float f = float(i), r = sqrt((f + .5) / 24.); vec2 o = vec2(cos(f * 2.39996), sin(f * 2.39996)) * r; vec4 t = texture2D(from, vUv + o * px * 9.), k = texture2D(from, vUv + o * px * 2.2); far += vec4(t.rgb * t.a, t.a); near += vec4(k.rgb * k.a, k.a); n += 1.; }
        gl_FragColor = vec4(near.a > .01 ? near.rgb / near.a : far.a > .01 ? far.rgb / far.a : vec3(.5), mix(far.a / 24., near.a / n, .35));
      }`,
  }));
  soft.frustumCulled = false;
  scene.remove(heap);
  scene.add(soft);
  renderer.setRenderTarget(out);
  renderer.render(scene, camera);
  raw.dispose();
  g.dispose();
  heap.material.dispose();
  soft.material.dispose();
  return out.texture;
}
