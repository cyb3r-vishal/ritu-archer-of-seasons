import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Field, MONSOON, rng, type Season } from './field';
import { CEL, CEL_HEAD, COMMON, HEAP, HEAP_V, INKED, patch, TOP, U } from './glsl';

export const TINT = [0xff8fc0, 0x35d6a8, 0xa9dcff, 0xffb53a].map((c) => new THREE.Color(c));
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
const rand = rng(99);
const landed = new THREE.Vector3(), puffAt = new THREE.Vector3();
const { clamp, damp } = THREE.MathUtils;
const WHITE = new THREE.Color(0xffffff), ZERO = new THREE.Vector3();

export const lit = (color: number, emissive = 0, power = 1) => patch(new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: power, side: THREE.DoubleSide }), 'lit');
let glowTex: THREE.Texture | undefined;
export function halo(size: number) {
  if (!glowTex) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = c.height = 128;
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, '#fff'); fill.addColorStop(0.18, '#ffffffb0'); fill.addColorStop(0.45, '#ffffff38'); fill.addColorStop(1, '#ffffff00');
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
    glowTex = new THREE.CanvasTexture(c);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  s.scale.setScalar(size);
  return s;
}

export class Ribbon {
  mesh: THREE.Mesh;
  color = new THREE.Color(0);
  private at: THREE.BufferAttribute;
  private way: THREE.BufferAttribute;
  private empty = true;

  constructor(private n: number, width: number) {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    this.at = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    this.way = new THREE.BufferAttribute(new Float32Array(n * 6), 3).setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', this.at);
    g.setAttribute('normal', this.way);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 }, (_, i) => [i % 2, (i >> 1) / (n - 1)]).flat(), 2));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { c: { value: this.color }, wide: { value: width } },
      vertexShader: 'uniform float wide; varying vec2 u; void main() { u = uv; vec3 a = cross(normal, cameraPosition - position); gl_Position = projectionMatrix * viewMatrix * vec4(position + a / max(length(a), 1e-4) * (uv.x - .5) * 2. * wide * pow(1. - uv.y, .6), 1.); }',
      fragmentShader: 'uniform vec3 c; varying vec2 u; void main() { float x = 1. - abs(u.x - .5) * 2.; gl_FragColor = vec4((c + vec3(dot(c, vec3(.4))) * smoothstep(.62, .7, x)) * (smoothstep(.0, .12, x) * .55 + smoothstep(.62, .7, x)) * (1. - u.y) * (1. - u.y), 1.); }',
    }));
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 4;
  }
  clear() { this.empty = true; this.mesh.visible = false; }

  push(p: THREE.Vector3, dt: number) {
    const a = this.at.array as Float32Array, w = this.way.array as Float32Array, n = this.n;
    if (this.empty) { this.empty = false; for (let i = 0; i < n * 2; i++) p.toArray(a, i * 3); }
    this.mesh.visible = this.color.r + this.color.g + this.color.b > 0.02;
    const x = a[0], y = a[1], z = a[2], steps = clamp(Math.round(dt * 60), 1, 4);
    for (let k = 1; k <= steps; k++) {
      a.copyWithin(6, 0, a.length - 6);
      for (const o of [0, 3]) { a[o] = x + ((p.x - x) * k) / steps; a[o + 1] = y + ((p.y - y) * k) / steps; a[o + 2] = z + ((p.z - z) * k) / steps; }
    }
    for (let i = 0; i < n; i++) {
      const b = Math.max(0, i - 1) * 6, c = Math.min(n - 1, i + 1) * 6;
      for (let k = 0; k < 3; k++) w[i * 6 + k] = w[i * 6 + 3 + k] = a[b + k] - a[c + k];
    }
    this.at.needsUpdate = this.way.needsUpdate = true;
  }
}

interface Arrow { goal: number; mesh: THREE.Group; vel: THREE.Vector3; season: Season; power: number; life: number; tint: THREE.MeshBasicMaterial; glow: THREE.Sprite; trail: Ribbon }
export const GRAVITY = 12;

