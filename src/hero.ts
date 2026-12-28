import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { halo, TINT } from './actors';
import { Field, smooth, type Season } from './field';
import { CEL, CEL_HEAD, contour, patch, U } from './glsl';
import { archer, ARM, bow, CALM, CAPE, CHEST, faceSheet, FIRM, gear, HALF, HEAD, HIPS, JOINTS, lantern, LEG, NECK, QUIVER_FOOT, RED, SHUT, SPINE, TAIL, TAIL_END } from './sculpt';

type V = THREE.Vector3;
const UP = new THREE.Vector3(0, 1, 0), AHEAD = new THREE.Vector3(0, 0, 1);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), e1 = new THREE.Euler(0, 0, 0, 'YXZ');
const { clamp, damp, lerp } = THREE.MathUtils, { sin, cos, max, min, abs, hypot, PI } = Math;
const tone = new THREE.Color(), WHITE = new THREE.Color(0xffffff), WARM = new THREE.Color(0xffc987);
const spin = (x: number, y: number, z: number) => q1.setFromEuler(e1.set(x, y, z));

class Soft {
  p: Float32Array;
  v: Float32Array;
  held: Uint8Array;
  private was: Float32Array;
  private home: Float32Array;
  private ties: number[] = [];

  constructor(readonly n: number, at: (i: number) => [number, number, number]) {
    this.p = new Float32Array(n * 3).map((_, i) => at((i / 3) | 0)[i % 3]);
    this.home = this.p.slice(); this.was = this.p.slice(); this.v = new Float32Array(n * 3); this.held = new Uint8Array(n);
  }
  tie(a: number, b: number, widen = 0, k = 1) { const p = this.p; this.ties.push(a, b, hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), widen, k); }
  hold(i: number, at: V) { this.held[i] = 1; at.toArray(this.p, i * 3); }
  rest() { this.p.set(this.home); this.v.fill(0); }

  carry(d: V, turn: number) {
    const s = sin(-turn), c = cos(-turn), { p, v } = this;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], z = p[i + 2], a = v[i], b = v[i + 2];
      p[i] = x * c + z * s - d.x; p[i + 1] -= d.y; p[i + 2] = z * c - x * s - d.z;
      v[i] = a * c + b * s; v[i + 2] = b * c - a * s;
    }
  }

  step(h: number, wind: V, drag: number, balls: number[], wide = 0, heavy = 9.8, rounds = 3) {
    const { p, v, was, held, ties } = this, k = 1 - Math.exp(-drag * h);
    for (let i = 0, j = 0; i < this.n; i++, j += 3) {
      if (held[i]) continue;
      v[j] += (wind.x - v[j]) * k; v[j + 1] += (wind.y - v[j + 1]) * k - heavy * h; v[j + 2] += (wind.z - v[j + 2]) * k;
      for (let a = 0; a < 3; a++) { was[j + a] = p[j + a]; p[j + a] += v[j + a] * h; }
    }
    for (let r = 0; r < rounds; r++) {
      for (let t = 0; t < ties.length; t += 5) {
        const a = ties[t] * 3, b = ties[t + 1] * 3, ha = held[ties[t]], hb = held[ties[t + 1]];
        if (ha && hb) continue;
        const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6;
        const f = ((d - ties[t + 2] * (1 + ties[t + 3] * wide)) / d) * ties[t + 4], fa = ha ? 0 : hb ? f : f * 0.5, fb = hb ? 0 : ha ? f : f * 0.5;
        p[a] += x * fa; p[a + 1] += y * fa; p[a + 2] += z * fa;
        p[b] -= x * fb; p[b + 1] -= y * fb; p[b + 2] -= z * fb;
      }
      for (let i = 0, j = 0; i < this.n; i++, j += 3) {
        if (held[i]) continue;
        for (let b = 0; b < balls.length; b += 4) {
          const x = p[j] - balls[b], y = p[j + 1] - balls[b + 1], z = p[j + 2] - balls[b + 2], d = x * x + y * y + z * z, R = balls[b + 3];
          if (d < R * R && d > 0) { const f = R / Math.sqrt(d); p[j] = balls[b] + x * f; p[j + 1] = balls[b + 1] + y * f; p[j + 2] = balls[b + 2] + z * f; }
        }
      }
    }
    for (let i = 0, j = 0; i < this.n; i++, j += 3) if (!held[i]) for (let a = 0; a < 3; a++) v[j + a] = clamp((p[j + a] - was[j + a]) / h, -30, 30);
  }
}

