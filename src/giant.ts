import * as THREE from 'three';
import { TINT } from './actors';
import { mask, MASK_PAINT } from './beast';
import { Field, MONSOON, rng, SPRING, SUMMER, WINTER, type Season } from './field';
import { CEL, CEL_HEAD, COMMON, contour, HEAP, HEAP_V, INKED, patch, TOP, U } from './glsl';
import { Sculpt } from './sculpt';
import { PETAL, YEAR } from './seasons';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const AT = new THREE.Vector3(-34, 3, -74), SIZE = 1.35, TURN = Math.atan2(-AT.x, -6 - AT.z), AHEAD = new THREE.Vector3(Math.sin(TURN), 0, Math.cos(TURN));
const WAVE = 27;
const ALARM = 1.05;
const v = new THREE.Vector3(), w = new THREE.Vector3();

export const HOME: Record<Season, [number, number]> = { [SPRING]: [-36, 14], [SUMMER]: [38, -16], [MONSOON]: [32, 28], [WINTER]: [-32, -36] };

export interface Cues {
  bolt(at: THREE.Vector3): void;
  slam(at: THREE.Vector3): void;
  hurt(from: THREE.Vector3): void;
  open(): void;
  trail(at: THREE.Vector3, season: Season): void;
  home(season: Season, x: number, z: number): void;
  gone(): void;
}

interface Seal { season: Season; bone: THREE.Object3D; at: THREE.Vector3; card: THREE.Sprite; part: string }

export function petalCard(season: Season) {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, tint = '#' + TINT[season].getHexString();
  c.width = 256; c.height = 256;
  const glow = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  glow.addColorStop(0, tint); glow.addColorStop(0.45, tint + '66'); glow.addColorStop(1, tint + '00');
  g.fillStyle = glow;
  g.fillRect(0, 0, 256, 256);
  g.translate(128 - 37 * 1.9, 128 - 44 * 1.9);
  g.scale(1.9, 1.9);
  g.fillStyle = tint; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.fill(new Path2D(PETAL)); g.stroke(new Path2D(PETAL));
  g.strokeStyle = '#171029'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
  g.stroke(new Path2D(YEAR.find((y) => y.id === season)!.sign));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
}

