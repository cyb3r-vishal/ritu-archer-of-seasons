import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Field, rng, START } from './field';
import { patch } from './glsl';

const PLASTER = 0, TIMBER = 1, ROOF = 2, WINDOW = 3, CLOTH = 4, STONE = 5;
const FLAGS = [0xff86b4, 0x35c592, 0xeaf4ff, 0xffb035];

export const HUTS = ([[-10.5, 64, 1, 0x5b6f9e], [-2.5, 69.5, 2, 0xa8543f], [7.5, 67.5, 1, 0x4f7f78], [15, 61.5, 1, 0xa8543f], [-18, 69, 1, 0x4f7f78], [4.5, 77, 1, 0x5b6f9e], [14.5, 73.5, 2, 0x5b6f9e]] as const)
  .map(([x, z, floors, roof]) => ({ x, z, floors, roof, turn: Math.atan2(START.x - x, START.z - 12 - z) }));
export const crowded = (x: number, z: number) => HUTS.some((h) => Math.hypot(h.x - x, h.z - z) < 5.5);

const PAINT = `@
  int kind = int(vK.x + .5); vec2 u = vPage; vec3 base = diffuseColor.rgb; vec4 dab = texture2D(uPaint, u * .16 + base.rg);
  if (kind == 0) {
    float peak = abs(fract(u.x * 2.4) - .5) * .3, w = fwidth(u.y) + .004, band = smoothstep(.86 + peak + w, .86 + peak - w, u.y);
    base = mix(base, vec3(.62, .24, .15), band * step(.3, base.r)) * (.84 + .3 * dab.g);
    base = mix(base, vec3(1., .95, .86), (smoothstep(.028 + w, .028 - w, abs(u.y - .84 - peak)) + smoothstep(.018 + w, .018 - w, abs(u.y - .72))) * .9 * step(.3, base.r));
  } else if (kind == 1) base *= .72 + .5 * vnoise(vec2(u.x * 1.6, u.y * 19.)) + .12 * dab.b;
  else if (kind == 2) {
    float row = u.y * 2.7, id = floor(row), col = u.x * 1.9 + .5 * mod(id, 2.) + hash1(vec2(id, 3.)) * .3, h = hash1(vec2(floor(col), id)), e = fwidth(row) + .02;
    base *= (.74 + .46 * h + .2 * (dab.r - .5)) * mix(.55, 1., smoothstep(.06, .06 + e, fract(row))) * mix(.8, 1., smoothstep(.03, .03 + e, abs(fract(col) - .5) * -1. + .5));
  } else if (kind == 3) {
    vec2 q = abs(fract(u) - .5); float bar = max(smoothstep(.05, .035, abs(u.x - .5)), smoothstep(.05, .035, abs(u.y - .55)));
    totalEmissiveRadiance += mix(vec3(1.5, .72, .22), vec3(2.2, 1.6, .8), smoothstep(.55, .0, length(u - vec2(.5, .42)))) * (1. - bar) * (.45 + 1.1 * uNight + .8 * uStorm) * uHome;
    base = mix(vec3(.06, .04, .08), vec3(.2, .1, .08), bar);
  } else if (kind == 5) { float c = cracks(u * 2.3 + 1.7); base *= (.62 + .5 * smoothstep(.02, .14, c)) * (.8 + .4 * dab.g);
    float leaf = cracks(u * 6.5), hang = pow(vnoise(vec2(u.x * 1.3, 4.)), 1.6) * 2.4 - .3 * vnoise(u * 3.1) - .3;
    if (vK.z < (hang + leaf * .6) * uHome) base = mix(vec3(.03, .12, .1), mix(vec3(.07, .27, .13), vec3(.2, .47, .15), smoothstep(.35, .65, vnoise(u * 2.6) + (dab.r - .5) * .9)), smoothstep(.03, .09, leaf)) * (.75 + .4 * dab.g); }
  diffuseColor.rgb = base;`;

export class Village {
  private whole: THREE.Mesh;
  private ruin: THREE.Mesh;
  private home = { value: 1 };
  chimneys: THREE.Vector3[] = [];