const VERT = `
attribute vec2 aKind; varying vec2 vK, vPage; varying vec3 vRest;
uniform vec4 uSway; uniform vec3 uSmear, uTint;
void stir(inout vec3 p, vec3 n) {
  p += (uSway.xyz + vec3(sin(uTime * 7. + position.x * 31. + position.y * 19.), sin(uTime * 5. + position.z * 23.) * .5, cos(uTime * 6. + position.y * 27.)) * uSway.w) * aKind.y;
#ifdef USE_SKINNING
  float back = dot(n, uSmear);
  p += uSmear * smoothstep(0., .16, back) * (.1 + .9 * hash1(floor(position.xy * 55.)));
#endif
}
`;
const PAINT = CEL_HEAD + `
uniform sampler2D uFace; uniform vec3 uTint; uniform vec2 uHero;
`;
const COLOUR = `@
  int kind = int(vK.x + .5); vec3 base = diffuseColor.rgb; vec2 u = vPage;
  vec2 f = vec2(vRest.x / .23 + .5, (vRest.y - 1.375) / .23), fx = dFdx(f) / vec2(3., 2.), fy = dFdy(f) / vec2(3., 2.);
  float ux = fwidth(u.x), uy = fwidth(u.y);
  if (kind <= 1) {
    burn = vec3(.9, .6, .62); shift = kind == 1 ? .26 : .04; if (kind == 1) rimmed = .4;
    if (kind == 1 && vRest.z > 0. && f.x > 0. && f.x < 1. && f.y > 0. && f.y < 1.) base = textureGrad(uFace, (vec2(mod(uHero.x, 3.), 1. - floor(uHero.x / 3.)) + f) / vec2(3., 2.), fx, fy).rgb;
    if (kind == 0 && vRest.y > 1.28) base *= mix(vec3(1.), burn * .92, smoothstep(1.352, 1.362, vRest.y + vRest.z * .22));
  } else if (kind == 2) {
    burn = vec3(.5, .44, .78); rimmed = .22;
    float strand = .5 + .5 * sin(u.x * 18.85 + vRest.y * 9.), tip = smoothstep(.5, 1., u.y);
    base *= .86 + .3 * strand;
    base = mix(base, uTint * .8, tip * tip * .85);
    own = uTint * pow(tip, 3.) * (.1 + .3 * uNight + uHero.y * .5);
    vec3 h = vRest - vec3(0., 1.518, -.006); float az = atan(h.x, -h.z), e = atan(h.y, length(h.xz)), jag = abs(fract(az * 3.3) - .5) * .2 + abs(fract(az * 7.7 + .3) - .5) * .09;
    gloss = step(1.5, vRest.y) * step(-.15, vRest.z) * smoothstep(.0, .025, .075 - abs(e - .8 + jag - normalize(cameraPosition - uPlayer).y * .35)) * .9;
  } else if (kind == 3) {
    burn = vec3(.74, .68, .92);
    float many = vRest.y < .8 ? 44. : 14., cell = abs(fract(u.x * many) - .5) * 2.;
    float band = smoothstep(uy, -uy, abs(u.y - .955) - .024), gold = max(line(u.y, .99, .009), line(u.y, .921, .005)), seed = smoothstep(.12, -.12, cell * .8 + abs(u.y - .955) * 44. - .72), dot_ = smoothstep(.1, -.1, length(vec2(cell, (u.y - .9) * 110.)) - .55);
    base = mix(base, uTint * .62, band); base = mix(base, vec3(1., .95, .82), band * seed); base = mix(base, vec3(.92, .62, .2), max(gold, dot_ * .85));
    own = uTint * band * uNight * .12;
    float x = abs(vRest.x), y = vRest.y, body = step(x, .15) * step(1.02, y);
    if (many > 14. || body > .5) {
      float slit = line(vRest.x, 0., .0022) * step(1.16, y) * step(0., vRest.z), hem = max(line(x, .0165, .0022) * step(1.155, y), line(y, 1.155, .0022) * step(x, .0165)) * step(0., vRest.z), neck = smoothstep(1.314, 1.316, y);
      float stud = smoothstep(.0052, .0036, length(vec2(vRest.x, mod(y - 1.18, .042) - .021))) * step(1.17, y) * step(y, 1.29) * step(0., vRest.z);
      base = mix(base, uTint * .62, neck); base = mix(base, vec3(.92, .62, .2), max(max(hem, stud), line(y, 1.314, .003)));
      base *= mix(vec3(1.), burn, max(slit, smoothstep(.112, .118, x) * step(y, 1.262) * step(1.03, y)));
    }
    float gather = max(max(smoothstep(.07, .0, abs(y - 1.03)), smoothstep(.09, .0, y - .88) * step(.86, y)), smoothstep(.05, .0, abs(y - 1.255)) * smoothstep(.1, .13, x)), crease = abs(vnoise(vec2(u.x * (many > 14. ? 26. : 9.) + vRest.y * 6., vRest.y * 17. + u.x * 5.)) - .5);
    base *= mix(vec3(1.), burn, smoothstep(.035, .02, crease) * smoothstep(.3, .75, gather) * .8);
  } else if (kind == 4) { burn = vec3(.52, .5, .86); base *= mix(vec3(1.), burn * 1.1, smoothstep(.61, .64, vnoise(vec2(u.x * 14. + vRest.y * 9., vRest.y * 15.))) * smoothstep(.12, .03, min(abs(vRest.y - .44), abs(vRest.y - .28)))); }
  else if (kind == 5) { burn = vec3(.62, .46, .62); base *= .9 + .2 * vfbm(vRest.xy * 60.); }
  else if (kind == 6) { burn = vec3(.62, .4, .36); gloss = 2.; }
  else if (kind == 7) {
    burn = vec3(.66, .3, .46); shift = .1;
    if (u.y > .5) base = mix(base, vec3(1., .82, .5), max(line(u.y, .9, .008), line(u.y, .93, .004)));
  } else if (kind == 8) { base = uTint * .9; burn = vec3(.7, .7, .95); own = uTint * (.3 + uHero.y * 1.3 + uNight * .35); }
  else {
    burn = vec3(.6, .52, .86);
    float side = min(u.x, 1. - u.x) * .56, low = (1. - u.y) * .66, rim = min(side, low), ry = fwidth(rim) + 1e-4;
    base = uTint * mix(.86, .62, u.y) + .015;
    if (!gl_FrontFacing) base = base * .4 + vec3(.03, .02, .08);
    else {
      float gold = max(line(rim, .008, .0065), line(rim, .043, .0028)), along_ = side < low ? u.y * 30. : u.x * 25., cell = abs(fract(along_) - .5) * 2.;
      float leaf = smoothstep(.12, -.12, abs(rim - .026) * 150. + cell * 1.2 - 1.15) * step(rim, .043);
      vec2 q = vec2((u.x - .5) * mix(.34, .62, u.y), (u.y - .6) * .66); float r = length(q), a = atan(q.y, q.x), petal = r - .098 * (.3 + .7 * pow(abs(sin(a * 2.)), .62));
      float wheel = max(line(petal, 0., .0032), max(line(petal, -.016, .0018) * step(.03, r), max(line(r, .02, .003), smoothstep(ry, -ry, r - .009))));
      base = mix(base, vec3(1., .8, .42), max(gold, max(leaf, wheel)) * .92);
      own = vec3(1., .7, .3) * max(leaf, wheel) * uNight * .18;
    }
  }
  diffuseColor.rgb = base;`;
const COLS = 13, ROWS = 12, ROPE = 13;
const GRIP = new THREE.Vector3(-0.019, -0.083, 0.002), FIST = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0));
const TIP = new THREE.Vector3(0, 0.835, -0.125);