export class Giant {
  state: 'gone' | 'rise' | 'calm' | 'bolts' | 'slam' | 'open' | 'bare' | 'reel' | 'fall' = 'gone';
  freed: Season[] = [];
  turn = 0;
  waves: { mesh: THREE.Mesh; at: THREE.Vector4 }[] = [];
  marks = Array.from({ length: 9 }, () => ({ x: 0, z: 0, t: 9, hit: true }));
  private t = 0;
  private fired = 0;
  private group = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private mask: THREE.Group;
  private arms: { root: THREE.Group; fore: THREE.Group; side: number }[] = [];
  private seals: Seal[] = [];
  private queue: Seal[] = [];
  private comets: { seal: Seal; from: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  private uGone = { value: 1 };
  private uCharge = { value: 0 };
  private uBare = { value: 0 };
  private flesh: THREE.Mesh[] = [];
  private markAttr: THREE.InstancedBufferAttribute;
  private boltAttr: THREE.InstancedBufferAttribute;
  private signs: THREE.Mesh[] = [];
  private nextBolt = 0;

  constructor(private scene: THREE.Scene, private field: Field, private on: Cues) {
    this.body.add(this.head);
    this.head.position.set(0, 35, 4);
    const uBare = this.uBare, uCharge = this.uCharge, bone = patch(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), 'giantmask', {
      uniforms: { uBare, uCharge }, vHead: 'attribute vec2 aKind; varying vec2 vK, vPage; varying vec3 vRest;', fHead: CEL_HEAD + MASK_PAINT + 'uniform float uBare, uCharge;', v: { begin_vertex: '@\n vK = aKind; vPage = uv; vRest = position;' },
      f: {
        color_fragment: `@
          int kind = int(vK.x + .5); vec3 base = diffuseColor.rgb; vec2 u = vPage; burn = vec3(.5, .42, .74);
          if (kind == 2) { base = bonePaint(u, base); own += vec3(1., .55, .2) * smoothstep(.13, .0, cracks(u * 7. + 3.)) * uBare * 3.; }
          else if (kind == 3) { base = mix(base * (.72 + .4 * smoothstep(-.2, .5, sin(u.y * 150.))), vec3(.1, .05, .17), smoothstep(.5, .62, u.y)); own += vec3(.6, .45, 1.) * smoothstep(.8, .9, u.y) * uCharge; }
          else { base = vec3(0.); own += mix(vec3(1., .3, .12), vec3(1., .85, .7), smoothstep(.3, .5, u.y) * smoothstep(.75, .55, u.y)) * (.6 + uCharge * 3.); }
          diffuseColor.rgb = base;`,
        lights_fragment_begin: CEL,
      },
    });
    const g = mask(new Sculpt(), ([x, y, z]) => [x, y, z], 0, 0, 1.3, 1.05).done(false);
    this.mask = new THREE.Group();
    this.mask.add(new THREE.Mesh(g, bone), new THREE.Mesh(g, contour({}, '', '', 'color', 1.6, 0.4)));
    this.mask.scale.setScalar(15);
    this.mask.position.set(0, 5, 3);
    this.mask.rotation.x = 1.3;
    this.head.add(this.mask);
    for (const side of [-1, 1]) {
      const root = new THREE.Group(), fore = new THREE.Group();
      root.position.set(side * 16, 26, 0);
      root.add(fore);
      fore.position.y = -12;
      this.arms.push({ root, fore, side });
      this.body.add(root);
    }
    const joints = [this.body, this.head, ...this.arms.flatMap((a) => [a.root, a.fore])], r = rng(17), heaps: number[][] = [];
    const lumps = (joint: number, list: [x: number, y: number, z: number, r: number][]) => {
      for (const [x, y, z, R] of list) {
        const put = (px: number, py: number, pz: number, size: number) => { const o = joint ? v.set(px * 0.12, 0.35 + py * 0.02, 0.8) : v.set(px / 15, (py - 16) / 20, 0.8); o.normalize(); heaps.push([px, py, pz, size * 2.8, joint, Math.floor(r() * 4), r(), 0, o.x, o.y, o.z]); };
        put(x, y, z, R);
        for (let i = 0; i < 6; i++) { const a = ((i + r() * 0.8) / 6) * 6.283, far = 0.5 + r() * 0.4; put(x + Math.cos(a) * R * far, y + Math.sin(a) * R * far, z + R * (0.25 + r() * 0.5), R * (0.38 + r() * 0.26)); }
      }
    };
    lumps(0, [[0, 0, 0, 13], [-10, -2, 2, 9.5], [10, -2, 2, 9.5], [0, 11, 0, 11], [-5, 19, 1, 9], [5, 19, 1, 9], [0, 24, -3, 10], [-11, 26, -2, 8], [11, 26, -2, 8], [-16, 28, -2, 6.5], [16, 28, -2, 6.5], [-6, 31, -5, 7], [6, 31, -5, 7]]);
    lumps(1, [[0, 0, -7, 6.5], [-5, 5, -8, 5], [5, 5, -8, 5], [0, 10, -9, 5.5], [-3, 15, -10, 3.6], [3.5, 14, -10, 3.2]]);
    this.arms.forEach(({ side }, i) => {
      lumps(2 + i * 2, [[0, -1, 0, 6.4], [0, -6.5, 0, 5.4], [0, -11, 0, 5]]);
      lumps(3 + i * 2, [[0, -3, 0, 4.8], [0, -8, 0, 5], [0, -13, 0, 5.6], [side * -4, -14, 1.5, 2.6], [-2.4, -18, 1, 2.5], [1.2, -18.8, 1, 2.6], [side * 4, -17, 1, 2.3]]);
    });
    heaps.sort((a, b) => b[2] - a[2]);
    const uniforms = { ...U, uGone: this.uGone, uCharge: this.uCharge, uJoint: { value: joints.map((o) => o.matrixWorld) } };
    const cardsOf = (list: number[][]) => {
      const g = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(list.flat()), 11);
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.setAttribute('aAt', new THREE.InterleavedBufferAttribute(data, 4, 0));
      g.setAttribute('aWhat', new THREE.InterleavedBufferAttribute(data, 3, 4));
      g.setAttribute('aOut', new THREE.InterleavedBufferAttribute(data, 3, 8));
      g.instanceCount = list.length;
      return g;
    };
    const jointed = `uniform mat4 uJoint[${joints.length}]; uniform float uGone, uCharge; attribute vec4 aAt; attribute vec3 aWhat, aOut;`;
    this.flesh = [new THREE.Mesh(cardsOf(heaps), new THREE.ShaderMaterial({
      uniforms, alphaToCoverage: true,
      vertexShader: COMMON + HEAP_V + jointed + `
        void main() {
          mat4 J = uJoint[int(aWhat.x + .5)]; float s = aWhat.z; vec3 n = normalize(mat3(J) * aOut);
          heapAt((J * vec4(aAt.xyz, 1.)).xyz + n * (sin(uTime * .7 + s * 40.) * .5 + uGone * (6. + s * 22.)), n, aAt.w * length(J[0].xyz) * (1. + .035 * sin(uTime * 1.1 + s * 50.)) * smoothstep(0., .35, 1. + s * .35 - uGone * 1.4), aWhat.y, s, .0036);
        }`,
      fragmentShader: COMMON + HEAP + `uniform float uGone, uCharge;
        void main() {
          Heap h = heap(0.);
          vec3 c = mix(uCloudShade * .82, uCloudMid, smoothstep(-.34, -.22, h.light) * .5 + smoothstep(.0, .12, h.light) * .5);
          c = mix(c, uCloudLit, smoothstep(.36, .44, h.light));
          c += (uCloudLit * .7 + uSunTint * .3) * h.thin * smoothstep(.0, .5, h.n.y) * .7;
          float flash = pow(vnoise(vec2(vSeed * 60., uTime * 2.1)), 5.) * 5. * uCharge + uFlash * .4;
          c += vec3(.62, .46, 1.) * flash * (.2 + .5 * (1. - h.thin) * h.body + .45 * step(.05, h.light));
          c += vec3(1., .82, .55) * uGone * (h.thin + .25) * 1.4;
          gl_FragColor = vec4(mix(c, vBack.rgb, max(vBack.w, smoothstep(12., -8., vP.y - ${AT.y.toFixed(1)}) * .35)), h.alpha);
        }`,
    })), new THREE.Mesh(cardsOf([[0, -6, 6, 24, 0, 0, 0.1, 0, 0, 1, 0], [-9, -2, 3, 16, 0, 0, 0.4, 0, 0, 1, 0], [10, -2, 3, 16, 0, 0, 0.7, 0, 0, 1, 0], [0, -15, 0, 11, 3, 0, 0.25, 0, 0, 1, 0], [0, -15, 0, 11, 5, 0, 0.85, 0, 0, 1, 0]]), new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: COMMON + jointed + `varying vec3 vU;
        void main() {
          vec3 p = (uJoint[int(aWhat.x + .5)] * vec4(aAt.xyz, 1.)).xyz, side = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); float down = .5 - position.y;
          p += side * position.x * aAt.w * (1. + down * .35) * 1.4 + vec3(down * 5., -down * max(8., p.y - ${AT.y.toFixed(1)} + 6.), 0.);
          vU = vec3(position.x + .5, down, aWhat.z); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: COMMON + `uniform float uGone; varying vec3 vU;
        void main() {
          float s = vnoise(vec2(vU.x * 38. + vU.z * 90., vU.y * 3.5 - uTime * 2.6)), wide = smoothstep(.0, .3, vU.x) * smoothstep(1., .7, vU.x);
          gl_FragColor = vec4(uCloudLit, (.12 + .5 * smoothstep(.5, .72, s)) * wide * smoothstep(.0, .12, vU.y) * smoothstep(1., .5, vU.y) * .55 * (1. - uGone));
        }`,
    }))];
    for (const m of this.flesh) { m.frustumCulled = m.visible = false; scene.add(m); }
    this.flesh[1].renderOrder = 3;
    this.group.add(this.body);
    this.group.position.copy(AT);
    this.group.rotation.y = TURN;
    this.group.scale.setScalar(SIZE);
    this.group.visible = false;
    scene.add(this.group);

    const seal = (season: Season, bone: THREE.Object3D, x: number, y: number, z: number, part: string) => this.seals.push({ season, bone, at: new THREE.Vector3(x, y, z), card: petalCard(season), part });
    seal(SPRING, this.arms[0].fore, 0, -12, 12, 'hand');
    seal(SUMMER, this.body, 0, 15, 17, 'chest');
    seal(MONSOON, this.arms[1].fore, 0, -12, 12, 'hand');
    seal(WINTER, this.body, -16, 30, 11, 'shoulder');
    for (const s of this.seals) { s.card.renderOrder = 5; s.bone.add(s.card); }

    const cards = (g: THREE.BufferGeometry, n: number) => {
      const i = new THREE.InstancedBufferGeometry(), a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      i.index = g.index;
      i.setAttribute('position', g.attributes.position);
      i.setAttribute('aAt', a);
      i.instanceCount = n;
      return [i, a] as const;
    };
    const glow = { ...INKED, uniforms: U };
    const [mg, ma] = cards(new THREE.RingGeometry(0.02, 1, 40, 6).rotateX(-Math.PI / 2), this.marks.length);
    this.markAttr = ma;
    const marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({
      ...glow,
      vertexShader: COMMON + TOP + 'attribute vec4 aAt; varying vec2 vQ; varying vec2 vK; void main(){ vQ = position.xz; vK = aAt.zw; vec2 p = aAt.xy + vQ * 3.2; gl_Position = projectionMatrix * viewMatrix * vec4(p.x, topAt(p) + .22, p.y, 1.); }',
      fragmentShader: `varying vec2 vQ; varying vec2 vK;
        void main() {
          float d = length(vQ), a = atan(vQ.y, vQ.x), e = fwidth(d), far = vK.x * .86;
          float edge = smoothstep(.045 + e, .045 - e, abs(d - .92)), dash = smoothstep(.12, .16, abs(fract(a * 1.9099 + vK.x) - .5));
          float disc = smoothstep(far + e, far - e, d), front = smoothstep(.025 + e, .025 - e, abs(d - far));
          vec3 c = mix(vec3(.55, .3, 1.), vec3(1., .5, .85), vK.x) * (edge * mix(dash, 1., vK.x) * 1.5 + disc * .4) + front * vec3(1.6, 1.4, 1.8);
          gl_FragColor = vec4(c, (edge * dash + disc) * .4) * vK.y;
        }`,
    }));
    const [bg, ba] = cards(new THREE.PlaneGeometry(2, 1, 1, 26).translate(0, 0.5, 0), 6);
    this.boltAttr = ba;
    const bolts = new THREE.Mesh(bg, new THREE.ShaderMaterial({
      ...glow,
      vertexShader: COMMON + `attribute vec4 aAt; varying float vX, vA;
        void main() {
          float h = position.y, seed = aAt.z, loose = min(1., h * 5.);
          vec2 jag = (vec2(vnoise(vec2(h * 60., seed)), vnoise(vec2(h * 60., seed + 7.))) - .5) * 9. * loose;
          vec3 p = vec3(aAt.x + jag.x, hAt(aAt.xy) + h * 62., aAt.y + jag.y);
          p += vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * position.x * mix(.75, 1.1, h);
          vX = position.x; vA = aAt.w; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: 'varying float vX, vA; void main(){ float d = abs(vX), e = fwidth(vX), w = .2 * smoothstep(.0, .5, vA) + .02, core = smoothstep(w + e, w - e, d), sleeve = smoothstep(w * 2.1 + e, w * 2.1 - e, d); gl_FragColor = vec4(core * vec3(3.2, 3., 3.6) + sleeve * vec3(.7, .35, 1.5) + vec3(.4, .25, .9) * exp(-d * 5.) * (1. - d) * vA, sleeve) * smoothstep(.02, .25, vA); }',
    }));
    for (let i = 0; i < 2; i++) {
      const at = new THREE.Vector4(), pos: number[] = [], idx: number[] = [], K = 220;
      for (let a = 0; a <= K; a++) for (const row of [0, 1, 2]) pos.push(Math.cos((a / K) * 6.28319), row, Math.sin((a / K) * 6.28319));
      for (let a = 0; a < K; a++) for (const row of [0, 1]) { const o = a * 3 + row; idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        ...glow, uniforms: { ...U, uAt: { value: at } },
        vertexShader: COMMON + TOP + `uniform vec4 uAt; varying float vY; varying vec2 vP;
          void main() { vec2 p = uAt.xy + position.xz * max(0., uAt.z - step(position.y, .5) * 7.); vY = position.y; vP = p;
            gl_Position = projectionMatrix * viewMatrix * vec4(p.x, topAt(p) + .12 + step(1.5, position.y) * 1.25, p.y, 1.); }`,
        fragmentShader: COMMON + `uniform vec4 uAt; varying float vY; varying vec2 vP;
          void main() {
            float n = vnoise(vP * 1.1 + uTime * 1.7), crest = 1.25 + n * .7, w = fwidth(vY) + .01, up = smoothstep(crest + w, crest - w, vY) * step(1., vY), lip = smoothstep(.14 + w, .14 - w, abs(vY - crest + .1)) * step(1., vY), wake = step(vY, 1.) * step(1. - vY, n * .9);
            gl_FragColor = vec4(vec3(.55, .28, 1.2) * (up * .9 + wake * .35) + vec3(1.7, 1.4, 2.) * (lip + step(.97, vY) * step(vY, 1.) * .5), up * .7 + wake * .25) * uAt.w;
          }`,
      }));
      mesh.visible = false;
      this.waves.push({ mesh, at });
    }
    this.signs = [marks, bolts];
    for (const m of [marks, bolts, ...this.waves.map((x) => x.mesh)]) { m.frustumCulled = false; m.renderOrder = 4; scene.add(m); }
  }

  get here() { return this.state !== 'gone'; }
  get fury() { return this.state === 'gone' ? 0 : this.state === 'rise' ? smoothstep(this.t, 0, 3) : (1 - this.freed.length * 0.19) * (this.state === 'fall' ? 1 - smoothstep(this.t, 0, 3) : 1); }
  get target() { return this.state === 'open' ? this.queue[0] : null; }
  readonly solid = { x: AT.x, z: AT.z, r: 0, top: 999 };

  weak(out: THREE.Vector3) {
    if (this.state === 'bare') return this.mask.localToWorld(out.set(0, 0.16, 0.25));
    return this.target ? this.target.card.getWorldPosition(out) : null;
  }

  rise(quick = false) {
    this.freed = [];
    this.turn = 0;
    this.queue = [1, 0, 3, 2].map((i) => this.seals[i]);
    this.comets = [];
    for (const s of this.seals) { s.bone.add(s.card); s.card.position.copy(s.at); s.card.visible = true; }
    this.go('rise');
    if (quick) this.t = 3;
    this.group.visible = this.flesh[0].visible = this.flesh[1].visible = true;
  }

  wear(n: number) { this.seals.forEach((s, i) => (s.card.visible = i < n)); }

  remove() {
    this.state = 'gone';
    this.group.visible = this.flesh[0].visible = this.flesh[1].visible = false;
    this.solid.r = 0;
    this.comets.forEach((c) => (c.seal.card.visible = false));
    this.comets = [];
    this.calm();
  }
  private calm() {
    this.marks.forEach((m) => { m.t = 9; m.hit = true; });
    (this.boltAttr.array as Float32Array).fill(0);
    this.waves.forEach((x) => { x.at.w = 0; });
  }

  private go(s: Giant['state']) { this.state = s; this.t = this.fired = 0; }

  strike(p: THREE.Vector3): 'seal' | 'mask' | 'cloud' | null {
    if (!this.here || this.state === 'fall' || Math.hypot(p.x - AT.x, p.z - AT.z) > 60 || p.y < 10) return null;
    const aim = this.weak(v);
    if (aim && aim.distanceTo(p) < 5) return this.state === 'bare' ? 'mask' : 'seal';
    const solid = (o: THREE.Object3D, y: number, r: number) => o.getWorldPosition(v).add(w.set(0, y * SIZE, 0)).distanceTo(p) < r * SIZE;
    return solid(this.body, 18, 11) || solid(this.head, 0, 5) ? 'cloud' : null;
  }

  answer(season: Season) {
    const s = this.target;
    if (!s || s.season !== season) return false;
    this.queue.shift();
    this.freed.push(season);
    const [x, z] = HOME[season];
    this.scene.attach(s.card);
    this.comets.push({ seal: s, from: s.card.position.clone(), to: new THREE.Vector3(x, this.field.terrainAt(x, z), z), t: 0 });
    this.go('reel');
    return true;
  }
  fall() { this.go('fall'); this.calm(); }

  update(dt: number, time: number, foe: { pos: THREE.Vector3; vel: THREE.Vector3; grounded: boolean } | null) {
    this.effects(dt, foe?.pos ?? null);
    if (!this.here) return;
    this.t += dt;
    const t = this.t, n = this.freed.length;
    if (this.state === 'rise') { if (t > 4.6) this.go('calm'); }
    else if (this.state === 'calm') { if (foe && t > 1.1) this.go(this.turn++ % 2 ? 'slam' : 'bolts'); }
    else if (this.state === 'bolts') {
      const count = 3 + Math.min(3, n);
      if (foe && this.fired < count && t > 0.6 + this.fired * 0.45) this.warn(foe, this.fired++);
      if (t > 0.6 + count * 0.45 + 0.8) this.expose();
    } else if (this.state === 'slam') {
      const count = n >= 2 ? 2 : 1;
      if (this.fired < count && t > 1.3 + this.fired * 1.15) {
        const hand = this.arms[(this.turn + this.fired) % 2].fore, x = this.waves[this.fired++];
        hand.getWorldPosition(v).addScaledVector(AHEAD, 14);
        x.at.set(v.x, v.z, 0, 1);
        this.on.slam(v.setY(this.field.terrainAt(v.x, v.z)));
      }
      if (t > 1.3 + count * 1.15) this.expose();
    } else if (this.state === 'open') { if (t > 7.5) { this.queue.push(this.queue.shift()!); this.go('calm'); } }
    else if (this.state === 'bare') { if (t > 8) this.go('calm'); }
    else if (this.state === 'reel') { if (t > 2.2) this.go('calm'); }
    else if (this.state === 'fall' && t > 3.4) { this.remove(); this.on.gone(); return; }
    this.pose(dt, time);
  }

  private expose() { this.go(this.queue.length ? 'open' : 'bare'); this.on.open(); }

  private warn(foe: { pos: THREE.Vector3; vel: THREE.Vector3 }, i: number) {
    const m = this.marks.find((k) => k.t > 2) ?? this.marks[0], lead = i ? Math.random() * 1.1 : 0, off = i ? 2.5 : 0;
    m.x = foe.pos.x + foe.vel.x * lead + (Math.random() - 0.5) * off;
    m.z = foe.pos.z + foe.vel.z * lead + (Math.random() - 0.5) * off;
    m.t = 0;
    m.hit = false;
  }

  private effects(dt: number, foe: THREE.Vector3 | null) {
    const bolt = this.boltAttr.array as Float32Array;
    let lit = false;
    for (let i = 0; i < 6; i++) { bolt[i * 4 + 3] *= Math.exp(-dt * 9); if (bolt[i * 4 + 3] > 0.02) lit = true; }
    let warned = false;
    this.marks.forEach((m, i) => {
      m.t += dt;
      this.markAttr.setXYZW(i, m.x, m.z, clamp(m.t / ALARM, 0, 1), m.t < ALARM ? smoothstep(m.t, 0, 0.15) : 0);
      if (m.t < ALARM) warned = true;
      if (m.hit || m.t < ALARM) return;
      m.hit = lit = true;
      bolt.set([m.x, m.z, Math.random() * 40, 1], (this.nextBolt++ % 6) * 4);
      this.on.bolt(v.set(m.x, this.field.groundAt(m.x, m.z), m.z));
      if (foe && Math.hypot(foe.x - m.x, foe.z - m.z) < 2.9) this.on.hurt(v);
    });
    this.signs[0].visible = warned;
    this.signs[1].visible = lit;
    if (warned) this.markAttr.needsUpdate = true;
    if (lit) this.boltAttr.needsUpdate = true;

    for (const { mesh, at } of this.waves) {
      mesh.visible = at.w > 0.01;
      if (!mesh.visible) continue;
      at.z += WAVE * dt;
      if (at.z > 120) at.w -= dt * 2;
      if (!foe) continue;
      const d = Math.hypot(foe.x - at.x, foe.z - at.y), high = foe.y - this.field.groundAt(foe.x, foe.z);
      if (Math.abs(d - at.z) < 0.9 && high < 0.75) this.on.hurt(v.set(at.x, 0, at.y));
    }

    for (const c of [...this.comets]) {
      c.t += dt / 1.6;
      const k = clamp(c.t, 0, 1), p = c.seal.card.position.lerpVectors(c.from, c.to, k * k * (3 - 2 * k));
      p.y += Math.sin(k * Math.PI) * 16;
      c.seal.card.scale.setScalar(lerp(16, 5, k));
      this.on.trail(p, c.seal.season);
      if (k < 1) continue;
      this.comets.splice(this.comets.indexOf(c), 1);
      c.seal.card.visible = false;
      this.on.home(c.seal.season, c.to.x, c.to.z);
    }
  }

  private pose(dt: number, time: number) {
    const s = this.state, t = this.t, up = s === 'rise' ? smoothstep(t, 0, 4.2) : 1, down = s === 'fall' ? smoothstep(t, 0.2, 3.4) : 0;
    this.group.position.y = AT.y - 62 * (1 - up) - down * 14 + Math.sin(time * 0.7) * 0.8;
    this.solid.r = up * 24;
    this.uGone.value = Math.max((1 - up) * 0.4, down);
    this.uBare.value = damp(this.uBare.value, this.queue.length || s === 'fall' ? this.freed.length * 0.12 : 1, 3, dt);
    const angry = s === 'bolts' || s === 'slam' || (s === 'rise' && t > 2);
    this.uCharge.value = damp(this.uCharge.value, angry ? 1.5 : s === 'reel' ? 0.1 : 0.45, 5, dt);

    const lean = s === 'reel' ? -0.3 : s === 'bare' ? 0.34 : s === 'slam' ? 0.2 : s === 'open' ? 0.06 : 0;
    this.body.rotation.x = damp(this.body.rotation.x, lean, s === 'reel' ? 9 : 3, dt);
    this.body.rotation.z = Math.sin(time * 0.5) * 0.03;
    this.head.rotation.set(damp(this.head.rotation.x, s === 'reel' ? -0.5 : s === 'bare' ? 0.15 : 0.22, 5, dt), Math.sin(time * 0.6) * 0.12, s === 'reel' ? Math.sin(time * 30) * 0.05 : 0);
    this.arms.forEach(({ root, fore, side }, i) => {
      const beats = this.fired, mine = s === 'slam' && (this.turn + Math.min(beats, this.freed.length >= 2 ? 1 : 0)) % 2 === i;
      let x = -0.4, z = side * 0.35, bend = -0.6, speed = 3;
      if (s === 'bolts') { x = -2.5; z = side * 0.35; bend = -0.5; speed = 5; }
      if (s === 'slam') {
        const fall = 1.3 + beats * 1.15 - t;
        if (mine && beats === 0 || mine && fall < 1.1) { x = fall < 0.22 ? -0.95 : -2.8; bend = fall < 0.22 ? -0.1 : -0.7; speed = fall < 0.22 ? 16 : 5; } else if (beats) { x = -0.95; bend = -0.1; }
      }
      if (s === 'open') { x = -0.75; z = side * 0.95; bend = -0.55; }
      if (s === 'reel') { x = 0.3; z = side * 1.3; bend = -0.3; speed = 9; }
      if (s === 'bare') { x = -1.05; z = side * 0.3; bend = -0.3; }
      root.rotation.x = damp(root.rotation.x, x, speed, dt);
      root.rotation.z = damp(root.rotation.z, z, speed, dt);
      fore.rotation.x = damp(fore.rotation.x, bend, speed, dt);
    });
    for (const q of this.queue) {
      const open = q === this.target, size = (open ? 13 + Math.sin(time * 6) * 1.2 : 5) / SIZE;
      q.card.scale.setScalar(damp(q.card.scale.x, size, 8, dt));
      q.card.material.depthTest = !open;
      q.card.material.opacity = damp(q.card.material.opacity, open ? 1 : 0.55, 8, dt);
    }
  }
}