export class Arrows {
  live: Arrow[] = [];
  private pool: Arrow[] = [];
  constructor(scene: THREE.Scene, private field: Field) {
    const shaft = mergeGeometries([new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6).translate(0, -0.45, 0), new THREE.ConeGeometry(0.075, 0.3, 6).translate(0, 0.1, 0)]);
    for (let i = 0; i < 8; i++) {
      const tint = new THREE.MeshBasicMaterial({ color: 0xffffff }), mesh = new THREE.Group(), glow = halo(1.5), trail = new Ribbon(20, 0.15);
      mesh.add(new THREE.Mesh(shaft, tint), glow);
      mesh.visible = false;
      scene.add(mesh, trail.mesh);
      this.pool.push({ goal: -1, mesh, vel: new THREE.Vector3(), season: MONSOON, power: 0, life: 0, tint, glow, trail });
    }
  }

  fire(from: THREE.Vector3, to: THREE.Vector3, season: Season, power: number, goal = -1) {
    const a = this.pool.pop() ?? this.live.shift()!;
    const v = 34 + 40 * power, d = v1.subVectors(to, from), flat = Math.hypot(d.x, d.z) || 0.01, dy = d.y;
    const disc = v ** 4 - GRAVITY * (GRAVITY * flat * flat + 2 * dy * v * v);
    const pitch = disc > 0 ? Math.atan2(v * v - Math.sqrt(disc), GRAVITY * flat) : Math.PI / 4;
    a.vel.set((d.x / flat) * Math.cos(pitch) * v, Math.sin(pitch) * v, (d.z / flat) * Math.cos(pitch) * v);
    a.mesh.position.copy(from);
    a.mesh.visible = true;
    a.goal = goal;
    a.season = season;
    a.power = power;
    a.life = 5;
    a.tint.color.copy(TINT[season]).multiplyScalar(2.6);
    a.glow.material.color.copy(TINT[season]).multiplyScalar(0.5 + power * 0.7);
    a.glow.scale.setScalar(1.1 + power);
    a.trail.clear();
    a.trail.color.copy(TINT[season]).multiplyScalar(0.7 + power * 0.9);
    a.trail.push(from, 0);
    this.live.push(a);
  }

  clear() { while (this.live.length) this.drop(this.live[0]); for (const a of this.pool) a.trail.clear(); }
  private drop(a: Arrow) {
    a.mesh.visible = false;
    this.live.splice(this.live.indexOf(a), 1);
    this.pool.push(a);
  }

  update<T>(dt: number, touch: (p: THREE.Vector3) => T | null, hit: (at: THREE.Vector3, season: Season, power: number, what: T | null) => void) {
    for (const a of this.pool) if (a.trail.mesh.visible) { a.trail.color.multiplyScalar(Math.exp(-dt * 7)); a.trail.push(a.mesh.position, dt); }
    for (const a of [...this.live]) {
      const p = a.mesh.position;
      a.life -= dt;
      for (let i = 0; i < 3 && a.mesh.visible; i++) {
        a.vel.y -= (GRAVITY * dt) / 3;
        p.addScaledVector(a.vel, dt / 3);
        const struck = touch(p);
        const wet = this.field.sample(this.field.depth, p.x, p.z), floor = this.field.groundAt(p.x, p.z) + (wet > 0.15 ? wet : 0);
        if (struck || p.y <= floor || a.life <= 0) {
          if (!struck) p.y = floor;
          this.drop(a);
          if (a.life > 0) hit(landed.copy(p), a.season, a.power, struck);
        }
      }
      a.mesh.quaternion.setFromUnitVectors(UP, v2.copy(a.vel).normalize());
      a.trail.push(p, dt);
    }
  }
}

const GLOW = 'varying vec4 vB; varying vec3 vC; varying float vF;\n', FLAT = 'varying vec2 vQ;\n';
const GONE = 'vB = aB; vC = aC; if (aB.x >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }';
const FACE = 'vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), T = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);';
const card = () => new THREE.PlaneGeometry(1, 1);

class Pool {
  mesh: THREE.Mesh;
  private at: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private way: THREE.InstancedBufferAttribute;
  private age: Float32Array;
  private span: Float32Array;
  private next = 0;
  private pinned = false;

  constructor(shape: THREE.BufferGeometry, private n: number, vertex: string, fragment: string, solid = false) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = shape.index;
    g.setAttribute('position', shape.attributes.position);
    g.setAttribute('uv', shape.attributes.uv);
    const attr = (name: string, size: number, fill: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size).fill(fill), size);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.at = attr('aAt', 4, 0); this.b = attr('aB', 4, 1); this.col = attr('aC', 3, 0); this.way = attr('aWay', 4, 0);
    this.age = new Float32Array(n); this.span = new Float32Array(n);
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...(solid ? { alphaToCoverage: true } : INKED), uniforms: U,
      vertexShader: COMMON + TOP + 'attribute vec4 aAt, aB, aWay; attribute vec3 aC;\n' + GLOW + (solid ? '' : FLAT) + vertex, fragmentShader: COMMON + GLOW + (solid ? '' : FLAT) + fragment,
    }));
    this.mesh.frustumCulled = this.mesh.visible = false;
    if (!solid) this.mesh.renderOrder = 4;
  }

  add(at: THREE.Vector3, color: THREE.Color, size: number, time: number, kind = 0, tall = 0, way = ZERO, heat = 0) {
    const i = 1 + (this.next++ % (this.n - 1));
    this.at.setXYZW(i, at.x, at.y, at.z, size);
    this.b.setXYZW(i, 0, kind, rand(), tall);
    this.col.setXYZ(i, color.r, color.g, color.b);
    this.way.setXYZW(i, way.x, way.y, way.z, heat);
    this.age[i] = 0;
    this.span[i] = time;
    this.at.needsUpdate = this.b.needsUpdate = this.col.needsUpdate = this.way.needsUpdate = this.mesh.visible = true;
  }

  pin(at: THREE.Vector3 | null, color: THREE.Color, size: number, kind: number) {
    if (!at && !this.pinned) return;
    this.pinned = !!at;
    if (at) { this.at.setXYZW(0, at.x, at.y, at.z, size); this.col.setXYZ(0, color.r, color.g, color.b); }
    this.b.setXYZW(0, at ? 0 : 1, kind, 0, 0);
    this.at.needsUpdate = this.b.needsUpdate = this.col.needsUpdate = true;
    if (at) this.mesh.visible = true;
  }

  clear() { this.span.fill(0); this.b.array.fill(1); this.b.needsUpdate = true; this.pinned = false; }

  update(dt: number) {
    if (!this.mesh.visible) return;
    let live = this.pinned;
    for (let i = 1; i < this.n; i++) {
      if (this.span[i] <= 0) continue;
      const t = (this.age[i] += dt) / this.span[i];
      this.b.setX(i, Math.min(1, t));
      if (t < 1) live = true; else this.span[i] = 0;
    }
    this.b.needsUpdate = true;
    this.mesh.visible = live;
  }
}