export class Spirit {
  group = new THREE.Group();
  pos = this.group.position;
  vel = new THREE.Vector3();
  yaw = 0;
  grounded = true;
  gliding = false;
  dashLeft = 0;
  dashWait = 0;
  lamps = 5;
  safe = 0;
  draw = 0;
  lift = 0;
  solids: { x: number; z: number; r: number; top: number }[] = [];
  grown = 1;
  mood = -1;
  ride: { yaw: number; tilt: THREE.Quaternion } | null = null;
  gaze = new THREE.Vector2();
  private wantJump = 0;
  private airTime = 0;
  private sink = 0;
  private sinkSpeed = 0;
  private kick = 0;
  private hold = 0;
  private drawn = 0;
  private blink = 3;
  private stride = 0;
  private w = { run: 0, air: 0, glide: 0, aim: 0, dash: 0, up: 0, bank: 0, fwd: 0, side: 0 };
  private foot = [0, 0];
  private big = 1;
  private body = new THREE.Group();

  private at = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private turn = JOINTS.map(() => new THREE.Quaternion());
  private home = JOINTS.map(([, x, y, z]) => new THREE.Vector3(x, y, z));
  private off = JOINTS.map(([p, x, y, z]) => (p < 0 ? new THREE.Vector3(x, y, z) : new THREE.Vector3(x - JOINTS[p][1], y - JOINTS[p][2], z - JOINTS[p][3])));
  private bones = JOINTS.map(() => new THREE.Bone());
  private unbend = JOINTS.map(() => new THREE.Quaternion());

  private look = { uFace: { value: null as THREE.Texture | null }, uTint: { value: new THREE.Color(1, 1, 1) }, uHero: { value: new THREE.Vector2() }, uSway: { value: new THREE.Vector4(0, 0, 0, 0.004) }, uSmear: { value: new THREE.Vector3() } };
  private worn: THREE.Object3D[] = [];
  private bow = new THREE.Group();
  private strings: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private nock: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private charge = halo(0.3);
  private aura = halo(3.4);
  private lamp = new THREE.Group();
  private flame = halo(0.6);

  private last = new THREE.Vector3(0, -999, 0);
  private lastYaw = 0;
  private cape: Soft;
  private scarf: Soft;
  private tail: Soft;
  private swing: Soft;
  private capeMesh: THREE.Mesh;
  private scarfMesh: THREE.Mesh;

