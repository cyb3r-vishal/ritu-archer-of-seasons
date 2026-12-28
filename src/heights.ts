import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm, MONSOON, rng, SPRING, SUMMER, WINTER, type Season } from './field';
import { COMMON, HAZE, HEAP, HEAP_V, INKED, patch, U } from './glsl';
import { BARK_NORMAL, bough, crown, leafMesh, leafTexture, ranges, tube } from './world';

const { sin, cos, max, min, PI } = Math, { lerp } = THREE.MathUtils;
export const SKY_Y = 400, DECK = SKY_Y - 50, EDGE = 108;
const v = new THREE.Vector3();

export const ISLES: { season: Season; x: number; y: number; z: number; r: number; deep: number }[] = [
  { season: SPRING, x: -98, y: SKY_Y - 6, z: -104, r: 25, deep: 34 }, { season: SUMMER, x: 104, y: SKY_Y + 3, z: -96, r: 23, deep: 30 },
  { season: MONSOON, x: 112, y: SKY_Y - 2, z: 88, r: 25, deep: 36 }, { season: WINTER, x: -110, y: SKY_Y + 6, z: 92, r: 24, deep: 32 },
];
const LAND = 0, ICE = 1, STONE = 2, GOLD = 3;

const hill = (k: number, r: number, x: number, z: number) => { const t = min(1, Math.hypot(x, z) / r); return (fbm(x * 0.07 + k * 9, z * 0.07 + 3) - 0.42) * 9 * (1 - t ** 3) + 1.6 * (1 - t * t) - 0.6; };
const rim = (k: number, a: number) => 0.8 + 0.42 * fbm(cos(a) * 1.3 + k * 7 + 20, sin(a) * 1.3 + 9);

function islet(k: number, r: number, deep: number, seg: number, top: number, under: number) {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= top + under; j++) for (let i = 0; i <= seg; i++) {
    const a = ((i % seg) / seg) * PI * 2, R = r * rim(k, a);
    if (j <= top) { const t = j / top, x = cos(a) * R * t, z = sin(a) * R * t; pos.push(x, hill(k, r, x, z), z); continue; }
    const u = (j - top) / under, rough = fbm(cos(a) * 2.2 + k * 5 + u * 2, sin(a) * 2.2 + u * 5), q = R * (1 - u) ** 0.58 * (1 + (rough - 0.5) * 0.7 * sin(u * PI)), x = cos(a) * q, z = sin(a) * q;
    pos.push(x, -0.6 - deep * u ** 1.15 * (0.7 + 0.6 * fbm(cos(a) * 1.6 + k * 3, sin(a) * 1.6 + 4)), z);
  }
  for (let j = 0; j < top + under; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mark = (g: THREE.BufferGeometry, of: number, made: number) => {
  const n = g.attributes.position.count, out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position); out.setAttribute('normal', g.attributes.normal);
  out.setAttribute('aOf', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [of, made]).flat(), 2));
  out.setIndex(g.index ?? [...Array(n).keys()]);
  return out;
};

export class Heights {
  group = new THREE.Group();
  free = new THREE.Vector4();
  rings = Array.from({ length: 6 }, () => ({ p: new THREE.Vector3(), turn: 0, wait: 0 }));
  private hoops!: THREE.InstancedMesh;
  private look = { uFree: { value: this.free }, uVel: { value: new THREE.Vector3(0, 0, 1) }, uFast: { value: 0 } };
  private r = rng(12);

  constructor(scene: THREE.Scene) {
    this.group.add(...this.clouds(), ...ranges([[300, 470, 120, 0.3, 7], [500, 760, 210, 0.52, 7]], DECK - 26), this.land(), ...this.woods(), this.falls(), this.hoop(), this.wind());
    this.group.visible = false;
    scene.add(this.group);
    this.reset();
  }

  reset() {
    this.free.set(0, 0, 0, 0);
    this.rings.forEach((o, i) => this.place(o, i));
  }
  private place(o: (typeof this.rings)[number], i: number) {
    const a = (i / 6) * PI * 2 + this.r() * 0.7, d = 40 + this.r() * 52;
    o.p.set(cos(a) * d, SKY_Y + lerp(-24, 40, this.r()), sin(a) * d);
    o.turn = a + this.r() * 0.8;
    o.wait = 0;
  }
  spend(i: number) { this.rings[i].wait = 11; }