export const SPARK = 0, FLOWER = 1, DROP = 2, SHARD = 3, EMBER = 4;

export class Fx {
  private bits: THREE.Mesh;
  private bit = Array.from({ length: 640 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, size: 0, g: 0, streak: 0, kind: 0 }));
  private bitAt = new THREE.InstancedBufferAttribute(new Float32Array(640 * 4), 4);
  private bitWay = new THREE.InstancedBufferAttribute(new Float32Array(640 * 4), 4);
  private bitCol = new THREE.InstancedBufferAttribute(new Float32Array(640 * 4), 4);
  private next = 0;
  private busy = true;
  private iced = true;
  private spikes: THREE.InstancedMesh;
  private spike = Array.from({ length: 84 }, () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: 0, h: 0, age: 99 }));
  private nextSpike = 0;
  blossoms = Array.from({ length: 4 }, () => ({ p: new THREE.Vector3(), age: 99, kick: 9 }));
  private flowers: THREE.InstancedMesh;
  private nextFlower = 0;
  private clouds: { mesh: THREE.Group; at: THREE.Vector4; on: THREE.Vector2 }[] = [];
  private rings = new Pool(new THREE.RingGeometry(0.1, 1.12, 72, 8).rotateX(-Math.PI / 2), 12, `
    void main() {
      ${GONE}
      vQ = position.xz; vec2 p = aAt.xz + vQ * aAt.w * (aB.y > 3.5 ? 1. : 1. - pow(1. - aB.x, 3.));
      gl_Position = projectionMatrix * viewMatrix * vec4(p.x, uAloft > .5 ? aAt.y : topAt(p) + .16, p.y, 1.);
    }`, `
    void main() {
      float t = vB.x, k = vB.y, d = length(vQ), a = atan(vQ.y, vQ.x), e = fwidth(d) * .8 + .002;
      #define BAND(x, at, w) smoothstep((w) + e, (w) - e, abs(x - (at)))
      if (k > 3.5) {
        float dash = step(.5, fract(a * 3.8197 + uTime * .3)), line = BAND(d, .95, .016) * (.35 + .65 * dash) + BAND(d, .88, .006) * .8;
        gl_FragColor = vec4(vC * (line + .07 * step(d, .95)) + line * .15, line * .4); return;
      }
      float lobes = k < .5 ? 8. : k < 1.5 ? 0. : k < 2.5 ? 12. : 7., wave = cos(a * lobes + vB.z * 6.283), left = 1. - t;
      if (k > 1.5 && k < 2.5) wave = 1. - 2. * abs(wave);
      if (k > 2.5) wave += (vnoise(vec2(a * 2.5, uTime * 5. + vB.z * 20.)) - .5) * 2.;
      float rim = .92 + wave * .065 * step(.5, lobes), q = d / rim, hair = vnoise(vec2(dot(vQ / d, vec2(1.7, 2.3)) + vB.z * 30., d * 24.));
      float ink = smoothstep(t * 1.15 - .12, t * 1.15 - .02, hair), edge = BAND(d, rim, .004 + .022 * left);
      float body = smoothstep(1. - .3 * left - e, 1. - .3 * left + e, q) * step(q, 1.) * ink, wash = step(q, 1.) * smoothstep(t + .1, t + .14, hair) * smoothstep(.15, .5, q);
      float ripple = k > .5 && k < 1.5 ? BAND(d, .62, .02 * left + .004) + BAND(d, .36, .014 * left + .004) : 0., end = smoothstep(1., .8, t);
      gl_FragColor = vec4(vC * (body * .5 + wash * .1) + (vC * .6 + .55) * (edge + ripple * .7), body * .45 + edge * .4 + wash * .08) * end;
    }`);
  private pillars = new Pool(new THREE.CylinderGeometry(1, 1, 1, 24, 8, true).translate(0, 0.5, 0), 8, `
    void main() {
      ${GONE}
      vQ = uv; float t = aB.x, wide = aAt.w * (1. + .9 * pow(1. - uv.y, 3.)) * (.35 + .65 * smoothstep(0., .14, t)) * (1. + t * .3) * (1. - .6 * smoothstep(.7, 1., t));
      vec4 mv = viewMatrix * vec4(aAt.xyz + vec3(position.x * wide, position.y * aB.w * smoothstep(0., .16, t), position.z * wide), 1.);
      vF = abs(dot(normalize(mat3(viewMatrix) * vec3(position.x, 0., position.z)), normalize(-mv.xyz)));
      gl_Position = projectionMatrix * mv;
    }`, `
    void main() {
      float t = vB.x, k = vB.y, y = vQ.y, s = vB.z * 19., low, mid, high; vec2 c = vec2(cos(vQ.x * 6.2832), sin(vQ.x * 6.2832));
      if (k < .5) {
        float r = fract(vQ.x * 3. + y * 2.2 - uTime * 1.5 + s), w = .46 * (1. - y) * (1. - t); low = step(r, w); mid = step(r, w * .7) * step(w * .2, r); high = step(r, w * .45) * step(w * .3, r);
      } else if (k < 1.5) {
        float n = vnoise(vec2(dot(c, vec2(7.1, 9.7)) + s, y * 1.6 + uTime * 7.)) - y * .12 - t * .4; low = step(.36, n); mid = step(.5, n); high = step(.62, n);
      } else if (k < 2.5) {
        float n = vnoise(vec2(dot(c, vec2(9.3, 7.7)) + s, s)), top = n * 1.7 - .25 - t * t; low = step(y, top); mid = step(y, top - .16) * step(.42, n); high = step(y, top - .3) * step(.58, n);
      } else {
        float n = y * 1.15 + (vnoise(vec2(dot(c, vec2(2.3, 3.1)) + s, y * 3.4 - uTime * 4.6)) - .5) * 1.1 + (vnoise(vec2(dot(c, vec2(5.3, 4.1)) + s, y * 8. - uTime * 7.)) - .5) * .35 + t * t * 1.1 + (1. - vF) * .3; low = step(n, .78); mid = step(n, .52); high = step(n, .3);
      }
      float side = smoothstep(.0, .3, vF), up = smoothstep(1., .35, y);
      gl_FragColor = vec4(vC * (low * .22 + mid * .4) + (vC * .5 + .6) * high * .75, low * .16 + mid * .2 + high * .25) * side * mix(up, 1., step(2.5, k)) * smoothstep(1., .75, t);
    }`);
  private flares = new Pool(card(), 12, `
    void main() {
      ${GONE} ${FACE}
      vQ = position.xy * 2.; float s = aAt.w * (.45 + .75 * (1. - pow(1. - aB.x, 4.)));
      gl_Position = projectionMatrix * viewMatrix * vec4(aAt.xyz + (R * position.x + T * position.y) * s, 1.);
    }`, `
    float star(vec2 q, float c) { q = pow(abs(q), vec2(.42)); float x = q.x + q.y - c, e = fwidth(x) + .001; return smoothstep(e, -e, x); }
    void main() {
      float t = vB.x, left = 1. - t, d = length(vQ), e = fwidth(d), a = (vB.z - .5) * .7; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * vQ;
      float big = star(q, .97 * pow(left, .3)), small = star(mat2(.7071, -.7071, .7071, .7071) * q, .78 * left), heart = smoothstep(.2 * left + e, .2 * left - e, d);
      float far = .25 + .7 * (1. - left * left * left), ring = smoothstep(.02 * left + e, .02 * left - e, abs(d - far));
      gl_FragColor = vec4(vC * (exp(-d * d * 9.) * .4 * left + ring * .5) + (vC * .55 + .7) * max(max(big, small), heart), max(big, heart) * .6);
    }`);
  private smokes = new Pool(card(), 96, HEAP_V + `
    void main() {
      ${GONE}
      float t = aB.x, out_ = 1. - pow(1. - t, 3.); vF = aWay.w;
      heapAt(aAt.xyz + aWay.xyz * out_ + vec3(0., aB.w * t, 0.), normalize(aWay.xyz + vec3(0., .4, 0.)), aAt.w * (.35 + .65 * (1. - pow(1. - t, 4.))), aB.y, aB.z, .0047);
    }`, HEAP + `
    void main() {
      float t = vB.x; Heap h = heap(smoothstep(.25, 1., t) * .62);
      float light = h.light + (h.body - .4) * .7;
      vec3 shade = vC * (uAmb * .95 + uKey * .1 + .05), c = mix(shade, vC * (uAmb * 1.1 + uKey * .45), smoothstep(-.14, -.08, light));
      c = mix(c, vC * (uAmb + uKey * .95), max(smoothstep(.16, .22, light), h.thin * smoothstep(-.1, .3, h.n.y) * .8));
      if (vF > 0.) {
        float hot = vF * (1. - t * 1.9) + (h.body - .5) * .35 - h.light * .18;
        c = mix(c, vec3(.75, .07, .05), smoothstep(.1, .16, hot)); c = mix(c, vec3(1.7, .52, .08), smoothstep(.34, .4, hot)); c = mix(c, vec3(2.6, 1.6, .5), smoothstep(.6, .66, hot)); c = mix(c, vec3(3.4, 3., 2.2), smoothstep(.85, .9, hot));
      } else c += vC * -vF * (1. - t) * .7;
      gl_FragColor = vec4(mix(c, vBack.rgb, vBack.w), h.alpha);
    }`, true);

  constructor(scene: THREE.Scene, private field: Field) {
    const flecks = new THREE.InstancedBufferGeometry(), one = card();
    flecks.index = one.index;
    flecks.setAttribute('position', one.attributes.position);
    for (const [name, a] of [['aAt', this.bitAt], ['aWay', this.bitWay], ['aC', this.bitCol]] as const) flecks.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
    flecks.instanceCount = this.bit.length;
    this.bits = new THREE.Mesh(flecks, new THREE.ShaderMaterial({
      ...INKED, uniforms: U,
      vertexShader: COMMON + `attribute vec4 aAt, aWay, aC; varying vec2 vQ, vS; varying vec3 vC;
        void main() {
          if (aAt.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          ${FACE}
          vQ = position.xy * 2.; vS = vec2(aWay.w, aC.w); vC = aC.rgb; vec3 p = aAt.xyz; float s = aAt.w, run = length(aWay.xyz);
          if (run > 0.) { vec3 w = aWay.xyz / run; p += normalize(cross(w, cameraPosition - p) + 1e-5) * vQ.x * s * .5 + w * vQ.y * run; }
          else if (aWay.w < .5 || aWay.w > 3.5) { float a = aC.w * 6.283; p += (R * (vQ.x * cos(a) - vQ.y * sin(a)) + T * (vQ.x * sin(a) + vQ.y * cos(a))) * s * 1.6; vS.y = -1.; }
          else {
            float a = uTime * (3. + 5. * aC.w) + aC.w * 40., b = aC.w * 90.; vec3 k = normalize(vec3(cos(b), .7, sin(b)));
            vec3 u = vec3(1., 0., 0.), v = vec3(0., 1., 0.); u = u * cos(a) + cross(k, u) * sin(a) + k * dot(k, u) * (1. - cos(a)); v = v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a));
            p += (u * vQ.x * .8 + v * vQ.y) * s * 1.5; vC *= .78 + .32 * smoothstep(-.1, .1, dot(cross(u, v), uSun)); }
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `varying vec2 vQ, vS; varying vec3 vC;
        float cut(float x) { float e = fwidth(x) + .001; return smoothstep(e, -e, x); }
        void main() {
          float k = vS.x, x = abs(vQ.x), y = vQ.y * .5 + .5; vec3 white = vC * .5 + .75;
          if (k > .5 && k < 1.5) {
            float w = .8 * pow(max(sin(3.1416 * min(1., y * .93 + .05)), 0.), .7), a = cut(x - w) * cut(y - .86 - x * .4);
            gl_FragColor = vec4(mix(vC * vec3(1., .72, .82), vC, smoothstep(.0, .55, y)) * (vQ.x > 0. ? 1.12 : .94), 1.) * a; return;
          }
          if (k > 1.5 && k < 2.5) { float w = sin(3.1416 * pow(y, .7)), a = cut(x - w * .8), l = cut(x - w * .28); gl_FragColor = vec4(vC * .55 * a + white * l * .8, a * .5); return; }
          if (k > 2.5 && k < 3.5) { float w = y < .34 ? y / .34 : (1. - y) / .66, a = cut(x - w * .7), l = cut(abs(vQ.x + .02) - .05); gl_FragColor = vec4(mix(vC * (vQ.x > 0. ? 1.15 : .55), white * 1.3, l), 1.) * a; return; }
          float s = vS.y < 0. ? pow(x, .45) + pow(abs(vQ.y), .45) - .95 : x - (1. - vQ.y * vQ.y) * .6, a = cut(s), l = cut(vS.y < 0. ? s + .22 : x - (1. - vQ.y * vQ.y) * .26);
          gl_FragColor = vec4(mix(vC, white * 1.5, l) * a, a * .35);
        }`,
    }));
    this.bits.renderOrder = 4;

    const pos: number[] = [], uv: number[] = [], rim = (k: number, i: number) => [Math.cos((i / 6) * 6.283) * [0.26, 0.3, 0][k], [-0.1, 0.72, 1][k], Math.sin((i / 6) * 6.283) * [0.26, 0.3, 0][k]];
    for (let i = 0; i < 6; i++) for (const [k, j, x] of [[0, i, 0], [1, i, 0], [0, i + 1, 1], [0, i + 1, 1], [1, i, 0], [1, i + 1, 1], [1, i, 0], [2, i, 0.5], [1, i + 1, 1]]) { pos.push(...rim(k, j)); uv.push(x, k / 2); }
    const needle = new THREE.BufferGeometry();
    needle.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    needle.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    needle.computeVertexNormals();
    const cel = { vHead: 'varying vec2 vK, vPage; varying vec3 vRest;', v: { begin_vertex: '@\n vK = vec2(0.); vPage = uv; vRest = position;' } };
    this.spikes = new THREE.InstancedMesh(needle, patch(new THREE.MeshLambertMaterial({ color: 0x9fd4ff }), 'ice', {
      ...cel, fHead: CEL_HEAD, f: {
        color_fragment: '@\n int kind = 0; vec3 base = mix(diffuseColor.rgb * vec3(.6, .74, 1.), vec3(.9, .97, 1.), smoothstep(.2, 1., vRest.y)); burn = vec3(.46, .66, 1.);',
        lights_fragment_begin: CEL + `
          float side = min(vPage.x, 1. - vPage.x), w = fwidth(vPage.x) * 1.2; vec3 sky = airAt(reflect(-eye, wn));
          reflectedLight.directDiffuse += sky * .22 + (uKey * .5 + uAmb * .6) * smoothstep(w + .035, .035, side) * vec3(.8, .95, 1.) + uKey * smoothstep(.92, .95, dot(reflect(-eye, wn), uSun)) * 1.4;`,
      },
    }), this.spike.length);
    this.spikes.castShadow = true;
    this.bits.frustumCulled = this.spikes.frustumCulled = false;

    const petals = [[6, 1.6, 0.25, 0], [6, 1.1, 0.75, 0.52]].flatMap(([n, long, rise, turn]) => Array.from({ length: n }, (_, i) => {
      const g = new THREE.PlaneGeometry(1, 1, 6, 8), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const u = p.getX(k) * 2, t = p.getY(k) + 0.5, w = 0.52 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)) ** 0.6, notch = Math.max(0, t - 0.86) * (1 - Math.abs(u)) * 0.9;
        p.setXYZ(k, u * w * long * 0.8, 0.1 + t * rise + Math.abs(u) * 0.12 - t * t * rise * 0.45, (t - notch) * long);
      }
      return g.rotateY((i / n) * 6.283 + turn);
    }));
    const heart = new THREE.SphereGeometry(0.34, 14, 10).scale(1, 0.6, 1).translate(0, 0.28, 0), hu = heart.attributes.uv;
    for (let i = 0; i < hu.count; i++) hu.setXY(i, hu.getX(i), 2);
    const bloom = mergeGeometries([...petals, heart]);
    bloom.computeVertexNormals();
    this.flowers = new THREE.InstancedMesh(bloom, patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'blossom', {
      ...cel, fHead: CEL_HEAD, f: {
        color_fragment: `@
          int kind = 0; vec2 u = vPage; float x = abs(u.x - .5) * 2., heart = step(1.5, u.y); vec3 base = mix(vec3(.93, .16, .42), vec3(1., .66, .82), smoothstep(.05, .75, u.y + (vnoise(u * vec2(26., 5.) + vRest.xz) - .5) * .3));
          base = mix(base, vec3(1., .9, .95), smoothstep(.8, .84, u.y + x * .1));
          base *= 1. - .16 * smoothstep(.05, .02, abs(fract(u.x * 7.) - .5) * (1. - u.y * .4)) * step(u.y, .8);
          base = mix(base, mix(vec3(.96, .62, .12), vec3(1., .9, .4), step(.55, vnoise(vRest.xz * 26.))), heart); burn = vec3(.78, .5, .82); own += base * .1;`,
        lights_fragment_begin: CEL,
      },
    }), 4);
    this.flowers.castShadow = true;
    this.flowers.frustumCulled = this.flowers.visible = false;
    scene.add(this.bits, this.spikes, this.flowers, ...this.pools.map((p) => p.mesh));

    const cards = (n: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', one.attributes.position);
      g.index = one.index;
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => rand()), 4));
      g.instanceCount = n;
      return g;
    };
    const drops = cards(520), puffs = cards(40);
    for (let i = 0; i < 4; i++) {
      const at = new THREE.Vector4(), on = new THREE.Vector2(), mesh = new THREE.Group();
      const uniforms = { ...U, uAt: { value: at }, uOn: { value: on } };
      const rain = new THREE.Mesh(drops, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, uniforms,
        vertexShader: COMMON + `uniform vec4 uAt; uniform vec2 uOn; attribute vec4 aSeed; varying float vA; varying vec2 vQ;
          void main() {
            ${FACE}
            float a = aSeed.x * 6.283, r = sqrt(aSeed.z) * uAt.w * .95; vec2 xz = uAt.xz + vec2(cos(a), sin(a)) * r;
            float g = hAt(xz), y = mix(uAt.y, g, fract(aSeed.y + uTime * (.95 + aSeed.w * .3)));
            vec3 p = vec3(xz.x, y, xz.y) + R * position.x * .045 + vec3(.05, 1., .03) * position.y * 2.1;
            vec4 mv = viewMatrix * vec4(p, 1.); vQ = position.xy * 2.; vA = uOn.y * (.35 + .45 * aSeed.w) * smoothstep(1.5, 7., -mv.z); gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: COMMON + 'varying float vA; varying vec2 vQ; void main(){ gl_FragColor = vec4(mix(uHorizon, vec3(.85, .96, 1.), .7), vA * step(abs(vQ.x), 1. - vQ.y * vQ.y)); }',
      }));
      const cloud = new THREE.Mesh(puffs, new THREE.ShaderMaterial({
        alphaToCoverage: true, uniforms,
        vertexShader: COMMON + HEAP_V + `uniform vec4 uAt; uniform vec2 uOn; attribute vec4 aSeed;
          void main() {
            float a = aSeed.x * 6.283 + uTime * .05, r = sqrt(aSeed.z), grow = smoothstep(0., 1., uOn.x * 1.5 - aSeed.w * .5); vec2 o = vec2(cos(a), sin(a)) * r;
            if (grow <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
            heapAt(vec3(uAt.x + o.x * uAt.w * .85, uAt.y + (aSeed.y - .2) * 4.4 * (1.2 - r), uAt.z + o.y * uAt.w * .85), normalize(vec3(o.x, aSeed.y * 2. - .7, o.y)), (6. + aSeed.w * 5.) * (1.25 - r * .45) * grow, floor(aSeed.y * 3.99), aSeed.w, .0047);
          }`,
        fragmentShader: COMMON + HEAP + `uniform vec2 uOn;
          void main() {
            Heap h = heap((1. - min(1., uOn.x * 1.6)) * .5);
            vec3 c = mix(uCloudShade * vec3(.42, .5, .62), uCloudMid * vec3(.6, .7, .8), smoothstep(-.3, -.2, h.light)); c = mix(c, uCloudLit * vec3(.78, .86, .92), smoothstep(.2, .28, h.light));
            gl_FragColor = vec4(mix(c + uCloudLit * h.thin * smoothstep(.1, .6, h.n.y) * .4, vBack.rgb, vBack.w), h.alpha);
          }`,
      }));
      for (const m of [rain, cloud]) { m.frustumCulled = false; mesh.add(m); }
      rain.renderOrder = 4;
      mesh.visible = false;
      scene.add(mesh);
      this.clouds.push({ mesh, at, on });
    }
  }
  private get pools() { return [this.rings, this.pillars, this.flares, this.smokes]; }

  burst(at: THREE.Vector3, color: THREE.Color, n: number, speed: number, size: number, g = 14, life = 0.9, streak = 0, spin = 0, kind = SPARK) {
    for (let i = 0; i < n; i++) {
      const k = this.next++ % this.bit.length, b = this.bit[k], a = rand() * 6.283, u = rand(), tone = kind === SPARK || kind === EMBER ? 1 : 0.86 + rand() * 0.28;
      b.p.copy(at);
      b.v.set(Math.cos(a) * (0.3 + u) - Math.sin(a) * spin, 0.5 + rand() * 1.2, Math.sin(a) * (0.3 + u) + Math.cos(a) * spin).multiplyScalar(speed * (0.4 + rand() * 0.7));
      b.life = b.max = life * (0.5 + rand() * 0.8);
      b.size = size * (0.5 + rand());
      b.g = g;
      b.streak = streak;
      b.kind = kind;
      this.bitCol.setXYZW(k, color.r * tone, color.g * tone, color.b * tone, rand());
    }
    this.bitCol.needsUpdate = true;
  }

  smoke(at: THREE.Vector3, color: THREE.Color, n: number, spread: number, size: number, time: number, heat = 0, rise = 1) {
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.7) / n) * 6.283, d = spread * (0.35 + rand() * 0.75), s = size * (0.55 + rand() * 0.75);
      this.smokes.add(puffAt.copy(at).add(v2.set(Math.cos(a) * d * 0.15, s * 0.22, Math.sin(a) * d * 0.15)), color, s, time * (0.65 + rand() * 0.5), Math.floor(rand() * 4), rise * (0.5 + rand()), v1.set(Math.cos(a) * d, spread * rand() * 0.45 * Math.min(1, rise), Math.sin(a) * d), heat);
    }
  }

  light(at: THREE.Vector3, color: THREE.Color, power: number) {
    U.uSpark.value.set(at.x, at.y + 1.5, at.z, power / 26);
    U.uSparkCol.value.copy(color);
  }

  ring(at: THREE.Vector3, color: THREE.Color, r: number, time = 0.8, kind = 1) { this.rings.add(at, color, r, time, kind); }
  pillar(at: THREE.Vector3, color: THREE.Color, r: number, tall: number, time = 1.2, kind = 1) { this.pillars.add(at, color, r, time, kind, tall); }
  flare(at: THREE.Vector3, color: THREE.Color, size: number, time = 0.4) { this.flares.add(at, color, size, time); }
  aim(at: THREE.Vector3 | null, color = WHITE, r = 0) { this.rings.pin(at, color, r, 4); }

  iceSpikes(at: THREE.Vector3, r: number) {
    for (let i = 0; i < 16; i++) {
      const s = this.spike[this.nextSpike++ % this.spike.length], a = (i / 16) * 6.283 + rand(), d = r * (0.08 + rand() * 0.36), lean = 0.35 + rand() * 0.5;
      s.p.set(at.x + Math.cos(a) * d, 0, at.z + Math.sin(a) * d);
      s.p.y = this.field.groundAt(s.p.x, s.p.z) - 0.15;
      s.q.setFromUnitVectors(UP, v1.set(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize());
      s.s = 0.5 + rand() * 0.9;
      s.h = (1.1 + rand() * 2.1) * (1.35 - d / r);
      s.age = -d * 0.05;
    }
  }

  blossom(at: THREE.Vector3) {
    const b = this.blossoms[this.nextFlower++ % 4];
    b.p.set(at.x, this.field.groundAt(at.x, at.z) - 0.05, at.z);
    b.age = 0;
    b.kick = 9;
  }

  clear() {
    this.blossoms.forEach((b) => (b.age = 99));
    this.bit.forEach((b) => (b.life = 0));
    this.spike.forEach((s) => (s.age = 99));
    for (const g of this.pools) g.clear();
    for (const c of this.clouds) c.on.set(0, 0);
  }

  update(dt: number) {
    U.uSpark.value.w *= Math.exp(-dt * 7);
    for (const g of this.pools) g.update(dt);
    const busy = this.bit.some((b) => b.life > 0), iced = this.spike.some((s) => s.age < 9);
    if (busy || this.busy) this.bit.forEach((b, i) => {
      if (b.life <= 0) return this.bitAt.setW(i, 0);
      b.life -= dt;
      b.v.y -= b.g * dt;
      if (b.kind === FLOWER) b.v.multiplyScalar(Math.exp(-dt * 1.6));
      b.p.addScaledVector(b.v, dt);
      const g = this.field.terrainAt(b.p.x, b.p.z) + 0.05;
      if (b.p.y < g) { b.p.y = g; b.v.multiplyScalar(0.5); b.v.y = Math.abs(b.v.y); }
      const s = Math.min(1, Math.max(0, b.life / b.max) * (b.kind === FLOWER || b.kind === SHARD ? 3 : 1.4)) * b.size, long = b.streak ? s * (1.2 / (b.v.length() || 1) + b.streak) : 0;
      this.bitAt.setXYZW(i, b.p.x, b.p.y, b.p.z, s);
      this.bitWay.setXYZW(i, b.v.x * long, b.v.y * long, b.v.z * long, b.kind);
    });
    this.bits.visible = busy;
    if (busy || this.busy) this.bitAt.needsUpdate = this.bitWay.needsUpdate = true;
    if (iced || this.iced) this.spike.forEach((s, i) => {
      s.age += dt;
      const up = clamp(s.age / 0.28, 0, 1), o = 1 + 2.7 * (up - 1) ** 3 + 1.7 * (up - 1) ** 2;
      const k = (s.age < 0 ? 0 : o) * clamp((9 - s.age) / 1.5, 0, 1);
      this.spikes.setMatrixAt(i, m1.compose(s.p, s.q, v1.set(s.s * k, s.h * k, s.s * k)));
    });
    this.spikes.visible = iced;
    if (iced || this.iced) this.spikes.instanceMatrix.needsUpdate = true;
    this.busy = busy;
    this.flowers.visible = this.blossoms.some((b) => b.age < 24);
    if (this.flowers.visible) {
      this.blossoms.forEach((b, i) => {
        b.age += dt;
        b.kick += dt;
        const grow = clamp(b.age / 0.45, 0, 1), k = (1 + 2.7 * (grow - 1) ** 3 + 1.7 * (grow - 1) ** 2) * clamp((24 - b.age) * 2, 0, 1);
        const push = Math.exp(-b.kick * 5) * Math.cos(b.kick * 22) * 0.6;
        this.flowers.setMatrixAt(i, m1.compose(b.p, q1.setFromAxisAngle(UP, i * 1.3), v1.set(k * (1 + push * 0.4), k * (1 - push), k * (1 + push * 0.4))));
      });
      this.flowers.instanceMatrix.needsUpdate = true;
    }
    this.iced = iced;
    this.clouds.forEach((c, i) => {
      const r = this.field.rains[this.field.rains.length - 1 - i];
      if (r && (c.at.x !== r.x || c.at.z !== r.z)) { c.at.set(r.x, this.field.terrainAt(r.x, r.z) + 17, r.z, r.r); c.on.set(0, 0); }
      c.on.x = damp(c.on.x, r && r.left > 1 ? 1 : 0, 3.5, dt);
      c.on.y = damp(c.on.y, r && r.left > 0.6 ? 1 : 0, 5, dt);
      c.mesh.visible = c.on.x > 0.01;
    });
  }
}