  constructor(scene: THREE.Scene, private field: Field) {
    this.look.uFace.value = faceSheet(640);
    const avoid = THREE.ShaderChunk.shadowmap_vertex.replace('shadowWorldPosition = worldPosition +', 'shadowWorldPosition = vec4(uSun * 1.2, 0.) + worldPosition +');
    const paint = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'archer', {
      uniforms: this.look, vHead: VERT, fHead: PAINT,
      v: { begin_vertex: '@\nvK = aKind; vPage = uv; vRest = position;', skinning_vertex: '@\nstir(transformed, objectNormal);', shadowmap_vertex: avoid },
      f: { color_fragment: COLOUR, lights_fragment_begin: CEL },
    });
    const ink = contour(this.look, VERT, 'stir(transformed, objectNormal);', 'abs(aKind.x - 8.) < .5 ? uTint : color');
    for (const i of [ARM, ARM + 3, LEG, LEG + 3]) for (const j of [i, i + 1]) this.along(v1.copy(this.off[j + 1]).normalize(), AHEAD, this.unbend[j]).invert();
    const skeleton = new THREE.Skeleton(this.bones, this.home.map((p) => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
    const dress = (g: THREE.BufferGeometry, boned: boolean, to: THREE.Object3D) => [paint, ink].map((m) => {
      const mesh = boned ? new THREE.SkinnedMesh(g, m) : new THREE.Mesh(g, m);
      if (mesh instanceof THREE.SkinnedMesh) { mesh.bindMode = THREE.DetachedBindMode; mesh.bind(skeleton, new THREE.Matrix4()); }
      mesh.frustumCulled = false;
      mesh.castShadow = m === paint;
      to.add(mesh);
      return mesh;
    });
    dress(archer(), true, this.body);
    this.worn.push(...dress(gear(), true, this.body));
    dress(bow(), false, this.bow);

    const thread = new THREE.CylinderGeometry(0.0028, 0.0028, 1, 5, 1, true).translate(0, 0.5, 0), glow = () => new THREE.MeshBasicMaterial();
    for (const k of [1, -1]) { const s = new THREE.Mesh(thread, k > 0 ? glow() : this.strings[0].material); s.position.copy(TIP).setY(TIP.y * k); this.strings.push(s); }
    const vane = (a: number) => { const g = new THREE.PlaneGeometry(0.045, 0.15, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - p.getX(i) * 1.4); return g.translate(0.024, 0.1, 0).rotateY(a); };
    this.nock = new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.006, 0.006, 0.78, 6).translate(0, 0.39, 0), new THREE.OctahedronGeometry(0.05).scale(0.55, 1.9, 0.55).translate(0, 0.82, 0), ...[0, 2.094, 4.189].map(vane)].map((g) => (g.index ? g.toNonIndexed() : g))).rotateX(PI / 2), glow());
    this.nock.material.side = THREE.DoubleSide;
    this.bow.add(...this.strings, this.nock, this.charge);

    dress(lantern(), false, this.lamp);
    const fire = new THREE.Mesh(new THREE.OctahedronGeometry(0.034, 2).scale(0.8, 1.15, 0.8).translate(0, -0.142, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb35c).multiplyScalar(2.6) }));
    this.flame.position.y = -0.14;
    this.flame.material.color.setRGB(0.5, 0.26, 0.09);
    this.lamp.add(fire, this.flame);

    const cell = (i: number): [number, number, number] => {
      const u = ((i % COLS) / (COLS - 1)) * 2 - 1, t = ((i / COLS) | 0) / (ROWS - 1), a = u * 1.12, r = 0.125 + 0.165 * t;
      return [sin(a) * r * 1.22, 1.325 - 0.022 * u * u * (1 - t) - 0.66 * t, -cos(a) * r * 0.86 + 0.012];
    };
    this.cape = new Soft(COLS * ROWS, cell);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const k = j * COLS + i, t = j / (ROWS - 1);
      if (i < COLS - 1) this.cape.tie(k, k + 1, t * 1.1);
      if (j < ROWS - 1) this.cape.tie(k, k + COLS, j ? 0.35 : 0);
      if (i < COLS - 1 && j < ROWS - 1) { this.cape.tie(k, k + COLS + 1, t * 0.72, 0.4); this.cape.tie(k + 1, k + COLS, t * 0.72, 0.4); }
      if (i < COLS - 2) this.cape.tie(k, k + 2, t * 1.1, 0.12);
      if (j < ROWS - 2) this.cape.tie(k, k + COLS * 2, j ? 0.35 : 0, 0.2);
    }
    const sheet = (points: Float32Array, uv: number[], index: number[], kind: number) => {
      const g = new THREE.BufferGeometry(), n = points.length / 3;
      g.setAttribute('position', new THREE.BufferAttribute(points, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      tone.set(kind === RED ? 0xe23a33 : 0xffffff);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [tone.r, tone.g, tone.b]).flat(), 3));
      g.setAttribute('aKind', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [kind, 0]).flat(), 2));
      g.setIndex(index);
      const m = new THREE.Mesh(g, paint);
      m.frustumCulled = false; m.castShadow = true;
      this.body.add(m);
      this.worn.push(m);
      return m;
    };
    this.capeMesh = sheet(this.cape.p, Array.from({ length: COLS * ROWS }, (_, i) => [(i % COLS) / (COLS - 1), ((i / COLS) | 0) / (ROWS - 1)]).flat(), Array.from({ length: (COLS - 1) * (ROWS - 1) }, (_, i) => { const a = i + ((i / (COLS - 1)) | 0), b = a + COLS; return [a, a + 1, b, a + 1, b + 1, b]; }).flat(), CAPE);
    this.scarf = new Soft(ROPE, (i) => [0.035, 1.33 - i * 0.03, -0.09 - i * 0.075]);
    this.scarfMesh = sheet(new Float32Array(ROPE * 6), Array.from({ length: ROPE * 2 }, (_, i) => [i % 2, 0.5 + ((i >> 1) / (ROPE - 1)) * 0.5]).flat(), Array.from({ length: ROPE - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat(), RED);
    this.tail = new Soft(5, (i) => (i < 4 ? [JOINTS[TAIL + i][1], JOINTS[TAIL + i][2], JOINTS[TAIL + i][3]] : TAIL_END));
    this.swing = new Soft(2, (i) => [QUIVER_FOOT[0], QUIVER_FOOT[1] - i * 0.17, QUIVER_FOOT[2]]);
    for (const [s, n] of [[this.scarf, ROPE], [this.tail, 5], [this.swing, 2]] as const) for (let i = 1; i < n; i++) { s.tie(i - 1, i); if (i > 1) s.tie(i - 2, i, 0, 0.25); }

    this.aura.position.y = 0.95;
    this.body.add(this.bow, this.lamp, this.aura);
    this.group.add(this.body);
    scene.add(this.group);
  }

  reset(x: number, z: number) {
    this.pos.set(x, this.field.groundAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.yaw = PI;
    this.lamps = 5;
    this.grown = 1;
    this.mood = -1;
    this.gaze.set(0, 0);
    this.safe = this.draw = this.dashLeft = this.dashWait = this.lift = this.wantJump = this.airTime = this.sink = this.sinkSpeed = this.kick = this.hold = 0;
    this.ride = null;
    this.last.y = -999;
  }

  move(dt: number, wish: V, jump: boolean, held: boolean, dash: boolean): 'jump' | 'land' | 'dash' | null {
    let did: 'jump' | 'land' | 'dash' | null = null;
    const deep = this.field.sample(this.field.depth, this.pos.x, this.pos.z);
    const top = (this.draw > 0 ? 3.6 : 6.6) * (deep > 0.5 ? 0.6 : 1);
    this.dashWait -= dt;
    this.wantJump = jump ? 0.14 : this.wantJump - dt;
    this.airTime = this.grounded ? 0 : this.airTime + dt;
    if (dash && wish.lengthSq() < 0.1) wish.set(sin(this.yaw), 0, cos(this.yaw));
    if (dash && this.dashWait <= 0) {
      this.dashLeft = 0.2;
      this.dashWait = 0.8;
      did = 'dash';
    }
    this.dashLeft -= dt;
    const speed = this.dashLeft > 0 ? 19 : top, grip = this.dashLeft > 0 ? 40 : this.grounded ? (wish.lengthSq() > 0.01 ? 11 : 15) : 4.5;
    this.vel.x = damp(this.vel.x, wish.x * speed, grip, dt);
    this.vel.z = damp(this.vel.z, wish.z * speed, grip, dt);
    if (this.wantJump > 0 && this.airTime < 0.1) { this.vel.y = 8.2; this.grounded = false; this.airTime = 1; this.wantJump = 0; did = 'jump'; }
    this.vel.y -= 21 * dt;
    const rise = held ? this.field.updraft(this.pos.x, this.pos.z) * (1 - smooth(10, 15, this.pos.y - this.field.groundAt(this.pos.x, this.pos.z))) : 0;
    this.gliding = held && this.vel.y < (rise > 0 ? 7 : -1.6);
    if (this.gliding) this.vel.y = damp(this.vel.y, -1.9 + rise * 9.5, rise > 0 ? 7 : 10, dt);

    this.pos.addScaledVector(this.vel, dt);
    for (const s of this.solids) {
      const dx = this.pos.x - s.x, dz = this.pos.z - s.z, near = s.r + 0.38, d = dx * dx + dz * dz;
      if (d > near * near || d === 0 || this.pos.y > s.top) continue;
      const k = near / Math.sqrt(d);
      this.pos.x = s.x + dx * k;
      this.pos.z = s.z + dz * k;
    }
    const r = hypot(this.pos.x, this.pos.z);
    if (r > 80) { this.pos.x *= 80 / r; this.pos.z *= 80 / r; }
    const floor = this.field.groundAt(this.pos.x, this.pos.z) + max(0, deep - 0.55);
    if (this.pos.y <= floor || (this.grounded && this.vel.y <= 0 && this.pos.y - floor < 0.45)) {
      if (!this.grounded && this.vel.y < -4) { did = 'land'; this.sinkSpeed = max(-9, this.vel.y * 0.85); }
      if (this.grounded && abs(this.pos.y - floor) > 0.2) this.lift = clamp(this.lift + this.pos.y - floor, -0.7, 0.7);
      this.pos.y = floor;
      this.vel.y = 0;
      this.grounded = true;
    } else this.grounded = false;
    this.lift = damp(this.lift, 0, 13, dt);
    this.safe -= dt;
    return did;
  }

  bounce() {
    this.vel.y = 15.5;
    this.grounded = false;
    this.airTime = 1;
    this.lift = 0;
  }

  loose() { this.kick = 1; this.hold = 0.42; }

  private along(d: V, front: V, out: THREE.Quaternion) {
    const y = v2.copy(d).negate(), z = v3.copy(front).addScaledVector(y, -front.dot(y)).normalize();
    return out.setFromRotationMatrix(m1.makeBasis(v4.crossVectors(y, z), y, z));
  }
  private joint(j: number, x: number, y: number, z: number) {
    const p = JOINTS[j][0], q = this.turn[p];
    this.at[j].copy(this.off[j]).applyQuaternion(q).add(this.at[p]);
    this.turn[j].copy(q).multiply(spin(x, y, z));
  }
  private reach(j: number, target: V, front: V) {
    const { at, turn, off, unbend } = this, p = JOINTS[j][0], S = at[j].copy(off[j]).applyQuaternion(turn[p]).add(at[p]);
    const a = off[j + 1].length(), b = off[j + 2].length(), d = v1.subVectors(target, S), far = clamp(d.length(), 0.12, (a + b) * 0.998);
    d.normalize();
    const c = clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1), bendTo = v2.copy(front).addScaledVector(d, -front.dot(d)).normalize(), knee = j >= LEG ? 1 : -1;
    at[j + 1].copy(S).addScaledVector(d, a * c).addScaledVector(bendTo, knee * a * Math.sqrt(1 - c * c));
    at[j + 2].copy(S).addScaledVector(d, far);
    this.along(v1.subVectors(at[j + 1], S).normalize(), front, turn[j]).multiply(unbend[j]);
    this.along(v1.subVectors(at[j + 2], at[j + 1]).normalize(), front, turn[j + 1]).multiply(unbend[j + 1]);
    turn[j + 2].copy(turn[j + 1]);
  }
  private on(j: number, x: number, y: number, z: number, out: V) { return out.set(x, y, z).sub(this.home[j]).applyQuaternion(this.turn[j]).add(this.at[j]); }

  pose(dt: number, time: number, face: number, season: Season, pitch = 0) {
    const { w, at, turn, vel, look } = this, tint = TINT[season], d = this.draw, ride = this.ride, sit = +!!ride, flat = ride ? 0 : hypot(vel.x, vel.z), scale = lerp(0.62, 1, this.grown);
    const veer = Math.atan2(sin(face - this.yaw), cos(face - this.yaw)), turned = veer * (1 - Math.exp(-dt * 13));
    this.yaw += turned;
    if (ride) this.group.quaternion.setFromAxisAngle(UP, ride.yaw).multiply(ride.tilt).multiply(q1.setFromAxisAngle(UP, -ride.yaw)); else this.group.quaternion.identity();
    const rel = ride ? clamp(Math.atan2(sin(ride.yaw - this.yaw), cos(ride.yaw - this.yaw)), -1.5, 1.5) : 0;
    const ahead = new THREE.Vector3(sin(this.yaw) * cos(pitch), sin(pitch), cos(this.yaw) * cos(pitch)).applyQuaternion(q1.copy(this.group.quaternion).invert()).applyAxisAngle(UP, -this.yaw);
    const local = v1.set(ride ? 0 : vel.x, 0, ride ? 0 : vel.z).applyAxisAngle(UP, -this.yaw);

    const ease = (k: keyof typeof w, to: number, rate: number) => (w[k] = damp(w[k], to, rate, dt));
    const dashing = this.dashLeft > 0, up = d > 0 || (this.hold -= dt) > 0;
    const run = ease('run', this.grounded ? min(1.1, flat / 6.6) : 0, 12), air = ease('air', this.grounded ? 0 : 1, this.grounded ? 20 : 12), glide = ease('glide', this.gliding ? 1 : 0, 8);
    const aim = ease('aim', up ? 1 : 0, up ? 17 : 8), dash = ease('dash', dashing ? 1 : 0, dashing ? 34 : 9), rising = ease('up', smooth(-5, 4, vel.y), 10);
    const fwd = ease('fwd', local.z / 6.6, 10), side = ease('side', local.x / 6.6, 10), bank = ease('bank', clamp(turned / max(dt, 1e-3), -6, 6) * min(1, flat / 5), 8);
    this.kick = damp(this.kick, 0, 7, dt);
    this.sinkSpeed += (-this.sink * 230 - this.sinkSpeed * 21) * dt;
    this.sink = clamp(this.sink + this.sinkSpeed * dt, -0.3, 0.08);
    if (d > 0) this.drawn = d;
    this.stride = (this.stride + (dt * flat) / lerp(1.15, 2.45, min(1, flat / 6.6))) % 1;
    const still = 1 - min(1, run * 4) * (1 - sit), step = this.stride * PI * 2, sw = cos(step) * min(1, run * 1.4), breath = sin(time * 1.9), sway = sin(time * 0.62);

    const go = smooth(0.02, 0.28, run), mx = flat > 0.3 ? local.x / flat : 0, mz = flat > 0.3 ? local.z / flat : 1, feet: V[] = [], tips: number[] = [], heads: number[] = [], sy = sin(this.yaw), cy = cos(this.yaw);
    for (const [i, k] of [[0, 1], [1, -1]]) {
      const s = (this.stride + i * 0.5) % 1, ahead = 0.34 * min(1, run), behind = -0.5 * min(1, run);
      let z: number, y = 0, tip: number;
      if (s < 0.4) { const u = s / 0.4; z = lerp(ahead, behind, u); tip = lerp(-0.22, 0, min(1, u * 5)) + smooth(0.5, 1, u) * 0.95; }
      else { const u = (s - 0.4) / 0.6; z = lerp(behind, ahead, u * u * (3 - 2 * u)); y = sin(PI * u ** 0.78) * (0.1 + 0.3 * run); tip = lerp(0.95 + sin(PI * min(1, u * 2)) * 0.35, -0.22, smooth(0.3, 1, u)); }
      const f = new THREE.Vector3(lerp(k * (0.1 + aim * 0.02), k * 0.06, go) + mx * z * go, y * go, lerp(k * (0.035 + aim * 0.17), 0, go) + mz * z * go);
      const x0 = f.x * cy + f.z * sy, z0 = f.z * cy - f.x * sy;
      this.foot[i] = damp(this.foot[i], this.grounded && !ride ? clamp((this.field.groundAt(this.pos.x + x0 * scale, this.pos.z + z0 * scale) - this.pos.y) / scale, -0.24, 0.26) : 0, 16, dt);
      f.y += this.foot[i] + max(0, sin(tip * go)) * 0.115 + 0.085;
      tip *= go;
      const lead = i === 0;
      f.lerp(v2.set(k * 0.09, lead ? lerp(0.26, 0.42, rising) : lerp(0.13, 0.12, rising), lead ? lerp(0.12, 0.17, rising) : lerp(-0.16, -0.3, rising)), air);
      f.lerp(v2.set(k * 0.075, (lead ? 0.2 : 0.3) + sin(time * 2.6 + i * 2) * 0.03, lead ? -0.36 : -0.46), glide);
      f.lerp(v2.set(k * 0.09, lead ? 0.2 : 0.24, lead ? 0.42 : -0.62), dash);
      if (ride) f.set(k * 0.35, 0.19, -0.05).applyAxisAngle(UP, rel);
      tips.push(ride ? -0.15 : lerp(lerp(lerp(tip, lead ? 0.45 : 0.95, air), 1.15, glide), lead ? -0.1 : 1.1, dash));
      heads.push(ride ? rel + k * 0.3 : lerp(k * lerp(0.26, 0.04, go), lead ? -0.35 : -1.15, aim * (1 - go) * (1 - air)));
      feet.push(f);
    }

    const twist = aim * (1 - dash), lean = 0.2 * fwd * (1 - aim * 0.7) + glide * 0.5 + dash * 0.75 + air * (1 - glide) * 0.08 * (1 - rising) - this.sink * 1.6 - this.kick * 0.05, low = min(0, this.foot[0], this.foot[1]);
    at[HIPS].set(
      still * (0.014 + sway * 0.008) * (1 - aim),
      0.86 + low * 0.75 + this.sink + this.lift / scale - 0.045 * min(1, run) - cos((this.stride - 0.2) * PI * 4) * 0.036 * min(1, run) * (1 - air) - twist * 0.035 - dash * 0.16 + breath * 0.003 * still,
      -lean * 0.12,
    );
    const post = sit * (0.1 + 0.16 * smooth(8, 24, vel.length()) * (1 - aim * 0.7)), wring = sit * (-rel - twist * 1.22);
    if (ride) at[HIPS].set(0, 0.8 + this.sink * 0.4, -0.02);
    turn[HIPS].copy(spin(lean * 0.55 + post, sit * rel - 0.17 * sw * (1 - aim) - twist * 0.5 * (1 - sit), -side * 0.08 - bank * 0.035 + still * (0.025 + sway * 0.012) * (1 - aim)));
    this.joint(SPINE, lean * 0.25 + still * 0.01 + post * 0.6, 0.16 * sw * (1 - aim) + wring * 0.45 - twist * 0.3 * (1 - sit), -side * 0.04 - bank * 0.02 - still * 0.02 * (1 - aim));
    this.joint(CHEST, lean * 0.2 + breath * 0.014 * (1 - run) - rising * air * 0.1 + post * 0.3, 0.2 * sw * (1 - aim) + wring * 0.55 - twist * 0.42 * (1 - sit), -side * 0.03 - bank * 0.015 - still * 0.018 * (1 - aim) + this.kick * 0.03);
    const head = q1.setFromEuler(e1.set(-pitch * lerp(0.3, 0.72, aim) + lean * 0.22 - this.gaze.y + breath * 0.008 + this.sink * 0.5, this.gaze.x + still * (1 - aim) * sin(time * 0.37) * sin(time * 0.23 + 1) * 0.3, -side * 0.03 - bank * 0.02 + aim * 0.07 + still * sway * 0.02));
    at[NECK].copy(this.off[NECK]).applyQuaternion(turn[CHEST]).add(at[CHEST]);
    turn[NECK].copy(turn[CHEST]).slerp(head, 0.5);
    at[HEAD].copy(this.off[HEAD]).applyQuaternion(turn[NECK]).add(at[NECK]);
    turn[HEAD].setFromEuler(e1);

    for (const [i, k] of [[0, 1], [1, -1]]) {
      const j = LEG + i * 3;
      this.reach(j, feet[i], v4.set(ride ? k * 0.75 : k * 0.14 + sin(heads[i]) * 0.8, 0, 1).applyQuaternion(turn[HIPS]).clone());
      turn[j + 2].copy(spin(tips[i], heads[i], 0));
    }

    const chest = turn[CHEST], rest = q1.setFromEuler(e1.set(lerp(lerp(1.0, 1.3, min(1, run)), 1.35, max(glide, dash)) - sw * 0.12 + air * 0.1, lerp(0.12, 0.3, glide), lerp(-0.12, -0.3, run))).clone().premultiply(chest);
    const aimed = new THREE.Quaternion().setFromEuler(e1.set(-Math.asin(clamp(ahead.y, -1, 1)) - this.kick * 0.16, Math.atan2(ahead.x, ahead.z), -0.1)), q = rest.slerp(aimed, aim);
    const arm = (k: number, s: number) => {
      const t = v1.set(k * (0.092 + breath * 0.003), -0.438 + breath * 0.004, 0.05);
      const f = s * 0.5 + 0.5;
      t.lerp(v2.set(k * lerp(0.13, -0.05, f), lerp(-0.27, -0.19, f) - sin(f * PI) * 0.11, lerp(-0.25, 0.3, f)), min(1, run * 1.3) * (k > 0 ? 0.62 : 1));
      t.lerp(v2.set(k * lerp(0.36, 0.24, rising), lerp(0.02, k > 0 ? -0.16 : 0.1, rising), lerp(-0.08, k > 0 ? -0.2 : 0.24, rising)), air * (1 - glide));
      t.lerp(v2.set(k * 0.37, 0.2 + sin(time * 3.1 + k) * 0.015, -0.05), glide);
      if (ride) t.copy(k < 0 ? v2.set(0.1, -0.25, 0.32) : v2.set(0.2, -0.27, 0.16));
      if (k < 0 && this.grown < 0.4) t.lerp(v2.set(-0.05, -0.2, 0.3), 0.92);
      return t.lerp(v2.set(k * 0.16, -0.14, -0.38), dash).applyQuaternion(chest).add(v3.copy(this.off[k > 0 ? ARM : ARM + 3]).applyQuaternion(chest).add(at[CHEST])).clone();
    };
    const left = arm(1, -sw), right = arm(-1, sw), fist = new THREE.Quaternion().copy(q).multiply(FIST);
    const aimGrip = at[CHEST].clone().add(v2.set(0.012, 0.165, 0)).addScaledVector(ahead, 0.655 + this.kick * 0.03);
    left.lerp(v2.copy(GRIP).applyQuaternion(fist).negate().add(aimGrip), aim);
    this.reach(ARM, left, v1.set(lerp(-0.35, -0.75, aim), lerp(0.15, 0.5, max(aim, glide)), lerp(1, 0.25, aim)).applyQuaternion(aim > 0.5 ? q1.identity() : chest).clone());
    turn[ARM + 2].slerp(fist, max(aim, 0.75));
    this.bow.quaternion.copy(turn[ARM + 2]).multiply(q1.copy(FIST).invert());
    this.bow.position.copy(GRIP).applyQuaternion(turn[ARM + 2]).add(at[ARM + 2]);

    const pull = d > 0 ? lerp(-0.125, -0.6, d) : -0.125 + sin(time * 85) * this.kick ** 2 * 0.035, gone = d > 0 ? 0 : 1 - this.kick;
    const hook = v1.set(-0.012, 0, d > 0 ? pull : lerp(-0.125, -0.6, this.drawn)).applyQuaternion(this.bow.quaternion).add(this.bow.position).addScaledVector(ahead, -0.085).add(v2.set(-0.16, -0.03, -0.17).multiplyScalar(gone));
    right.lerp(hook, aim * (d > 0 ? 1 : smooth(0, 0.35, aim)));
    this.reach(ARM + 3, right, v1.set(lerp(0.35, 0.8, aim), lerp(0.15, -0.12, aim) + glide * 0.35, lerp(1, 0.55, aim)).applyQuaternion(aim > 0.5 ? q1.identity() : chest).clone());
    turn[ARM + 5].slerp(fist, aim * 0.85);

    this.big = 1.06 + (1 - this.grown) * 0.26;
    this.drape(dt, time, scale);

    const big = v4.setScalar(this.big), one = v3.setScalar(1);
    this.bones.forEach((b, i) => b.matrixWorld.compose(at[i], turn[i], i === HEAD || i >= TAIL ? big : one));

    const b = this.body;
    b.rotation.y = this.yaw;
    b.visible = this.safe <= 0 || sin(time * 40) > -0.3;
    this.group.scale.setScalar(scale);
    this.bow.visible = this.grown > 0.4;
    for (const o of this.worn) o.visible = this.grown >= 1;

    look.uTint.value.lerp(tint, 1 - Math.exp(-dt * 7));
    if ((this.blink -= dt) < 0) this.blink = 1.8 + Math.random() * 3.4;
    const set = this.mood >= 0 ? this.mood : aim > 0.4 || dash > 0.3 ? FIRM : CALM;
    look.uHero.value.set(set !== CALM && set !== FIRM ? set : this.blink < 0.09 ? SHUT : this.blink < 0.14 ? HALF : set, d);
    U.uLamp.value.set(0, -0.14, 0, 0).applyMatrix4(m1.compose(this.lamp.position, this.lamp.quaternion, one));
    v1.set(U.uLamp.value.x, U.uLamp.value.y, U.uLamp.value.z).multiplyScalar(scale).applyAxisAngle(UP, this.yaw).add(this.pos);
    U.uLamp.value.set(v1.x, v1.y, v1.z, 0.3 + U.uNight.value * 1.5 + d * 0.3);
    U.uLampCol.value.copy(WARM).lerp(tint, d * 0.7);
    this.aura.material.color.copy(tint).multiplyScalar(0.03 + d * 0.08 + max(0, this.dashLeft) * 1.4);
    const flicker = 0.9 + 0.1 * sin(time * 13) * sin(time * 7.3);
    this.flame.scale.setScalar((0.42 + U.uNight.value * 0.5) * flicker);

    this.strings.forEach((s) => {
      v1.set(0, 0, pull).sub(s.position);
      s.scale.y = v1.length();
      s.quaternion.setFromUnitVectors(UP, v1.normalize());
      s.material.color.copy(WHITE).lerp(tint, 0.5).multiplyScalar(0.9 + d * 2);
    });
    this.nock.visible = this.charge.visible = d > 0;
    this.nock.position.z = pull;
    this.nock.material.color.copy(tint).multiplyScalar(1.2 + d * 2.4);
    this.charge.position.z = pull + 0.84;
    this.charge.scale.setScalar(0.2 + d * 0.55 + (d >= 1 ? sin(time * 18) * 0.07 : 0));
    this.charge.material.color.copy(tint).multiplyScalar(d * d * 1.7);
  }

  private tailRest(i: number, out: V) { return (i < 4 ? out.copy(this.home[TAIL + i]) : out.set(...TAIL_END)).sub(this.home[HEAD]).multiplyScalar(this.big).applyQuaternion(this.turn[HEAD]).add(this.at[HEAD]); }

  private drape(dt: number, time: number, scale: number) {
    const { cape, scarf, tail, swing, at, turn, w, look } = this, fresh = this.last.y < -900, soft = [cape, scarf, tail, swing];
    const ride = this.ride, moved = v1.subVectors(this.pos, this.last).applyAxisAngle(UP, -this.yaw).divideScalar(scale).multiplyScalar(ride ? 0.36 : 1), by = this.yaw - this.lastYaw;
    if (fresh) for (const s of soft) s.rest();
    else if (moved.length() < 3) for (const s of soft) s.carry(moved, by);
    this.last.copy(this.pos);
    this.lastYaw = this.yaw;

    const fast = min(12, this.vel.length()), wind = v1.set(1.1 + sin(time * 0.9) * 0.7, 0.15 + sin(time * 1.7) * 0.25, 0.8 + sin(time * 1.3 + 1) * 0.6).applyAxisAngle(UP, -this.yaw).clone();
    const ball = (j: number, x: number, y: number, z: number, r: number) => { this.on(j, x, y, z, v2); return [v2.x, v2.y, v2.z, r]; };
    const trunk = [...ball(CHEST, 0.06, 1.23, 0.0, 0.128), ...ball(CHEST, -0.06, 1.23, 0.0, 0.128), ...ball(SPINE, 0, 1.07, 0.005, 0.118), ...ball(HIPS, 0.05, 0.93, 0, 0.12), ...ball(HIPS, -0.05, 0.93, 0, 0.12), ...ball(HIPS, 0.05, 0.78, 0.0, 0.142), ...ball(HIPS, -0.05, 0.78, 0.0, 0.142), ...ball(LEG, 0.086, 0.62, 0, 0.115), ...ball(LEG + 3, -0.086, 0.62, 0, 0.115), ...(ride ? [-0.28, -0.62].flatMap((z) => { v2.set(0, 0.45, z).applyAxisAngle(UP, Math.atan2(sin(ride.yaw - this.yaw), cos(ride.yaw - this.yaw))); return [v2.x, v2.y, v2.z, 0.33]; }) : [])];
    const skull = [...ball(HEAD, 0, 1.5, 0, 0.142), ...trunk];

    const steps = fresh ? 45 : clamp(Math.round(dt * 60), 1, 3), h = fresh ? 1 / 60 : dt / steps, open = w.glide;
    for (let k = 0; k < COLS * 2; k++) {
      const u = ((k % COLS) / (COLS - 1)) * 2 - 1, second = k >= COLS;
      this.on(CHEST, u * (second ? 0.172 : 0.142), second ? 1.268 - 0.012 * u * u : 1.338 - 0.012 * u * u, second ? -0.112 + 0.05 * u * u : -0.082 + 0.06 * u * u, v2);
      cape.hold(k, v2);
    }
    scarf.hold(0, this.on(CHEST, 0.045, 1.345, -0.082, v2));
    tail.hold(0, this.tailRest(0, v2));
    if (this.grown < 0.4) swing.hold(0, v2.set(0, -0.09, 0).applyQuaternion(turn[ARM + 5]).add(at[ARM + 5])); else swing.hold(0, this.on(HIPS, ...QUIVER_FOOT, v2));
    if (dt > 0) for (let n = 0; n < steps; n++) {
      const t = time + n * h, k = (0.6 + fast * 1.5) * h;
      for (let i = COLS * 2; i < COLS * ROWS; i++) { const r = (i / COLS) | 0, c = i % COLS, a = sin(t * (3 + fast * 1.1) - r * 0.75 + c * 0.5) * k * (r / ROWS); cape.v[i * 3 + 1] += a * 1.6; cape.v[i * 3 + 2] += a * 2.2; cape.v[i * 3] += sin(t * 5.3 - r * 0.9 + c) * k * 0.7 + (c / (COLS - 1) - 0.5) * open * 46 * h; }
      for (let i = 1; i < ROPE; i++) { const a = sin(t * (4 + fast * 0.9) - i * 0.95) * (1.4 + fast * 1.9) * h; scarf.v[i * 3 + 1] += a * 1.5; scarf.v[i * 3] += cos(t * (3.1 + fast * 0.7) - i * 0.8) * (1.2 + fast) * h; }
      for (let i = 1; i < 5; i++) tail.v[i * 3] += sin(t * (3 + fast * 0.8) - i) * (0.5 + fast * 0.7) * h;
      cape.step(h, wind, 2.3, trunk, open, 9.8 - open * 6.5);
      scarf.step(h, wind, 3.1, trunk, 0, 8);
      tail.step(h, wind, 2.0, skull, 0, 7);
      for (let i = 1; i < 5; i++) { this.tailRest(i, v2); const k = 0.34 / i ** 1.6; for (let c = 0; c < 3; c++) tail.p[i * 3 + c] += (v2.getComponent(c) - tail.p[i * 3 + c]) * k; }
      swing.step(h, wind, 0.9, []);
    }
    for (const m of [this.capeMesh]) { m.geometry.attributes.position.needsUpdate = true; m.geometry.computeVertexNormals(); }

    const p = scarf.p, s = this.scarfMesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ROPE; i++) {
      const a = max(0, i - 1) * 3, b = min(ROPE - 1, i + 1) * 3, d = v2.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]).normalize(), tilt = sin(time * 2.2 - i * 0.5) * 0.5 + 0.35;
      const across = v3.set(cos(tilt), sin(tilt), 0.12).addScaledVector(d, -d.dot(v3.set(cos(tilt), sin(tilt), 0.12))).normalize(), wide = 0.038 + 0.032 * (i / (ROPE - 1));
      s.setXYZ(i * 2, p[i * 3] + across.x * wide, p[i * 3 + 1] + across.y * wide, p[i * 3 + 2] + across.z * wide);
      s.setXYZ(i * 2 + 1, p[i * 3] - across.x * wide, p[i * 3 + 1] - across.y * wide, p[i * 3 + 2] - across.z * wide);
    }
    s.needsUpdate = true;
    this.scarfMesh.geometry.computeVertexNormals();

    const t = tail.p;
    for (let i = 0; i < 4; i++) {
      at[TAIL + i].fromArray(t, i * 3);
      this.tailRest(i + 1, v3).sub(this.tailRest(i, v4)).normalize();
      turn[TAIL + i].setFromUnitVectors(v3, v2.set(t[i * 3 + 3] - t[i * 3], t[i * 3 + 4] - t[i * 3 + 1], t[i * 3 + 5] - t[i * 3 + 2]).normalize()).multiply(turn[HEAD]);
    }
    const l = swing.p;
    this.lamp.position.fromArray(l, 0);
    this.lamp.quaternion.setFromUnitVectors(v3.set(0, -1, 0), v2.set(l[3] - l[0], l[4] - l[1], l[5] - l[2]).normalize());

    const local = v2.copy(this.vel).applyAxisAngle(UP, -this.yaw), sw = look.uSway.value;
    sw.set(damp(sw.x, clamp(wind.x * 0.004 - local.x * 0.0065, -0.06, 0.06), 9, dt), damp(sw.y, clamp(-local.y * 0.006, -0.05, 0.06), 9, dt), damp(sw.z, clamp(wind.z * 0.004 - local.z * 0.0065, -0.07, 0.06), 9, dt), 0.0022 + min(fast, 12) * 0.0011);
    look.uSmear.value.copy(local).multiplyScalar(-0.013 * max(0, w.dash - 0.15));
  }

  bowPoint = (out: V) => out.set(0, 0, 0.12).applyQuaternion(this.bow.quaternion).add(this.bow.position).multiplyScalar(this.group.scale.x).applyAxisAngle(UP, this.yaw).applyQuaternion(this.group.quaternion).add(this.pos);
}