  constructor(scene: THREE.Object3D, field: Field, solids: { x: number; z: number; r: number; top: number }[]) {
    const r = rng(41), wild = (k: number) => (r() - 0.5) * k, place = new THREE.Matrix4();
    let parts: THREE.BufferGeometry[] = [];
    const put = (g: THREE.BufferGeometry, color: number, kind: number, sway = 0, deep?: number[]) => {
      const n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3), k = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { c.toArray(col, i * 3); k[i * 3] = kind; k[i * 3 + 1] = sway && g.attributes.uv.getY(i) < 0.5 ? sway : 0; k[i * 3 + 2] = deep ? deep[i] : 0; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aKind', new THREE.BufferAttribute(k, 3));
      parts.push((g.index ? g.toNonIndexed() : g).applyMatrix4(place));
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, kind: number, tilt: [number, number, number] = [0, 0, 0]) => {
      const g = new THREE.BoxGeometry(w, h, d), { position: p, normal: n, uv } = g.attributes, off = r() * 9;
      if (kind !== WINDOW) for (let i = 0; i < p.count; i++) {
        const a = Math.abs(n.getX(i)) > 0.5 ? [p.getZ(i), p.getY(i)] : Math.abs(n.getY(i)) > 0.5 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
        if (kind === TIMBER && h > w && h > d) a.reverse(); else if (kind === TIMBER && d > w) a.reverse();
        uv.setXY(i, a[0] + (kind === PLASTER ? 9 : off), a[1] + (kind === PLASTER ? h / 2 : off));
      }
      const deep = Array.from({ length: p.count }, (_, i) => h / 2 - p.getY(i));
      put(g.rotateX(tilt[0]).rotateZ(tilt[2]).rotateY(tilt[1]).translate(x, y, z), color, kind, 0, h > 2 ? deep : deep.fill(99));
    };
    const at = (x: number, z: number, turn: number) => place.compose(new THREE.Vector3(x, field.terrainAt(x, z), z), new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, turn), new THREE.Vector3(1, 1, 1));
    const wing = (long: number, half: number, top: number, side: number) => {
      const drop = half * 0.78, slope = Math.hypot(half, drop), g = new THREE.BoxGeometry(long, 0.13, slope), { position: p, uv } = g.attributes;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 20, slope / 2 - p.getZ(i) * side + 5);
      put(g.rotateX(Math.atan2(drop, half) * side).translate(0, top - drop / 2, (side * half) / 2), 0, ROOF);
    };
    const lampPost = () => { at(3.6, 60.6, 0.4); box(0.8, 0.3, 0.8, 0, 0.1, 0, 0x9a93a8, STONE); box(0.42, 1.25, 0.42, 0, 0.8, 0, 0x9a93a8, STONE); box(0.66, 0.14, 0.66, 0, 1.45, 0, 0xaaa2b4, STONE); box(0.7, 0.12, 0.7, 0, 2, 0, 0x8d86a0, STONE); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(0.08, 0.5, 0.08, a * 0.24, 1.73, b * 0.24, 0x8d86a0, STONE); };

    const stairs = (D: number, k: number) => {
      const c = (h: number) => new THREE.Color(h).multiplyScalar(k).getHex();
      for (let i = 0; i < 7; i++) { const y = 0.53 - i * 0.3, z = D / 2 + 1.32 + i * 0.35; box(1.5, 1.2, 0.36, -0.85, y - 0.6, z, c(0x948aa2), STONE); box(1.66, 0.09, 0.42, -0.85, y, z + 0.04, c(0xe2d8e2), STONE); }
    };

    for (const h of HUTS) {
      const W = 4.4, D = 3.6, wall = 2.35 * h.floors, top = 0.7 + wall;
      at(h.x, h.z, h.turn);
      box(W + 0.7, 3.7, D + 1.5, 0, -1.15, 0.4, 0xa79db0, STONE);
      box(W + 0.96, 0.15, D + 1.76, 0, 0.64, 0.4, 0xd2c7d6, STONE);
      box(W, wall, D, 0, 0.7 + wall / 2, 0, 0xf6ead6, PLASTER);
      for (const x of [-1, 1]) for (const z of [-1, 1]) box(0.2, wall, 0.2, (x * W) / 2, 0.7 + wall / 2, (z * D) / 2, 0x7a4a33, TIMBER);
      for (let f = 1; f <= h.floors; f++) for (const z of [-1, 1]) box(W + 0.36, 0.2, 0.24, 0, 0.7 + 2.35 * f - 0.1, (z * D) / 2, 0x7a4a33, TIMBER);
      const tri = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, D * 0.39)]);
      for (const x of [-1, 1]) { const g = new THREE.ShapeGeometry(tri).rotateY((x * Math.PI) / 2).translate((x * W) / 2, top, 0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) + 2); put(g, 0xf6ead6, PLASTER); }
      for (const side of [-1, 1]) { const from = parts.length; wing(W + 1.3, D / 2 + 0.75, top + D * 0.39 + 0.12, side); const c = new THREE.Color(h.roof), col = parts[from].attributes.color; for (let i = 0; i < col.count; i++) c.toArray(col.array, i * 3); }
      box(W + 1.5, 0.18, 0.22, 0, top + D * 0.39 + 0.16, 0, 0x5e3a2c, TIMBER);
      box(0.62, 1.4, 0.62, W * 0.3, top + 1.5, -0.7, 0xa79db0, STONE);
      this.chimneys.push(new THREE.Vector3(W * 0.3, top + 2.3, -0.7).applyMatrix4(place));
      box(0.95, 1.75, 0.12, -0.85, 1.58, D / 2 + 0.03, 0x8c3b2e, TIMBER);
      for (const x of [-1.42, -0.28]) box(0.13, 1.95, 0.18, x, 1.65, D / 2 + 0.05, 0x5e3a2c, TIMBER);
      box(1.4, 0.15, 0.2, -0.85, 2.58, D / 2 + 0.05, 0x5e3a2c, TIMBER);
      const pane = (x: number, y: number, z: number, turn: number) => { put(new THREE.PlaneGeometry(0.95, 0.95).translate(0, 0, 0.03).rotateY(turn).translate(x, y, z), 0x222222, WINDOW); const g = new THREE.BoxGeometry(1.2, 0.12, 0.16); for (const o of [-0.54, 0.54]) put(g.clone().translate(0, o, 0).rotateY(turn).translate(x, y, z), 0x5e3a2c, TIMBER); };
      pane(1.05, 1.95, D / 2, 0);
      for (const x of [-1.1, 1.1]) for (let f = 0; f < h.floors; f++) pane(x, 1.95 + f * 2.3, -D / 2, Math.PI);
      stairs(D, 1);
      for (const x of [-1, 1]) pane((x * W) / 2, 1.95, 0, (x * Math.PI) / 2);
      if (h.floors > 1) { for (const x of [-1.1, 1.1]) pane(x, 4.25, D / 2, 0); for (const x of [-1, 1]) pane((x * W) / 2, 4.25, 0, (x * Math.PI) / 2); box(W, 0.1, 0.9, 0, 3.1, D / 2 + 0.45, 0x7a4a33, TIMBER); box(W, 0.08, 0.08, 0, 3.75, D / 2 + 0.86, 0x7a4a33, TIMBER); for (let x = -2; x <= 2; x += 0.5) box(0.06, 0.62, 0.06, x, 3.44, D / 2 + 0.86, 0x7a4a33, TIMBER); }
    }
    place.identity();
    const high = (i: number) => { const h = HUTS[i]; return new THREE.Vector3(h.x, field.terrainAt(h.x, h.z) + 0.7 + 2.35 * h.floors + 1.5, h.z); };
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [4, 0], [1, 5], [5, 6], [6, 3]]) {
      const p = high(a), q = high(b), n = Math.round(p.distanceTo(q) / 0.62), turn = Math.atan2(-(q.z - p.z), q.x - p.x), sag = (t: number) => p.clone().lerp(q, t).setY(p.y + (q.y - p.y) * t - Math.sin(t * Math.PI) * 1.5);
      for (let i = 1; i < n; i++) {
        const c = sag(i / n);
        const g = new THREE.PlaneGeometry(0.42, 0.56, 1, 2).translate(0, -0.28, 0), v = g.attributes.position;
        for (let k = 0; k < v.count; k++) if (v.getY(k) < -0.5) v.setX(k, 0);
        put(g.rotateY(turn).translate(c.x, c.y, c.z), FLAGS[i % 4], CLOTH, 1);
      }
      put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(sag)), 14, 0.02, 3), 0x5e3a2c, TIMBER);
    }
    lampPost();
    const whole = mergeGeometries(parts);

    parts = [];
    HUTS.forEach((h, i) => {
      const W = 4.4, D = 3.6, soot = 0x3b2b3d;
      at(h.x, h.z, h.turn);
      box(W + 0.7, 3.5, D + 1.5, 0, -1.25, 0.4, 0x7d7590, STONE);
      stairs(D, 0.72);
      for (const x of [-1, 1]) for (const z of [-1, 1]) { const tall = 0.7 + r() * 2.3; box(0.2, tall, 0.2, (x * W) / 2, 0.5 + tall / 2, (z * D) / 2, soot, TIMBER, [wild(0.3), 0, wild(0.3)]); }
      for (const back of i % 2 ? [-1] : [-1, 1]) for (let k = 0; k < 8; k++) { const tall = 0.35 + r() * (back < 0 ? 1.9 : 0.9) * (1 - Math.abs(k - 2.5) * 0.09), w = W / 8; box(w + 0.01, tall, 0.2, -W / 2 + w * (k + 0.5), 0.55 + tall / 2, (back * D) / 2, 0x857a90, PLASTER); }
      box(W + 0.8, 0.2, 0.2, wild(0.8), 1.15 + r() * 0.5, wild(1.6), soot, TIMBER, [0, wild(1.2), 0.2 + r() * 0.35]);
      for (let k = 0; k < 4; k++) box(0.13, 2 + r() * 1.4, 0.13, wild(W), 1 + r() * 0.5, wild(D), soot, TIMBER, [wild(2.2), r() * 3, wild(2.2)]);
      for (let k = 0; k < 5; k++) box(0.24, 0.07, 1 + r() * 0.9, wild(W + 2), 0.62, wild(D + 0.4), 0x4a3a4c, TIMBER, [wild(0.3), r() * 6, 0]);
      const foot = new THREE.Vector3(-0.85, 0, 4.15).applyMatrix4(place);
      solids.push({ x: h.x, z: h.z, r: 2.5, top: 999 }, { x: foot.x, z: foot.z, r: 1, top: 999 });
    });
    at(-7.4, 60.6, 0.5);
    box(0.16, 3.2, 0.16, 0, 1.4, 0, 0x3b2b3d, TIMBER, [0.06, 0, 0.12]);
    for (let i = 0; i < 5; i++) put(new THREE.PlaneGeometry(0.4, 0.5 + r() * 0.3, 1, 2).translate(0.25 + i * 0.5, 2.75 - i * i * 0.13 - 0.25, 0), i ? [0x8d5a78, 0x3f7f72, 0xa9b2cc][i % 3] : 0xc22f2f, CLOTH, 1);
    lampPost();
    const ruin = mergeGeometries(parts);

    const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'home', {
      uniforms: { uHome: this.home }, vHead: 'attribute vec3 aKind; varying vec3 vK; varying vec2 vPage;', fHead: 'varying vec3 vK; varying vec2 vPage; uniform float uHome;',
      v: { begin_vertex: '@\n vK = aKind; vPage = uv; transformed += vec3(sin(uTime * 2.3 + position.x * 1.7), .12 * sin(uTime * 3.1 + position.x), cos(uTime * 1.9 + position.z * 1.3)) * .13 * aKind.y;' },
      f: { emissivemap_fragment: PAINT.replace('@', '') },
    });
    [this.whole, this.ruin] = [whole, ruin].map((g) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    });
    this.whole.visible = false;
    solids.push({ x: 3.6, z: 60.6, r: 0.35, top: 999 });
    const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 1).scale(0.8, 1.7, 0.8).translate(3.6, field.terrainAt(3.6, 60.6) + 1.72, 60.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa84c).multiplyScalar(2.6) }));
    scene.add(flame);
  }

  set lit(k: number) { this.home.value = k; this.whole.visible = k > 0; this.ruin.visible = k <= 0; }
  get lit() { return this.home.value; }
}