  private clouds() {
    const lift = `
      float deck(vec2 p) { vec2 q = p + uTime * vec2(1.1, .7); return ${DECK.toFixed(1)} + (textureLod(uNoise, q * .00125, 0.).r - .5) * 62. + (textureLod(uNoise, q * .0047 + .31, 0.).r - .5) * 20.; }`;
    const plane = new THREE.PlaneGeometry(1680, 1680, 120, 120).rotateX(-PI / 2);
    const sea = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: U,
      vertexShader: COMMON + HAZE + lift + `
        varying vec3 vWp, vNw;
        void main() {
          vec2 p = position.xz + floor(cameraPosition.xz / 14.) * 14.; float y = deck(p), e = 9.; y -= smoothstep(60., 0., length(p - cameraPosition.xz)) * 6.;
          vNw = normalize(vec3(deck(p - vec2(e, 0.)) - deck(p + vec2(e, 0.)), 2. * e, deck(p - vec2(0., e)) - deck(p + vec2(0., e))));
          vWp = vec3(p.x, y, p.y); breathe(vWp - cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(vWp, 1.);
        }`,
      fragmentShader: COMMON + `
        varying vec3 vWp, vNw; varying vec4 vAir; varying float vThick;
        void main() {
          vec2 q = vWp.xz + uTime * vec2(1.1, .7); vec4 a = texture2D(uNoise, q * .011), b = texture2D(uNoise, q * .037 + a.rg * .06);
          vec3 n = normalize(vNw + vec3(a.r - .5, 0., a.g - .5) * .9 + vec3(b.r - .5, 0., b.g - .5) * .5), eye = normalize(cameraPosition - vWp);
          float k = dot(n, uSun) + (b.a - .5) * .16 + (a.r - .5) * .35 + vNw.y * .1;
          vec3 c = mix(uCloudShade, uCloudMid, smoothstep(-.1, .42, k) * .7 + smoothstep(.14, .24, k) * .3); c = mix(c, uCloudLit, smoothstep(.3, .85, k) * .65 + smoothstep(.52, .6, k) * .2);
          c += uSunTint * pow(max(dot(-eye, uSunDir), 0.), 6.) * smoothstep(.3, .75, a.r) * .5;
          gl_FragColor = vec4(mix(c, vAir.rgb, vThick), 1.);
        }`,
    }));
    const cells: number[] = [], span = 9;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) if (Math.hypot(i, j) <= span) cells.push(i, j);
    const order = Array.from({ length: cells.length / 2 }, (_, i) => [cells[i * 2], cells[i * 2 + 1]]).sort((a, b) => Math.hypot(...(a as [number, number])) - Math.hypot(...(b as [number, number]))).flat();
    const card = new THREE.PlaneGeometry(1, 1), many = (name: string, data: number[], size: number) => { const g = new THREE.InstancedBufferGeometry(); g.index = card.index; g.setAttribute('position', card.attributes.position); g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(data), size)); g.instanceCount = data.length / size; return g; };
    const paint = (fade: string, solid = '1.') => COMMON + HEAP + `
      varying float vNear, vHigh;
      void main() {
        Heap h = heap(${fade}); float k = h.light * .62 + vHigh * .75 - .08;
        vec3 c = mix(uCloudShade, uCloudMid, smoothstep(-.5, .0, k) * .55 + smoothstep(-.3, -.18, k) * .45); c = mix(c, uCloudLit, smoothstep(.05, .75, k) * .5 + smoothstep(.36, .46, k) * .5);
        c += (uCloudLit * .2 + uSunTint * .45) * h.thin * smoothstep(.1, .7, dot(h.n, uSun));
        gl_FragColor = vec4(mix(c, vBack.rgb, vBack.w), h.alpha * ${solid});
      }`;
    const heaps = new THREE.Mesh(many('aCell', order, 2), new THREE.ShaderMaterial({
      alphaToCoverage: true, uniforms: U,
      vertexShader: COMMON + HEAP_V + lift + `
        attribute vec2 aCell; varying float vNear, vHigh;
        void main() {
          vec2 c = floor(cameraPosition.xz / 27.) + aCell; float r = hash1(c), s = hash1(c + 31.7), size = 34. + 30. * r * r;
          vec2 p = (c + .5 + (vec2(hash1(c + 7.), hash1(c + 13.)) - .5) * .9) * 27.; float far = length(p - cameraPosition.xz), grow = smoothstep(${(span * 27).toFixed(1)}, ${(span * 27 - 60).toFixed(1)}, far);
          vNear = 0.;
          heapAt(vec3(p.x, deck(p) + size * (.08 + .1 * s) - (1. - grow) * 14., p.y), vec3((r - .5) * .7, 1., (s - .5) * .7), size * (.55 + .45 * grow), floor(s * 3.99), r, .0019); vHigh = (vP.y - deck(p)) / size - .12;
        }`,
      fragmentShader: paint('0.'),
    }));
    const r = rng(8), seeds = Array.from({ length: 34 * 4 }, () => r()), wisps = new THREE.Mesh(many('aSeed', seeds, 4), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: U,
      vertexShader: COMMON + HEAP_V + `
        attribute vec4 aSeed; varying float vNear, vHigh;
        void main() {
          const float B = 250.; vec2 xz = aSeed.xz * B + uTime * vec2(1.6, .9); xz += B * floor((cameraPosition.xz - xz) / B + .5);
          vec3 p = vec3(xz.x, ${SKY_Y.toFixed(1)} + mix(-36., 26., aSeed.y * aSeed.y), xz.y); float d = distance(p, cameraPosition), size = 5. + 11. * aSeed.w;
          vNear = max(smoothstep(size * .9 + 7., size * .4 + 2., d), smoothstep(B * .38, B * .5, length(xz - cameraPosition.xz)));
          heapAt(p, vec3(0., 1., 0.), size, floor(aSeed.w * 3.99), aSeed.x, .0019); vHigh = (vP.y - p.y) / size;
        }`,
      fragmentShader: paint('.3 + vNear * .6', '.6 * (1. - vNear)'),
    }));
    for (const m of [sea, heaps, wisps]) m.frustumCulled = false;
    sea.renderOrder = 1;
    wisps.renderOrder = 3;
    return [heaps, wisps, sea];
  }

  private land() {
    const parts: THREE.BufferGeometry[] = [], r = rng(61);
    ISLES.forEach(({ season, x, y, z, r: R, deep }) => {
      const put = (g: THREE.BufferGeometry, made: number, px = 0, py = 0, pz = 0) => parts.push(mark(g.translate(x + px, y + py, z + pz), season, made));
      put(islet(season, R, deep, 64, 20, 18), LAND);
      for (let i = 0; i < 9; i++) { const a = r() * PI * 2, d = R * (1.15 + r() * 0.55), s = 1.2 + r() * r() * 4.2; put(islet(season * 11 + i + 5, s, s * (1.1 + r() * 0.8), 18, 4, 7), LAND, cos(a) * d, -6 - r() * 20, sin(a) * d); }
      const at = (a: number, d: number) => { const px = cos(a) * d, pz = sin(a) * d; return [px, hill(season, R, px, pz), pz] as const; };
      if (season === WINTER) for (let i = 0; i < 22; i++) {
        const a = i * 2.4, d = i < 7 ? 1 + i * 0.55 : 4 + r() * R * 0.62, h = (i < 7 ? 13 - i * 1.1 : 2 + r() * 4) , w = h * 0.13, g = new THREE.CylinderGeometry(0.02, w, h, 6, 1).toNonIndexed(), [px, py, pz] = at(a, d);
        g.translate(0, h * 0.45, 0).rotateX((r() - 0.5) * 0.7).rotateZ((r() - 0.5) * 0.7);
        g.computeVertexNormals();
        put(g, ICE, px, py - 0.4, pz);
      }
      if (season === SUMMER) {
        const [px, py, pz] = at(0.6, 3), lathe = (pts: [number, number][], n = 28) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), n);
        put(lathe([[0, 0.9], [4.6, 0.9], [4.6, 0.6], [5, 0.6], [5, 0.3], [5.4, 0.3], [5.4, -2.5]], 8), STONE, px, py, pz);
        for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2 + PI / 8; put(lathe([[0.34, 0], [0.34, 0.3], [0.2, 0.42], [0.18, 3], [0.36, 3.3], [0.36, 3.5]], 10), STONE, px + cos(a) * 3.7, py + 0.9, pz + sin(a) * 3.7); }
        put(lathe([[3.1, 4.4], [4.9, 4.3], [5, 4.6], [3.9, 4.95], [3.6, 5.3]], 8), STONE, px, py, pz);
        put(lathe([[3.5, 5.2], [3.75, 6], [3.5, 7], [2.7, 8], [1.6, 8.8], [0.6, 9.5], [0.24, 9.9], [0.42, 10.2], [0.14, 10.6], [0.05, 11.4], [0, 11.5]]), GOLD, px, py, pz);
      }
    });
    const look = 'varying vec3 vWp, vNw; varying vec2 vOf;', mesh = new THREE.Mesh(mergeGeometries(parts), patch(new THREE.MeshLambertMaterial(), 'isle', {
      uniforms: this.look, vHead: 'attribute vec2 aOf; ' + look, fHead: look + 'uniform vec4 uFree;', v: { begin_vertex: '@\n vWp = position; vNw = normal; vOf = aOf;' },
      f: {
        color_fragment: `
          int made = int(vOf.y + .5); vec4 vS = vec4(equal(vec4(floor(vOf.x + .5)), vec4(0., 1., 2., 3.))); float L = dot(uFree, vS); vec3 nw = normalize(vNw), eyeWard = normalize(cameraPosition - vWp);
          if (made == 0) {
            vec4 ro = rockAt(vWp, dFdx(vWp), dFdy(vWp), 7.5, .85, nw); float bed = vWp.y * 1.1 + vfbm(vWp.xz * .35) * 3.4, layer = smoothstep(.35, .5, abs(fract(bed) - .5));
            vec3 rock = mix(vec3(.4, .36, .5), vec3(.8, .68, .62), ro.b) * (1. - .22 * layer);
            rock = mix(vec3(.34, .31, .46) * (.55 + .8 * ro.b), rock, L * .8 + .2);
            vec4 dab = texture2D(uPaint, vWp.xz * .055), cl = texture2D(uNoise, vWp.xz * .021);
            float top = smoothstep(.56, .66, nw.y + (.5 - ro.b) * .5);
            diffuseColor.rgb = mix(rock, turf(clump(dab, cl), vS, L), top);
            diffuseColor.rgb = mix(diffuseColor.rgb, PAL(uBase, vS, L) * .8, smoothstep(.45, .62, cl.r + (nw.y + .35) * .5) * step(nw.y, .5) * smoothstep(-1., .1, nw.y) * .7);
            toonShift = (ro.b - .5) * .3;
          } else if (made == 1) {
            float f = pow(1. - abs(dot(nw, eyeWard)), 2.); diffuseColor.rgb = mix(vec3(.46, .5, .66), mix(vec3(.42, .72, 1.), vec3(.94, .98, 1.), smoothstep(.0, 9., vWp.y - ${(SKY_Y + 6).toFixed(1)})), L) + f * .35;
          } else if (made == 2) diffuseColor.rgb = mix(vec3(.4, .37, .5), vec3(1., .88, .72), L) * (.85 + .2 * vfbm(vWp.xy * 2. + vWp.z));
          else diffuseColor.rgb = mix(vec3(.42, .36, .46), vec3(1., .7, .26), L);`,
        normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(nw, 0.)).xyz);',
        emissivemap_fragment: `
          if (made == 3) { vec3 R = reflect(-eyeWard, nw); float m = dot(R, uSun) * .5 + R.y * .4; totalEmissiveRadiance += vec3(1., .8, .4) * smoothstep(.5, .56, m) * (uKey * .7 + uAmb * .4) * (.25 + .75 * L); }
          if (made == 1) totalEmissiveRadiance += (airAt(reflect(-eyeWard, nw)) * .22 + vec3(.3, .6, 1.) * .22) * L;`,
      },
    }));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  private woods() {
    const r = rng(37), tree: number[] = [], turn: number[] = [], of: number[] = [], tufts: number[] = [];
    ISLES.forEach(({ season, x, y, z, r: R }) => {
      const spots: [number, number][] = [];
      for (let tries = 0; tries < 300 && spots.length < (season === WINTER ? 8 : 12); tries++) {
        const a = r() * PI * 2, d = (season === SUMMER ? 9 : season === WINTER ? 8 : 3) + r() * (R * 0.72 - 6), px = cos(a) * d, pz = sin(a) * d;
        if (spots.some(([ox, oz]) => Math.hypot(ox - px, oz - pz) < 4.6) || (season === SUMMER && Math.hypot(px - 2.5, pz - 1.7) < 8)) continue;
        spots.push([px, pz]);
        tree.push(x + px, y + hill(season, R, px, pz), z + pz, 0.95 + r() * 0.75);
        turn.push(-r() * PI * 2);
        of.push(season);
      }
      for (let i = 0; i < 420; i++) {
        const a = r() * PI * 2, edge = R * rim(season, a), d = edge * (r() < 0.45 ? 0.965 + r() * 0.03 : Math.sqrt(r()) * 0.95), px = cos(a) * d, pz = sin(a) * d;
        tufts.push(x + px, y + hill(season, R, px, pz), z + pz, season + r() * 0.99);
      }
    });
    const n = of.length, leaves = crown([[0, 4.7, 0, 1.6], [1.6, 3.7, 0.4, 1.15], [-1.5, 3.9, 0.6, 1.2], [0.2, 3.6, -1.6, 1.15], [0.3, 6, 0.2, 1.05], [-0.7, 5.3, -0.9, 0.95], [1, 5.1, 0.9, 0.95], [-0.1, 3.7, 1.6, 0.95]], 15, 1.5, 3);
    leaves.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array(tree), 4));
    leaves.setAttribute('aTurn', new THREE.InstancedBufferAttribute(new Float32Array(turn), 1));
    leaves.setAttribute('aOf', new THREE.InstancedBufferAttribute(new Float32Array(of), 1));
    leaves.instanceCount = n;
    const top = leafMesh(leaves, leafTexture(), 'ISLE', this.look), bark = 'varying float vL, vUp; varying vec4 vS; varying vec2 vBu; varying vec3 vWp;', twig = rng(4);
    const trunks = new THREE.InstancedMesh(mergeGeometries([
      ...bough(twig, [[0, -0.8, 0], [0.12, 1.2, 0.05], [-0.05, 2.4, 0], [0.05, 3.9, 0]], 0.34, 0.07, 3, 1), ...bough(twig, [[0, 1.7, 0], [0.7, 2.7, 0.2], [1.5, 3.8, 0.4]], 0.15, 0.045, 3, 1),
      ...bough(twig, [[0, 2, 0], [-0.6, 2.9, 0.3], [-1.4, 4.1, 0.6]], 0.14, 0.045, 3, 1), ...bough(twig, [[0, 2.2, 0], [0.1, 3, -0.7], [0.2, 3.9, -1.5]], 0.13, 0.045, 3, 1), tube([[0, 0.9, 0], [0.3, 0, 0.3], [0.8, -0.7, 0.7]], 0.16, 0.05),
    ]).setAttribute('aSeason', new THREE.InstancedBufferAttribute(new Float32Array(of), 1)), patch(new THREE.MeshLambertMaterial({ color: 0x86604a }), 'islebark', {
      uniforms: this.look, vHead: 'attribute float aSeason; uniform vec4 uFree; ' + bark, fHead: bark,
      v: { begin_vertex: '@\n vWp = (instanceMatrix * vec4(transformed, 1.)).xyz; transformed += normal * distance(vWp, cameraPosition) * uPixel * .36; vS = vec4(equal(vec4(aSeason), vec4(0., 1., 2., 3.))); vL = dot(uFree, vS); vUp = normal.y; vBu = uv;' },
      f: { color_fragment: 'vec4 bk = texture2D(uBark, vBu); diffuseColor.rgb = mix(vec3(.24, .21, .32), diffuseColor.rgb, vL) * (.45 + 1.1 * bk.b); diffuseColor.rgb = mix(diffuseColor.rgb, uTip[2], vS.z * vL * smoothstep(-.1, .6, vUp + (bk.a - .5) * .8));', normal_fragment_maps: BARK_NORMAL },
    }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) trunks.setMatrixAt(i, m.compose(v.fromArray(tree, i * 4), q.setFromAxisAngle(up, -turn[i]), new THREE.Vector3().setScalar(tree[i * 4 + 3])));
    trunks.castShadow = trunks.receiveShadow = true;
    trunks.frustumCulled = false;

    const blade: number[] = [], lean: number[] = [];
    for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3, x = cos(a) * 0.12, z = sin(a) * 0.12, w = 0.055; blade.push(x - sin(a) * w, 0, z + cos(a) * w, x + sin(a) * w, 0, z - cos(a) * w, x + cos(a) * 0.34, 0.85 + (i % 3) * 0.18, z + sin(a) * 0.34); lean.push(0, 0, 1); }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(lean, 1));
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(tufts), 4));
    g.instanceCount = tufts.length / 4;
    const grass = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...U, ...this.look },
      vertexShader: COMMON + HAZE + `
        attribute float aTip; attribute vec4 aAt; uniform vec4 uFree; varying vec3 vC;
        void main() {
          float r = fract(aAt.w), a = r * 40., size = (.7 + .9 * r); vec4 S = vec4(equal(vec4(floor(aAt.w)), vec4(0., 1., 2., 3.))); float L = dot(uFree, S);
          vec3 p = vec3(position.x * cos(a) - position.z * sin(a), position.y * (.55 + .45 * L), position.x * sin(a) + position.z * cos(a)) * size; p.xz += sin(uTime * vec2(1.6, 1.2) + aAt.xz * .3) * .14 * aTip;
          p += aAt.xyz; breathe(p - cameraPosition);
          vec3 c = mix(PAL(uBase, S, L), PAL(uTip, S, L), aTip * (.55 + .45 * r)); vC = mix(c * (uKey * (.45 + .4 * aTip) + uAmb), vAir.rgb, vThick);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.); }',
    }));
    grass.frustumCulled = false;
    return [top, trunks, grass];
  }

  private falls() {
    const { x, y, z, r: R } = ISLES.find((o) => o.season === MONSOON)!, a = 3.7, edge = R * rim(MONSOON, a), pos: number[] = [], uv: number[] = [], idx: number[] = [], n = 26, m = 8;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= m; i++) {
      const t = j / n, s = i / m - 0.5, wide = 5.5 * (1 + t * 0.7), out = edge - 3 + 3.6 * min(1, t * 5) + 5 * Math.sqrt(max(0, t - 0.1)), px = cos(a) * out - sin(a) * s * wide, pz = sin(a) * out + cos(a) * s * wide;
      pos.push(x + px, y + (t < 0.1 ? hill(MONSOON, R, cos(a) * (edge - 3), sin(a) * (edge - 3)) + 0.35 - t * 12 : -0.9 - (t - 0.1) * 58) + cos(s * PI) * 0.4, z + pz);
      uv.push(s + 0.5, t);
      if (j < n && i < m) { const o = j * (m + 1) + i; idx.push(o, o + 1, o + m + 1, o + 1, o + m + 2, o + m + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, ...this.look },
      vertexShader: COMMON + HAZE + 'varying vec2 u; void main() { u = uv; breathe(position - cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: COMMON + `
        uniform vec4 uFree; uniform sampler2D uWaves; varying vec2 u; varying vec4 vAir; varying float vThick;
        void main() {
          float run = uTime * .55, w = texture2D(uWaves, vec2(u.x * .62, u.y * .42 - run * .5)).b, f = texture2D(uWaves, vec2(u.x * 1.3 + .4, u.y * .8 - run * .9)).a, side = 1. - abs(u.x * 2. - 1.);
          float a = smoothstep(.0, .35, side + (w - .5) * .7) * smoothstep(1., .55, u.y + (f - .5) * .4) * uFree.y; if (a < .01) discard;
          vec3 c = mix(vec3(.18, .62, .74), vec3(.92, 1., 1.), smoothstep(.4, .62, w * .6 + f * .5 + u.y * .15)) * (uKey * .7 + uAmb);
          gl_FragColor = vec4(mix(c, vAir.rgb, vThick), a * .92);
        }`,
    }));
    mesh.renderOrder = 2;
    return mesh;
  }

  private hoop() {
    const ring = new THREE.TorusGeometry(4.6, 0.13, 8, 64), thin = new THREE.TorusGeometry(4.05, 0.045, 6, 64), air = new THREE.CircleGeometry(4.6, 40);
    const tag = (g: THREE.BufferGeometry, k: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, k, 0); return g; };
    const mesh = (this.hoops = new THREE.InstancedMesh(mergeGeometries([tag(ring, 0), tag(thin, 0), tag(air, 1)]), new THREE.ShaderMaterial({
      ...INKED, uniforms: { ...U },
      vertexShader: 'varying vec2 vP; varying float vK; void main() { vP = position.xy; vK = uv.x; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: COMMON + `varying vec2 vP; varying float vK;
        void main() {
          float r = length(vP) / 4.6, a = atan(vP.y, vP.x); vec3 gold = vec3(1.7, 1.12, .42);
          if (vK < .5) { gl_FragColor = vec4(gold * (.9 + .5 * sin(a * 6. - uTime * 5.)) + .25, .8); return; }
          float s = fract(a * .4775 + r * 1.3 - uTime * .5), curl = smoothstep(.12, .0, abs(s - .5) - .03 * r) * smoothstep(.15, .9, r); gl_FragColor = vec4(gold * (curl * .5 + .07 * r * r), curl * .16);
        }`,
    }), 6));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return mesh;
  }

  private wind() {
    const g = new THREE.InstancedBufferGeometry(), r = rng(44), n = 110;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -0.5, 0, 1, -0.5, 0, 1, 0.5, 0, -1, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(n * 4).map(() => r()), 4));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...INKED, uniforms: { ...U, ...this.look },
      vertexShader: COMMON + `
        attribute vec4 aSeed; uniform vec3 uVel; uniform float uFast; varying vec2 vQ; varying float vA;
        void main() {
          const vec3 B = vec3(64., 44., 64.); vec3 p = aSeed.xyz * B; p += B * floor((cameraPosition - p) / B + .5);
          vec3 w = normalize(uVel + 1e-4), off = p - cameraPosition; float d = length(off);
          vQ = vec2(position.x, position.y * 2.); vA = uFast * (.12 + .3 * aSeed.w) * smoothstep(3., 9., d) * smoothstep(32., 20., d);
          p += normalize(cross(w, off) + 1e-5) * position.x * (.012 + d * .0011) + w * position.y * (1.4 + 4. * aSeed.w) * uFast;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: 'varying vec2 vQ; varying float vA; void main() { float a = vA * step(abs(vQ.x), 1. - vQ.y * vQ.y); if (a < .01) discard; gl_FragColor = vec4(vec3(.95, .97, 1.) * a, a * .5); }',
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return mesh;
  }

  update(dt: number, clock: number, vel: THREE.Vector3) {
    this.look.uVel.value.copy(vel);
    this.look.uFast.value = THREE.MathUtils.smoothstep(vel.length(), 9, 26);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    this.rings.forEach((o, i) => {
      if (o.wait > 0 && (o.wait -= dt) <= 0) this.place(o, i);
      const s = o.wait > 0 ? max(0, (o.wait - 10.6) / 0.4) : 1;
      this.hoops.setMatrixAt(i, m.compose(v.copy(o.p).setY(o.p.y + sin(clock * 0.8 + i) * 0.8), q.setFromEuler(e.set(0, o.turn, clock * 0.4)), new THREE.Vector3().setScalar(max(0.0001, s))));
    });
    this.hoops.instanceMatrix.needsUpdate = true;
  }
  through(p: THREE.Vector3) { return this.rings.findIndex((o) => o.wait <= 0 && o.p.distanceToSquared(p) < 22); }
}
