import * as THREE from 'three';
import '@fontsource/rozha-one/400.css';
import '@fontsource/mukta/500.css';
import '@fontsource/mukta/600.css';
import './style.css';
import { Arrows, DROP, EMBER, FLOWER, Fx, SHARD, TINT } from './actors';
import { Beast } from './beast';
import { Sound } from './audio';
import { bake, type Maps } from './bake';
import { bedDistance, fbm, Field, LEAK, MONSOON, N, POOL, SPRING, START, SUMMER, TICK, TREE, WINTER, type Season } from './field';
import { Dragon } from './dragon';
import { Giant, HOME } from './giant';
import { U } from './glsl';
import { EDGE, Heights, ISLES, SKY_Y } from './heights';
import { Spirit } from './hero';
import { CALM, FIRM, GLAD, HALF, SAD, SHUT } from './sculpt';
import { HUTS } from './village';
import { buzz, Controls } from './input';
import { Film } from './post';
import { PETAL, YEAR } from './seasons';
import { Steed } from './steed';
import { Pace } from './pace';
import { GALE, World } from './world';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const DAY = 180;
const BREAK = 3;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;

const TIERS = [
  { mp: 8.3, out: 8.3, msaa: 4, grass: 1, reach: 78, shadow: 4096 },
  { mp: 4.2, out: 8.3, msaa: 4, grass: 1, reach: 72, shadow: 2048 },
  { mp: 2.1, out: 4.2, msaa: 2, grass: 0.8, reach: 62, shadow: 1536 },
  { mp: 1.4, out: 2.1, msaa: 0, grass: 0.62, reach: 52, shadow: 1024 },
  { mp: 1, out: 2.1, msaa: 0, grass: 0.5, reach: 46, shadow: 1024 },
  { mp: 0.7, out: 2.1, msaa: 0, grass: 0.38, reach: 40, shadow: 1024 },
  { mp: 0.48, out: 1.5, msaa: 0, grass: 0.3, reach: 34, shadow: 768 },
];
const BUDGET = 12;

type State = 'title' | 'story' | 'play' | 'pause' | 'rouse' | 'wake' | 'end';
interface Beat { say: string; for: number; cut?: boolean; on?: () => void; run: (k: number, t: number, dt: number) => void }
const [WHITE, SNOW, MIST, POLLEN, SOOT, DUST, CLOUD, SHADOW] = [0xffffff, 0xf2f7ff, 0xbfe8ea, 0xffd3e4, 0x6b5664, 0xb3a2b4, 0xb9a6ea, 0x2b1c4a].map((c) => new THREE.Color(c));
const along = (stops: number[], k: number) => { const x = clamp(k, 0, 0.9999) * (stops.length - 1), i = x | 0; return lerp(stops[i], stops[i + 1], x - i); };

class Game {
  state: State = 'title';
  field = new Field();
  world: World;
  spirit: Spirit;
  beast: Beast;
  arrows: Arrows;
  fx: Fx;
  giant: Giant;
  heights: Heights;
  steed: Steed;
  dragon: Dragon;
  act = 1;
  private aloft = false;
  private won = false;
  private gold = 0;
  private gloom = 0;
  private goal = -1;
  private hoops = 0;
  private comets: { season: Season; from: THREE.Vector3; t: number }[] = [];
  private heading = new THREE.Vector3();
  private arc = 0;
  private retry: (() => void) | null = null;
  private recall = () => {};
  private nudge = 0;
  sound = new Sound();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
  time = 0;
  clock = 0;
  yaw = Math.PI;
  pitch = -0.05;
  season: Season = MONSOON;
  drawing = false;
  broken = 0;
  shots = 0;
  private swaps = 0;
  private snap = 0;
  private controls: Controls;
  private film: Film;
  private ink = 0;
  private rush = 0;
  private simDebt = 0;
  private freeze = 0;
  private trauma = 0;
  private punch = 0;
  private hurt = 0;
  private respawn = 0;
  private leaked = false;
  private stateTime = 0;
  private aliveShown = -1;
  private alive = 0;
  private lure = new THREE.Vector3(TREE.x, 0, TREE.z);
  private look = new THREE.Vector3();
  private camPos = new THREE.Vector3();
  private aimAt = new THREE.Vector3();
  private marker: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private front = 0;
  private fronts = [0, 1, 2, 3].map(() => ({ age: 9, r: 0, time: 1 }));
  tier = 0;
  private fit = [0, 0];
  private tuned = false;
  private judge = new Pace();
  private pace = 0.0167;
  private owed = 0;
  private shadowTurn = false;
  private last = 0;
  private beat = -1;
  private beatTime = 0;
  private sky = 0.2;
  private shotLook = new THREE.Vector3();
  private shotFov = 50;
  private after = () => {};

  constructor(public renderer: THREE.WebGLRenderer, maps: Maps) {
    const r = renderer, { scene } = (this.world = new World(this.field, maps));
    this.spirit = new Spirit(scene, this.field);
    this.beast = new Beast(scene, this.field);
    this.arrows = new Arrows(scene, this.field);
    this.fx = new Fx(scene, this.field);
    this.giant = new Giant(scene, this.field, {
      bolt: (at) => this.bolt(at),
      slam: (at) => {
        this.fx.smoke(at, DUST, 14, 11, 9, 2.2, 0, 3);
        this.fx.burst(at, new THREE.Color(0.32, 0.26, 0.42), 46, 15, 0.4, 20, 1.6, 0, 0, SHARD);
        this.fx.ring(at, this.hot.setRGB(1.1, 0.6, 1.9), 15, 0.9, SUMMER);
        this.fx.flare(this.above.copy(at).setY(at.y + 2), this.hot, 22, 0.35);
        this.shake(0.55);
        this.sound.play('slam');
      },
      hurt: (from) => this.wound(from),
      open: () => this.sound.play('open'),
      trail: (at, s) => this.fx.burst(at, this.tmpC.copy(TINT[s]).multiplyScalar(1.8), 2, 2.2, 0.28, 1, 1.1),
      home: (s, x, z) => {
        this.field.bloom(x, z, s, 44, 3.2, false, false);
        this.glow(x, z, s, 44, 3.2);
        this.fx.burst(this.want.set(x, this.field.groundAt(x, z), z), this.tmpC.copy(TINT[s]).multiplyScalar(1.6), 110, 16, 0.22, 12, 1.8, 0.05);
        this.fx.pillar(this.want, this.tmpC, 5, 48, 2.6, s);
        this.fx.flare(this.above.copy(this.want).setY(this.want.y + 3), this.tmpC, 28, 0.8);
        this.spirit.lamps = Math.min(5, this.spirit.lamps + 1);
        this.shake(0.3);
        this.sound.play('home');
      },
      gone: () => this.win(),
    });
    this.heights = new Heights(scene);
    this.steed = new Steed(scene);
    this.dragon = new Dragon(scene, {
      roar: () => { this.sound.play('drake'); this.shake(0.5); },
      warn: (at) => { this.sound.play('growl'); this.fx.flare(at, this.hot.setRGB(3, 0.9, 0.3), 18, 0.7); },
      orb: (at) => { this.sound.play('orb'); this.fx.flare(at, this.hot.setRGB(1.6, 0.6, 1.4), 9, 0.3); },
      burst: (at) => { this.sound.play('pop'); this.fx.burst(at, this.hot.setRGB(1.5, 0.5, 1.3), 30, 9, 0.16, 0, 0.7, 0.04); this.fx.flare(at, this.hot, 9, 0.3); },
      hurt: (from) => this.wound(from),
      gone: () => this.sunrise(),
    });
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.film = new Film(r, scene, this.camera);
    this.spirit.solids = this.world.solids;
    this.world.solids.push(this.giant.solid);

    this.marker = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.8, 30, 24, 1, true).translate(0, 15, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uC: { value: new THREE.Color() }, uA: { value: 0 } },
      vertexShader: 'varying vec2 u; varying float f; void main(){ u = uv; vec3 n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.); f = abs(dot(n, normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 uC; uniform float uTime, uA; varying vec2 u; varying float f; void main(){ float a = pow(max(0., 1. - u.y), 1.8) * f * f * (.55 + .2 * sin(u.y * 26. - uTime * 4.)); gl_FragColor = vec4(uC * a * uA, a * uA); }',
    }));
    this.marker.frustumCulled = false;
    this.world.scene.add(this.marker);

    this.buildHud();
    this.controls = this.bind();
    this.reset();
  }

  async start(step: (label: string, part: number) => Promise<void>) {
    this.setTier(0);
    this.update(0.016);
    await step('Lighting the sky', 0.46);
    const scene = this.world.scene, hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) { hidden.push(o); o.visible = true; }
      if (o.frustumCulled && !('bare' in o.userData)) { culled.push(o); o.frustumCulled = false; }
    });
    this.renderer.setRenderTarget(this.film.shot);
    const compiled = this.renderer.compileAsync(scene, this.camera);
    this.renderer.setRenderTarget(null);
    await Promise.all([compiled, document.fonts.ready]);
    await step('Waking every season', 0.7);
    for (const y of YEAR) this.hit(this.tmp.set(4, this.field.groundAt(4, 44), 44), y.id, 1, null);
    for (let i = 0; i < 30; i++) { this.field.step(TICK); this.fx.update(1 / 60); }
    this.world.update(0.016, this.spirit.pos, this.look, this.camera);
    const kinds = new THREE.Group(), none = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) none.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
    const stand = (side: THREE.Side, kind: number) => {
      const mat = new THREE.MeshBasicMaterial({ side }), m = kind ? new THREE.InstancedMesh(none, mat, 1) : new THREE.Mesh(none, mat);
      if (kind === 2 && m instanceof THREE.InstancedMesh) m.setColorAt(0, this.tmpC);
      m.castShadow = true;
      m.frustumCulled = false;
      kinds.add(m);
    };
    stand(THREE.FrontSide, 1);
    for (const side of [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide]) for (const kind of [0, 2, 1]) stand(side, kind);
    scene.add(kinds);
    this.cost(2);
    scene.remove(kinds);
    kinds.children.forEach((m) => ((m as THREE.Mesh).material as THREE.Material).dispose());
    none.dispose();
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
    this.reset();
    this.update(0.016);
    await step('Tuning to this device', 0.86);
    this.fit[0] = this.measure(0);
    this.soar();
    this.update(0.016);
    this.fit[1] = this.measure(Math.max(0, this.fit[0] - 2));
    this.tuned = true;
    this.reset();
    this.update(0.016);
    await step('Ready', 1);
    addEventListener('resize', () => this.resize());
    this.renderer.setAnimationLoop((t) => this.frame(t));
    document.body.classList.add('ready');
  }

  private cost(frames: number) {
    const gl = this.renderer.getContext(), t = performance.now();
    for (let i = 0; i < frames; i++) { this.renderer.shadowMap.needsUpdate = true; this.film.render(); }
    this.renderer.setRenderTarget(null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
    return (performance.now() - t) / frames;
  }
  private px = new Uint8Array(4);

  private measure(from: number) {
    this.setTier(from);
    for (const t = performance.now(); performance.now() - t < 250; ) this.cost(1);
    while (this.tier < TIERS.length - 1) {
      this.cost(2);
      let ms = this.cost(1);
      for (let i = 0; i < 4 && ms > BUDGET && ms < BUDGET * 3; i++) ms = Math.min(ms, this.cost(3));
      if (ms < BUDGET) break;
      this.setTier(Math.min(TIERS.length - 1, this.tier + (ms > BUDGET * 3 ? 2 : 1)));
    }
    return this.tier;
  }

  private setTier(i: number) {
    this.tier = i;
    const t = TIERS[i], shadow = this.world.sunLight.shadow;
    this.world.setDetail(t.grass, t.reach, i < 3);
    this.renderer.shadowMap.autoUpdate = i < 3;
    if (shadow.mapSize.x !== t.shadow) { shadow.mapSize.setScalar(t.shadow); shadow.map?.dispose(); shadow.map = null; }
    this.resize();
  }

  private buildHud() {
    $('#lamps').innerHTML = '<svg viewBox="0 0 34 44"><path class="fire" d="M17 4c5 7 7 11 7 15a7 7 0 0 1-14 0c0-4 2-8 7-15z"/><path class="bowl" d="M3 28h28c0 8-6 13-14 13S3 36 3 28z"/></svg>'.repeat(5);
    const petal = (y: (typeof YEAR)[number]) => `<svg viewBox="0 0 74 84"><path class="petal" d="${PETAL}"/><path class="sign" d="${y.sign}"/></svg>`, tint = (s: Season) => `--c:#${TINT[s].getHexString()}`;
    $('#lotus').innerHTML = YEAR.map((y, i) => `<div data-s="${y.id}" data-slot="${i}" style="${tint(y.id)}">${petal(y)}<b>${y.name}</b><span>${i + 1} · ${y.en}</span></div>`).join('');
    $('#seals').innerHTML = YEAR.map((y) => `<i data-s="${y.id}" style="${tint(y.id)}">${petal(y)}</i>`).join('');
    $('#guide .arrows').innerHTML = YEAR.map((y, i) => `<div style="${tint(y.id)}">${petal(y)}<b>${y.name}<small>${y.en}<span class="desk"> · key ${i + 1}</span></small></b><p>${y.does}</p></div>`).join('');
    $('#aim g').innerHTML = [0, 90, 180, 270].map((a) => `<g transform="rotate(${a})"><path d="M-9 0Q0 -13 9 0"/></g>`).join('');
    this.ui.arcs = [...document.querySelectorAll('#aim g g')];
    this.ui.lamps = [...document.querySelectorAll('#lamps svg')];
  }

  private bind() {
    const canvas = this.renderer.domElement;
    const KEYS = ['', 'ritu-guide', 'ritu-sky'], seen = (n: number) => { try { return !!localStorage.getItem(KEYS[n]); } catch { return false; } };
    let page = 0, level = 0, first = 0, end = 3;
    const guide = (to: number | null, start = level) => {
      level = start;
      document.body.classList.toggle('guiding', to !== null);
      if (to === null) return void (level = 0);
      page = to;
      first = level === 2 ? 3 : 0;
      end = level === 1 ? 2 : 3;
      document.querySelectorAll('#guide article').forEach((a, i) => a.classList.toggle('on', i === page));
      document.querySelectorAll<HTMLElement>('#guide .steps li').forEach((a, i) => { a.hidden = i < first || i > end; a.classList.toggle('on', i <= page); });
      $('#next').textContent = page < end ? 'Next' : level ? 'Begin' : 'Got it';
      $('#back').textContent = page > first ? 'Back' : level ? 'Skip' : 'Close';
      $('#guide .card').scrollTop = 0;
      $('#next').focus();
    };
    const begin = (n = this.act === 3 ? 2 : 1) => {
      guide(null);
      try { localStorage.setItem(KEYS[n], '1'); } catch {}
      this.sound.start();
      if (this.retry) this.retry(); else if (n === 2) this.soar(); else this.reset();
      this.go('play');
      if (c.touch) {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        void document.documentElement.requestFullscreen?.().then(() => o.lock?.('landscape')).catch(() => {});
      }
      c.lock();
    };
    const again = () => { this.retry = null; begin(); };
    const enter = (n: number) => {
      this.retry = null;
      this.sound.start();
      if (seen(n)) begin(n); else this.tell(() => guide(n === 2 ? 3 : 0, n), n === 2 ? this.ascent : this.tale);
    };
    const mute = () => {
      this.sound.setMuted(!this.sound.muted);
      $('#mute').textContent = this.sound.muted ? 'Sound off' : 'Sound on';
      $('#mute').setAttribute('aria-pressed', String(this.sound.muted));
    };
    const tilts = document.querySelectorAll<HTMLElement>('button.tilt');
    const c = new Controls(canvas, {
      playing: () => this.state === 'play',
      look: (yaw, pitch) => this.turn(yaw, pitch),
      draw: (on) => { if (this.state !== 'play') return; if (!on) this.release(); else { this.drawing = true; this.sound.play('draw'); } },
      swap: (slot, dir = 1) => { if (this.state === 'play') this.pick(YEAR[slot ?? (YEAR.findIndex((y) => y.id === this.season) + dir + 4) % 4].id); },
      pause: () => { if (this.state === 'play') { this.go('pause'); if (document.pointerLockElement) document.exitPointerLock(); } },
      restart: () => { if (this.state !== 'title' && this.state !== 'story' && this.state !== 'rouse') again(); },
      mute,
      gyro: (state) => {
        tilts.forEach((b) => { b.textContent = `Gyro aim: ${state}`; b.setAttribute('aria-pressed', String(state === 'on')); });
        try { localStorage.setItem('ritu-gyro', state === 'on' ? '1' : ''); } catch {}
      },
    });
    $('#play').onclick = () => enter(1);
    $('#fly').onclick = () => enter(2);
    $('#tale').onclick = () => { this.sound.start(); this.tell(() => {}, [...this.tale, ...this.ascent]); };
    $('#skip').onclick = () => this.endStory();
    $('#how').onclick = () => guide(0, 0);
    $('#help').onclick = () => guide(this.act === 3 ? 3 : 0, 0);
    $('#next').onclick = () => (page < end ? guide(page + 1) : level ? begin(level) : guide(null));
    $('#back').onclick = () => (page > first ? guide(page - 1) : level ? begin(level) : guide(null));
    const hurry = () => { if (this.state === 'rouse' && this.stateTime > BREAK + 0.8) this.enterStorm(); };
    addEventListener('pointerdown', hurry);
    addEventListener('keydown', (e) => { if (e.code === 'Space') hurry(); });
    addEventListener('keydown', (e) => { if (e.code !== 'Escape') return; if (this.state === 'story') this.endStory(); else if (document.body.classList.contains('guiding')) guide(null); });
    $('#again').onclick = () => (this.won && this.act === 2 ? enter(2) : begin());
    $('#over').onclick = () => { this.retry = null; begin(1); };
    $('#restart').onclick = again;
    $('#leave').onclick = () => { this.reset(); this.go('title'); };
    $('#mute').onclick = mute;
    $('#resume').onclick = () => { this.go('play'); c.lock(); };
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.state === 'play' && !c.touch) this.go('pause'); });
    const away = () => { c.clear(); this.drawing = false; if (this.state === 'play') this.go('pause'); };
    addEventListener('blur', away);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

    const speed = $<HTMLInputElement>('#speed');
    try { c.speed = +(localStorage.getItem('ritu-look') ?? 1) || 1; } catch {}
    speed.value = String(c.speed);
    speed.oninput = () => { c.speed = +speed.value; try { localStorage.setItem('ritu-look', speed.value); } catch {} };

    tilts.forEach((b) => { b.onclick = () => void c.setGyro(!c.gyro); });
    c.findGyro(() => {
      document.body.classList.add('tilts');
      try { if (!localStorage.getItem('ritu-gyro')) return; } catch { return; }
      if (c.mustAsk) addEventListener('click', () => void c.setGyro(true), { once: true }); else void c.setGyro(true);
    });
    return c;
  }

  private pick(s: Season) {
    if (s === this.season) return;
    this.season = s;
    this.swaps++;
    this.sound.play('pick');
    const p = this.spirit.pos, c = this.hot.copy(TINT[s]).multiplyScalar(1.5);
    this.fx.ring(p, c, 2.6, 0.5, s);
    this.fx.burst(this.above.copy(p).setY(p.y + 1), c, 10, 3.5, 0.06, -2, 0.7, 0.1, 1.2);
    this.showSeason();
  }
  private showSeason() {
    document.querySelectorAll<HTMLElement>('#lotus div').forEach((d) => d.classList.toggle('on', +d.dataset.s! === this.season));
    document.documentElement.style.setProperty('--season', '#' + TINT[this.season].getHexString());
  }

  private turn(yaw: number, pitch: number) {
    if (this.state !== 'play') return;
    const k = lerp(1, 0.6, this.spirit.draw);
    this.yaw -= yaw * k;
    this.pitch = clamp(this.pitch - pitch * k, this.aloft ? -1.25 : -1.1, this.aloft ? 1.25 : 0.95);
  }

  go(s: State) {
    this.state = s;
    this.stateTime = 0;
    document.body.dataset.state = s;
    if (s !== 'play') this.drawing = false;
    else (document.activeElement as HTMLElement | null)?.blur();
    if (s !== 'play' && s !== 'rouse') this.controls.clear();
    if (s === 'end' && document.pointerLockElement) document.exitPointerLock();
  }

  reset() {
    this.field.reset();
    this.spirit.reset(START.x, START.z);
    this.beast.spawn(-15, 12);
    this.arrows.clear();
    this.fx.clear();
    this.time = this.broken = this.shots = this.respawn = this.hurt = this.trauma = this.punch = this.freeze = 0;
    this.yaw = Math.PI;
    this.pitch = -0.02;
    this.season = MONSOON;
    this.drawing = this.leaked = false;
    this.retry = null;
    this.setAct(1);
    this.climb(false);
    this.giant.remove();
    this.world.village.lit = 0;
    this.won = false;
    this.gold = this.gloom = this.hoops = 0;
    this.comets.length = this.landed.length = 0;
    U.uWake.value = U.uFill.value = U.uFlash.value = U.uGale.value = 0;
    this.fronts.forEach((f) => (f.age = 9));
    this.lure.set(TREE.x, 0, TREE.z);
    this.showSeason();
  }

  private paint(x: number, z: number, season: Season, r: number, time = 1.1, soft = false) {
    this.field.bloom(x, z, season, r, time, soft);
    this.glow(x, z, season, r, time);
  }
  private glow(x: number, z: number, season: Season, r: number, time: number) {
    const i = this.front++ % 4;
    this.fronts[i] = { age: 0, r, time };
    U.uFronts.value[i].set(x, z, 0, 1);
    U.uFrontCol.value[i].copy(TINT[season]).multiplyScalar(0.95);
  }

  private shake(k: number) { this.trauma = Math.min(1, this.trauma + k); }

  private bolt(at: THREE.Vector3) {
    this.field.drain(at.x, at.z, 6, 0.9);
    this.fx.burst(at, new THREE.Color(1.6, 1.3, 2.4), 32, 12, 0.07, 14, 0.9, 0.12);
    this.fx.ring(at, this.hot.setRGB(1.3, 1, 2.3), 6.5, 0.6, WINTER);
    this.fx.flare(this.above.copy(at).setY(at.y + 1.5), this.hot, 10, 0.35);
    this.fx.light(at, new THREE.Color(0xb9a0ff), 26);
    U.uFlash.value = Math.max(U.uFlash.value, calm ? 0.08 : 0.4);
    this.shake(0.4 * clamp(1 - at.distanceTo(this.spirit.pos) / 40, 0.1, 1));
    this.sound.play('thunder');
  }

  private release() {
    if (!this.drawing) return;
    this.drawing = false;
    const p = this.spirit.draw;
    this.spirit.draw = 0;
    if (p < 0.12) return;
    const from = this.spirit.bowPoint(this.above);
    this.arrows.fire(from, this.aimAt, this.season, p, this.aloft ? this.goal : -1);
    this.spirit.loose();
    this.fx.flare(from, this.hot.copy(TINT[this.season]).multiplyScalar(1 + p), 1.6 + p * 1.8, 0.25);
    if (this.controls.touch) buzz(12);
    this.shots++;
    this.punch = 3 + p * 4;
    this.trauma = Math.min(1, this.trauma + 0.12);
    this.sound.play('loose');
  }

  private touch = (p: THREE.Vector3) => (this.aloft ? this.dragon.strike(p) : this.beast.alive && this.beast.centre(this.tmp).distanceTo(p) < 1.7 ? 'beast' : this.giant.strike(p));

  private hit(at: THREE.Vector3, season: Season, power: number, what: 'beast' | 'seal' | 'mask' | 'cloud' | 'heart' | 'sun' | 'orb' | 'scale' | null) {
    if (what === 'heart' || what === 'sun' || what === 'orb' || what === 'scale') return this.pierce(at, season, power, what);
    if (this.aloft) return;
    const r = 5.5 + power * 5, { beast, fx, sound } = this, near = beast.alive && beast.pos.distanceTo(at) < r * 0.6;
    const hot = this.hot.copy(TINT[season]).multiplyScalar(2), up = this.above.copy(at).setY(at.y + 1.2);
    if (what === 'beast' || what === 'mask' || (what === 'seal' && this.giant.target?.season === season)) this.mark();
    if (what === 'beast' && beast.state === 'frozen') return this.shatter(WINTER);
    if (what === 'mask') return this.fell(at);
    if (what === 'seal') {
      if (this.giant.answer(season)) {
        fx.burst(at, hot, 130, 20, 0.4, 10, 1.8, 0.05);
        fx.flare(at, hot, 56, 0.7);
        fx.smoke(at, CLOUD, 10, 13, 13, 1.8, -1, 2);
        this.impact(season, 0.09);
        this.punch = 7;
        this.shake(0.5);
        sound.play('burn');
        if (this.controls.touch) buzz(30);
        return;
      }
      this.nudge = 2.5;
      sound.play('wrong');
    }
    if (what === 'seal' || what === 'cloud') return fx.smoke(at, CLOUD, 6, 5, 8, 1.1);
    this.paint(at.x, at.z, season, r);
    this.lure.copy(at);
    fx.light(at, TINT[season], 40);
    fx.flare(up, hot, 5 + power * 4);
    fx.ring(at, hot, r, 0.9, season);
    this.shake(0.35 * clamp(1 - at.distanceTo(this.spirit.pos) / 60, 0.1, 1));
    if (season === MONSOON) { fx.pillar(at, hot, 2.4, 17, 1.6, season); fx.burst(at, new THREE.Color(0.55, 1.1, 1.15), 60, 11, 0.16, 17, 1, 0.07, 0, DROP); fx.smoke(at, MIST, 7, 4.5, 3.4, 1.3); sound.play('monsoon'); }
    if (season === WINTER) { fx.pillar(at, hot, 2.4, 11, 1.1, season); fx.burst(at, new THREE.Color(0.75, 0.95, 1.2), 46, 9, 0.17, 9, 1.5, 0, 0, SHARD); fx.smoke(at, SNOW, 9, 5.5, 3.6, 1.5); fx.iceSpikes(at, r); sound.play('winter'); }
    if (season === SPRING) {
      fx.pillar(at, hot, 2.6, 10, 1.5, season);
      fx.burst(at, new THREE.Color(1.05, 0.62, 0.8), 74, 10, 0.17, 1.6, 2.6, 0, 1.4, FLOWER);
      fx.smoke(at, POLLEN, 5, 3.6, 2.8, 1.2, -0.3);
      sound.play('spring');
      if (near) beast.bind(); else fx.blossom(at);
    }
    if (season === SUMMER) {
      if (near && beast.state === 'bound') return this.shatter(SUMMER);
      if (near) beast.scorch();
      fx.pillar(at, hot, 2.4, 11, 1.4, season);
      fx.burst(at, new THREE.Color(2.4, 1, 0.2), 60, 10, 0.13, -4, 1.5, 0.07, 0, EMBER);
      fx.smoke(at, SOOT, 10, 4, 4.4, 1.5, 1, 4);
      sound.play('summer');
    }
  }
  private impact(by: Season, hold: number) {
    this.freeze = hold;
    if (calm) return;
    this.ink = 0.1;
    this.film.look.uInkCol.value.copy(TINT[by]);
  }
  private hot = new THREE.Color();
  private above = new THREE.Vector3();

  private mark() {
    const a = this.ui.aim;
    a.classList.remove('hit');
    void a.getBoundingClientRect();
    a.classList.add('hit');
  }

  private shatter(by: Season) {
    const c = this.beast.centre(new THREE.Vector3()), ice = by === WINTER;
    if (ice) { this.fx.burst(c, new THREE.Color(0.7, 0.95, 1.3), 110, 13, 0.34, 17, 1.7, 0, 0, SHARD); this.fx.smoke(c, SNOW, 9, 5.5, 4.4, 1.3); }
    else { this.fx.burst(c, new THREE.Color(2.6, 1, 0.2), 100, 13, 0.2, 3, 1.7, 0.06, 0, EMBER); this.fx.smoke(c, SOOT, 14, 5.5, 5.4, 1.7, 1.15, 4); }
    this.fx.burst(c, new THREE.Color(0.9, 0.35, 1.9), 40, 9, 0.12, -2, 1.5, 0.08);
    this.fx.flare(c, this.hot.copy(TINT[by]).multiplyScalar(1.4), 20, 0.6);
    this.fx.ring(c, this.hot, 10, 0.8, by);
    this.fx.pillar(this.beast.pos, this.hot, 2.6, 13, 1.3, by);
    this.fx.light(c, TINT[by], 90);
    if (this.controls.touch) buzz([20, 40, 30]);
    this.beast.remove();
    this.broken++;
    this.spirit.lamps = Math.min(5, this.spirit.lamps + 1);
    this.respawn = 16;
    this.impact(by, 0.09);
    this.shake(0.6);
    this.punch = 7;
    this.sound.play(ice ? 'shatter' : 'burn');
    this.paint(c.x, c.z, SPRING, 13, 1.6, true);
  }

  private setAct(n: number) {
    this.act = n;
    document.body.dataset.act = String(n);
  }

  private rouse(dt: number) {
    const t = this.stateTime, k = t - BREAK, { giant, field } = this;
    this.gold = Math.min(1, t / 2.4);
    U.uWake.value = k < 0 ? Math.min(1, t / 2.2) : lerp(1, 0.1, smoothstep(k, 0.8, 5));
    if (k < 0) return;
    U.uGale.value = k;
    this.gloom = smoothstep(k, 0, 4.5);
    field.drain(giant.solid.x, giant.solid.z, 20 + GALE * k, dt * 1.3);
    this.thunder(dt, 0.6 + k * 0.25);
    if (k - dt <= 0) { this.sound.play('storm'); this.shake(0.35); }
    if (k > 4 && !giant.here) { giant.rise(); this.sound.play('roar'); this.shake(0.8); }
    if (k > 9.4) this.enterStorm();
  }
  private thunder(dt: number, often: number) {
    if (Math.random() > dt * often) return;
    U.uFlash.value = calm ? 0.06 : 0.22 + Math.random() * 0.2;
    this.sound.play('thunder');
  }
  private enterStorm() {
    const s = this.spirit;
    if (!this.giant.here) this.giant.rise(true);
    this.gold = 1;
    this.gloom = 0;
    this.field.drain(TREE.x, TREE.z, 200, 9);
    U.uWake.value = 0.1;
    U.uGale.value = Math.max(U.uGale.value, 9);
    this.recall = this.field.snapshot();
    this.setAct(2);
    s.reset(-31, 14);
    s.safe = 1;
    this.yaw = Math.atan2(this.giant.solid.x - s.pos.x, this.giant.solid.z - s.pos.z);
    this.pitch = 0.3;
    this.go('play');
    if (this.locked && !document.pointerLockElement) this.go('pause');
  }
  private locked = false;

  private faceGiant() {
    const time = this.time, shots = this.shots, broken = this.broken;
    this.reset();
    this.recall();
    Object.assign(this, { time, shots, broken });
    this.beast.remove();
    U.uFill.value = 1;
    this.giant.rise(true);
    this.enterStorm();
  }

  private fell(at: THREE.Vector3) {
    this.giant.fall();
    for (const y of YEAR) this.fx.burst(at, new THREE.Color().copy(TINT[y.id]).multiplyScalar(2), 90, 20, 0.45, 7, 2.6, 0.03);
    this.fx.smoke(at, CLOUD, 20, 26, 20, 2.6, -1, 4);
    this.fx.flare(at, this.hot.setRGB(3, 2.6, 2.2), 110, 1.3);
    this.impact(SUMMER, 0.14);
    this.punch = 9;
    this.shake(1);
    this.sound.play('shatter');
    this.sound.play('roar');
  }

  private win() {
    this.go('wake');
    if (document.pointerLockElement) document.exitPointerLock();
    this.sound.play('wake');
    this.paint(TREE.x, TREE.z, SPRING, 98, 5, true);
    this.fx.pillar(this.above.set(TREE.x, this.field.terrainAt(TREE.x, TREE.z), TREE.z), this.hot.copy(TINT[SPRING]).multiplyScalar(1.6), 7, 44, 3.4, SPRING);
    this.punch = 9;
  }

  private stormHint() {
    const g = this.giant, open = g.target, name = (s: Season) => YEAR.find((y) => y.id === s)!.en.toLowerCase();
    document.querySelectorAll<HTMLElement>('#lotus div').forEach((d) => d.classList.toggle('call', !!open && +d.dataset.s! === open.season));
    document.querySelectorAll<HTMLElement>('#seals i').forEach((d) => d.classList.toggle('on', g.freed.includes(+d.dataset.s! as Season)));
    if (this.state === 'rouse') { const t = this.stateTime - BREAK; return t < 0 ? 'The heart tree drank.' : t < 4 ? 'Something is coming over the mountains.' : 'The storm giant wears the stolen seasons.'; }
    if (this.nudge > 0) return 'Wrong season. Match the petal that shines.';
    if (g.turn < 5 && g.waves.some(({ at }) => { const gap = Math.hypot(this.spirit.pos.x - at.x, this.spirit.pos.z - at.y) - at.z; return at.w > 0 && gap > 0 && gap < 32; })) return 'Jump over the wave.';
    if (g.state === 'fall') return '';
    if (g.state === 'bare') return 'Its mask is cracking. Shoot the mask!';
    if (open) return `${name(open.season)[0].toUpperCase()}${name(open.season).slice(1)} opens on its ${open.part}. Shoot it with ${name(open.season)}.`;
    if (g.state === 'bolts' && g.turn < 4) return 'Lightning lands in the rings. Keep moving.';
    return '';
  }

  private finish(won: boolean, why = '') {
    this.go('end');
    this.won = won;
    if (this.act === 3) return this.finishSky(won, why);
    const again = !won && this.act === 2;
    this.retry = again ? () => this.faceGiant() : null;
    $('#again').textContent = won ? 'On to level 2: the sky' : again ? 'Face the giant again' : 'Play again';
    $('#over').textContent = won ? 'Play again' : 'Start over';
    $('#over').hidden = !again && !won;
    $('#end h2').textContent = won ? 'The valley wakes' : why;
    $('#end .line').textContent = won ? 'Four stolen seasons came home, and the storm let go of the sky.' : again ? `The storm still holds ${['four seasons', 'three seasons', 'two seasons', 'one season', 'its cracked mask'][this.giant.freed.length]}.` : 'The grey closes in. The spring still waits above the tree.';
    const mm = `${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, '0')}`;
    $('#end ul').innerHTML = [[Math.round(this.alive * 100) + '%', 'alive'], [mm, won ? 'to free the valley' : 'survived'], [this.broken, 'beasts broken'], [this.shots, 'arrows']].map(([b, t]) => `<li><b>${b}</b>${t}</li>`).join('');
  }

  private finishSky(won: boolean, why: string) {
    const n = this.dragon.freed.length;
    if (!won) this.arc = Math.atan2(this.steed.pos.x, this.steed.pos.z);
    this.retry = () => this.soar();
    $('#again').textContent = won ? 'Fly again' : 'Face the dragon again';
    $('#over').textContent = 'Back to the valley';
    $('#over').hidden = false;
    $('#end h2').textContent = won ? 'The sun is home' : why;
    $('#end .line').textContent = won ? 'The long shadow remembered that it was once made of light. Every season has its sky again.' : `Grahan still holds ${['four seasons and the sun', 'three seasons and the sun', 'two seasons and the sun', 'one season and the sun', 'the sun in its jaws'][n]}.`;
    const mm = `${Math.floor(this.time / 60)}:${String(Math.floor(this.time % 60)).padStart(2, '0')}`;
    $('#end ul').innerHTML = [[`${n} of 4`, 'seasons freed'], [mm, won ? 'to free the sun' : 'in the sky'], [this.hoops, 'rings flown'], [this.shots, 'arrows']].map(([b, t]) => `<li><b>${b}</b>${t}</li>`).join('');
  }

  private climb(up: boolean) {
    this.aloft = this.heights.group.visible = up;
    if (this.tuned && this.tier !== this.fit[+up]) this.setTier(this.fit[+up]);
    this.judge = new Pace();
    this.world.valley.visible = !up;
    this.goal = -1;
    this.spirit.ride = null;
    this.dragon.remove();
    this.steed.hide();
  }

  private soar() {
    this.reset();
    this.setAct(3);
    this.climb(true);
    this.beast.remove();
    this.heights.reset();
    this.steed.reset(0, SKY_Y, 40, Math.PI);
    this.steed.vel.set(0, 0, -16);
    this.dragon.rise(24, -58);
    this.season = SPRING;
    this.pitch = 0.1;
    this.spirit.safe = 2;
    this.camPos.set(0, SKY_Y + 5, 54);
    this.showSeason();
  }

  private ride(dt: number, wish: THREE.Vector3, face: number, dash: boolean) {
    const { steed, spirit, heights, fx } = this, p = steed.pos, v = steed.vel, playing = this.state === 'play';
    if (steed.fly(dt, wish, dash, this.aimDir, spirit.draw > 0.05)) {
      this.sound.play('dash');
      fx.burst(p, this.hot.copy(TINT[this.season]).multiplyScalar(1.5), 26, 9, 0.09, 0, 0.6, 0.3);
      spirit.safe = Math.max(spirit.safe, 0.45);
    }
    const far = Math.hypot(p.x, p.z), out = far - (EDGE - 14);
    if (out > 0) { v.x -= (p.x / far) * out * dt * 7; v.z -= (p.z / far) * out * dt * 7; }
    v.y += (clamp(SKY_Y - 24 - p.y, 0, 4) - clamp(p.y - SKY_Y - 80, 0, 4)) * dt * 7;
    if (steed.pose(dt, this.clock, face, this.season, spirit.draw > 0.05) && steed.group.visible) this.sound.play('wing');
    steed.saddle(spirit.pos);
    spirit.vel.copy(v);
    spirit.ride = steed;
    spirit.safe -= dt;
    const ring = playing ? heights.through(p) : -1;
    if (ring < 0) return;
    heights.spend(ring);
    this.hoops++;
    spirit.lamps = Math.min(5, spirit.lamps + 1);
    steed.dashLeft = 0.6;
    steed.dashWait = 0;
    v.setLength(Math.max(v.length(), 40));
    this.hot.setRGB(2.4, 1.7, 0.7);
    fx.burst(p, this.hot, 60, 15, 0.13, 0, 0.9, 0.2);
    fx.flare(p, this.hot, 16, 0.4);
    this.punch = 7;
    this.sound.play('chime');
    if (this.controls.touch) buzz(20);
  }

  private pierce(at: THREE.Vector3, season: Season, power: number, what: 'heart' | 'sun' | 'orb' | 'scale') {
    const { fx, sound, dragon } = this, hot = this.hot.copy(TINT[season]).multiplyScalar(2);
    if (what === 'orb') return this.mark();
    if (what === 'scale') { fx.burst(at, hot, 18, 9, 0.15, 6, 0.7, 0.04); fx.flare(at, hot, 5, 0.25); return sound.play('pop'); }
    if (what === 'sun') {
      const free = dragon.open(power);
      this.mark();
      hot.setRGB(3, 2.1, 0.9);
      fx.flare(at, hot, free ? 130 : 50, free ? 1.4 : 0.6);
      fx.burst(at, hot, free ? 160 : 70, free ? 34 : 20, 0.4, 0, free ? 2.4 : 1.3, 0.05);
      this.impact(SUMMER, free ? 0.16 : 0.07);
      this.shake(free ? 1 : 0.4);
      this.punch = free ? 10 : 6;
      sound.play('burn');
      if (free) { fx.ring(at, hot, 70, 1.6, SUMMER); sound.play('drake'); }
      return;
    }
    const did = dragon.answer(season, power);
    if (did === 'wrong') { this.nudge = 2.5; sound.play('wrong'); return fx.smoke(at, CLOUD, 6, 4, 6, 1); }
    this.mark();
    this.punch = 5;
    fx.burst(at, hot, 70, 16, 0.3, 2, 1.3, 0.05);
    fx.flare(at, hot, 28, 0.45);
    if (this.controls.touch) buzz(25);
    if (did === 'hit') { this.impact(season, 0.05); this.shake(0.25); return sound.play('burn'); }
    this.impact(season, 0.1);
    this.shake(0.6);
    this.punch = 8;
    fx.ring(at, hot, 34, 1.1, season);
    fx.flare(at, hot, 70, 0.8);
    fx.burst(at, hot, 120, 24, 0.45, 0, 2, 0.05);
    this.spirit.lamps = Math.min(5, this.spirit.lamps + 1);
    this.comets.push({ season, from: at.clone(), t: 0 });
    sound.play('burn');
    sound.play('home');
  }

  private sunrise() {
    this.go('wake');
    this.shotLook.set(0, 1.5, 0);
    const a = (this.arc = Math.atan2(U.uSunDir.value.x, U.uSunDir.value.z) + 0.45), x = Math.sin(a), z = Math.cos(a);
    this.steed.reset(x * 66, SKY_Y + 8, z * 66, Math.atan2(-z, x));
    this.steed.vel.set(-z * 9, 0, x * 9);
    this.camPos.set(x * 50, SKY_Y + 11, z * 50);
    if (document.pointerLockElement) document.exitPointerLock();
    this.sound.play('wake');
    this.punch = 9;
  }

  private airlife(dt: number, playing: boolean) {
    const { heights, dragon, fx } = this;
    for (const c of [...this.comets]) {
      const isle = ISLES.find((o) => o.season === c.season)!, k = Math.min(1, (c.t += dt / 1.9)), e = k * k * (3 - 2 * k), p = this.tmp.set(lerp(c.from.x, isle.x, e), lerp(c.from.y, isle.y + 4, e) + Math.sin(k * Math.PI) * 22, lerp(c.from.z, isle.z, e)), hot = this.hot.copy(TINT[c.season]).multiplyScalar(2);
      fx.burst(p, hot, 5, 4, 0.7, 1, 1.5);
      if (k < 1) continue;
      this.comets.splice(this.comets.indexOf(c), 1);
      fx.flare(p, hot, 60, 1);
      fx.burst(p, hot, 120, 20, 0.5, 6, 2, 0.05);
      this.sound.play('open');
      this.landed.push(c.season);
    }
    for (const s of this.landed) heights.free.setComponent(s, Math.min(1, heights.free.getComponent(s) + dt / 2.6));
    if (this.won || this.state === 'wake') {
      dragon.path ??= (back, out) => {
        const a = this.arc + (back - 19) / 87, r = 87 + 3 * Math.sin(a * 5);
        return out.set(Math.sin(a) * r, SKY_Y + 5 + 4 * Math.sin(a * 7), Math.cos(a) * r);
      };
    }
    dragon.update(dt, this.clock, playing ? this.prey : null);
    heights.update(dt, this.clock, this.steed.vel);
  }
  private landed: Season[] = [];
  private get prey() { return { pos: this.steed.pos, vel: this.steed.vel, safe: this.spirit.safe }; }

  private skyHint() {
    const { dragon: d, controls: { touch } } = this, n = d.freed.length, en = (s: Season) => YEAR.find((y) => y.id === s)!.en.toLowerCase();
    const at = this.goal >= 0 && this.goal < 4 ? d.season(this.goal) : -1;
    document.querySelectorAll<HTMLElement>('#lotus div').forEach((e) => e.classList.toggle('call', +e.dataset.s! === at));
    document.querySelectorAll<HTMLElement>('#seals i').forEach((e) => e.classList.toggle('on', d.freed.includes(+e.dataset.s! as Season)));
    if (this.state !== 'play') return '';
    if (this.nudge > 0) return 'Wrong season. Match the petal on that heart.';
    if (d.state === 'warn' || d.state === 'charge') return touch ? 'It charges! Dash aside with the double arrow.' : 'It charges! Press Shift to dash aside.';
    if (d.state === 'free') return 'The light is coming back.';
    if (d.state === 'bare') return 'The sun is in its mouth. Shoot it!';
    if (d.state === 'enter') return 'Grahan, the long shadow, has swallowed the sun.';
    if (this.spirit.lamps <= 2) return 'Fly through a golden ring to light a lamp.';
    if (d.state === 'spit' && n < 2) return 'Dark suns hunt you. Shoot them or outfly them.';
    if (at >= 0 && at !== this.season) return `That heart belongs to ${en(at as Season)}. Take the ${en(at as Season)} arrow.`;
    if (!n) return 'Shoot each shining heart with the arrow of its own season.';
    return n < 4 ? `${['', 'Three hearts', 'Two hearts', 'One heart'][n]} left.` : '';
  }

  private tell(then: () => void, story = this.tale) {
    this.telling = story;
    this.after = then;
    this.beat = -1;
    this.beatTime = 0;
    this.beast.remove();
    this.sky = 0.4;
    this.shotLook.copy(this.camera.position).add(this.camera.getWorldDirection(this.tmp).multiplyScalar(50));
    this.shotFov = 50;
    this.ui.shade.classList.add('dark');
    this.go('story');
  }

  private endStory() {
    if (this.state !== 'story') return;
    this.ui.say.classList.remove('on');
    this.ui.shade.classList.remove('dark');
    this.reset();
    this.go('title');
    this.after();
  }

  private story(dt: number) {
    let b = this.telling[this.beat];
    if (this.beat < 0 && (this.beatTime += dt) < 0.55) return;
    if (!b || (this.beatTime += dt) > b.for) {
      b = this.telling[++this.beat];
      if (!b) return this.endStory();
      this.beatTime = 0;
      this.ui.say.textContent = b.say;
      b.on?.();
    }
    const t = this.beatTime, next = this.telling[this.beat + 1];
    b.run(t / b.for, t, dt);
    this.ui.say.classList.toggle('on', t > 0.5 && t < b.for - 0.75);
    this.ui.shade.classList.toggle('dark', (!!b.cut && t < 0.15) || (t > b.for - 0.45 && (!next || !!next.cut)));
  }

  private shot(k: number, from: number[], to: number[], lookFrom: number[], lookTo: number[], fov: number) {
    if (!k) to = from, lookTo = lookFrom;
    const p = this.camPos.set(lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k));
    p.y = Math.max(p.y, this.field.groundAt(p.x, p.z) + 0.4);
    this.shotLook.set(lerp(lookFrom[0], lookTo[0], k), lerp(lookFrom[1], lookTo[1], k), lerp(lookFrom[2], lookTo[2], k));
    this.shotFov = fov;
  }

  private near(k: number, a: [number, number], far: [number, number], up: [number, number], fov: number, aside = 0) {
    aside *= Math.min(1, this.camera.aspect / 1.6);
    const s = this.spirit, turn = s.yaw + lerp(a[0], a[1], k), d = lerp(far[0], far[1], k), y = s.pos.y + lerp(0.93, 1.5, s.grown), x = Math.sin(turn), z = Math.cos(turn), look = [s.pos.x + z * aside, y - 0.07, s.pos.z - x * aside], from = [s.pos.x + x * d + z * aside, y + lerp(up[0], up[1], k), s.pos.z + z * d - x * aside];
    this.shot(0, from, from, look, look, fov);
  }

  private stand(x: number, z: number, grown: number, toX = TREE.x, toZ = TREE.z) {
    const s = this.spirit;
    s.reset(x, z);
    s.grown = grown;
    this.yaw = s.yaw = Math.atan2(toX - x, toZ - z);
    this.pitch = 0;
  }

  private past() {
    const f = this.field;
    f.reset();
    f.life.fill(1);
    this.river.length = 0;
    for (let k = 0; k < N * N; k++) {
      const x = f.cx(k % N), z = f.cx((k / N) | 0), ring = Math.hypot(x - TREE.x, z - TREE.z);
      let near = 1e9, s: Season = SPRING;
      for (const y of YEAR) {
        const d = Math.hypot(x - HOME[y.id][0], z - HOME[y.id][1]) + fbm(x * 0.05 + y.id * 17, z * 0.05) * 26;
        if (d < near) { near = d; s = y.id; }
      }
      f.season[k * 4 + s] = 1;
      if (bedDistance(x, z) < 1.5) { f.depth[k] = Math.max(f.depth[k], 0.6); this.river.push(k); }
      if (ring > 6 && ring < 9.5) f.depth[k] = 1;
    }
    f.painted = true;
    this.world.village.lit = 1;
    U.uWake.value = U.uFill.value = 1;
  }

  private river: number[] = [];
  private petals(dt: number) {
    const depth = this.field.depth;
    for (const k of this.river) if (depth[k] < 0.3) depth[k] += (0.3 - depth[k]) * Math.min(1, dt * 3);
    if (Math.random() > dt * 16) return;
    const a = Math.random() * 6.283, d = Math.random() * 10;
    this.fx.burst(this.tmp.set(TREE.x + Math.cos(a) * d, 8 + Math.random() * 7, TREE.z + Math.sin(a) * d), this.tmpC.setRGB(1.1, 0.66, 0.84), 1, 1.8, 0.2, 1.4, 4.5, 0, 1.4, FLOWER);
  }

  private tale: Beat[] = [
    {
      say: 'Long ago, this valley was the most beautiful place under the sky.', for: 7, cut: true,
      on: () => { this.past(); this.stand(START.x, START.z, 0); this.sky = 0.1; this.sound.play('wake'); },
      run: (k, _t, dt) => { this.petals(dt); this.cooking(dt); const e = k * k * (3 - 2 * k); this.shot(e, [-4, 21, 82], [-3, 18.5, 79.5], [4, 46, -60], [2, 5, 40], 50); },
    },
    {
      say: 'Rivers ran down from the ice mountains, and every spring sang.', for: 6, cut: true,
      run: (k, _t, dt) => { const y = (x: number, z: number) => this.field.terrainAt(x, z), e = k * (2 - k); this.petals(dt); this.shot(e, [38, y(38, -74) + 9, -74], [30.5, y(30.5, -49) + 3.2, -49], [5, 0, -14], [6, 3.4, -8], 54); },
    },
    {
      say: 'At its heart stood one great tree. It held all four seasons, and gave them to everyone.', for: 7.5, cut: true,
      run: (k, t, dt) => {
        this.petals(dt);
        if (k < 0.52) {
          const a = lerp(0.45, 1.1, k / 0.52), r = lerp(25, 21, k), p = [TREE.x + Math.sin(a) * r, lerp(4.5, 7, k), TREE.z + Math.cos(a) * r], tree = [TREE.x, 7.5, TREE.z];
          return this.shot(k, p, p, tree, tree, 48);
        }
        const s = this.spirit;
        s.mood = t > 5.9 ? GLAD : t > 4.9 && t < 5.02 ? SHUT : CALM;
        s.gaze.set(0.12, 0.16);
        this.cooking(dt);
        if (Math.random() < dt * 5) this.fx.burst(this.tmp.set(s.pos.x + Math.random() * 5 - 2.5, s.pos.y + 3, s.pos.z + Math.random() * 3 - 1.5), this.tmpC.setRGB(1.1, 0.66, 0.84), 1, 0.7, 0.09, 1.1, 4.5, 0, 1.4, FLOWER);
        this.near((k - 0.52) / 0.48, [-0.42, -0.24], [1.45, 1.15], [-0.1, -0.03], 38, 0.2);
      },
    },
    {
      say: 'Then one night a storm came down from the mountains, wearing a mask of bone.', for: 7, cut: true,
      on: () => { const g = this.giant.solid; this.stand(START.x, START.z, 0, g.x, g.z); this.sky = 0.84; this.giant.rise(); this.giant.wear(0); this.sound.play('roar'); this.shake(0.7); },
      run: (k, _t, dt) => {
        const g = this.giant.solid, s = this.spirit;
        if (Math.random() < dt * 0.9) { U.uFlash.value = calm ? 0.08 : 0.35; this.sound.play('thunder'); }
        if (k < 0.66) return this.shot(k / 0.66, [-3, 18.5, 79.5], [-3.4, 18.8, 80], [-6, 5, 20], [g.x + 14, 24, g.z], 54);
        s.mood = SAD;
        s.gaze.set(0.08, 0.17);
        this.near((k - 0.66) / 0.34, [-0.42, -0.3], [1.35, 1.12], [-0.1, -0.07], 38, 0.18);
      },
    },
    {
      say: 'It tore the seasons out of the heart tree and wore them. The rivers dried. The whole valley went grey.', for: 9,
      run: (k, t, dt) => {
        const f = this.field, g = this.giant.solid, dry = Math.exp(-dt * 0.9), home = this.world.village;
        U.uGale.value = t;
        f.drain(g.x, g.z, 20 + GALE * t, dt * 1.7);
        f.rains.length = 0;
        for (let i = 0; i < f.depth.length; i++) { f.depth[i] *= dry; f.ice[i] *= dry; }
        U.uWake.value = Math.max(0, 1 - k * 3);
        this.giant.wear(Math.floor((k - 0.3) / 0.06));
        YEAR.forEach((y, i) => {
          const q = (k - 0.04 - i * 0.06) / 0.32;
          if (q > 0 && q < 1) this.fx.burst(this.tmp.set(lerp(TREE.x, g.x + 8, q), lerp(11, 37, q) + Math.sin(q * Math.PI) * 14, lerp(TREE.z, g.z + 6, q)), this.tmpC.copy(TINT[y.id]).multiplyScalar(2.2), 3, 2.4, 0.5, 1, 1.2);
        });
        const bolt = (x: number, z: number) => this.bolt(this.want.set(x, f.groundAt(x, z), z));
        if (k < 0.62) {
          if (Math.random() < dt * 1.8) { const a = Math.random() * 6.283, d = 8 + Math.random() * 34; bolt(TREE.x + Math.cos(a) * d, TREE.z + Math.sin(a) * d); }
          return this.shot(k / 0.62, [12, 7, 34], [20, 17, 52], [-12, 18, -34], [-14, 22, -40], 57);
        }
        const n = Math.floor((k - 0.68) / 0.045);
        if (home.lit && n >= 0) { home.lit = 0; this.struck = -1; }
        if (n > this.struck && n < HUTS.length) { this.struck = n; const h = HUTS[(n * 3) % HUTS.length]; bolt(h.x, h.z); this.fx.smoke(this.above.set(h.x, f.groundAt(h.x, h.z) + 1.5, h.z), SOOT, 7, 3.4, 5.5, 3.2, 1.1, 6); this.fx.burst(this.above, this.tmpC.setRGB(2.4, 1, 0.2), 40, 9, 0.16, 4, 1.8, 0.05, 0, EMBER); }
        this.shot((k - 0.62) / 0.38, [-7, 4.8, 47], [-4, 4.2, 49], [1, 5.5, 68], [1, 6.5, 68], 58);
      },
    },
    {
      say: 'When the storm had passed, one child was left.', for: 7.5, cut: true,
      on: () => { this.giant.remove(); this.field.reset(); this.world.village.lit = 0; this.fx.clear(); this.arrows.clear(); U.uWake.value = U.uFlash.value = U.uGale.value = 0; this.stand(START.x, START.z, 0); this.sky = 0.52; },
      run: (k, t, dt) => {
        const s = this.spirit, y = s.pos.y;
        if (Math.random() < dt * 2.2) { const h = HUTS[(Math.random() * HUTS.length) | 0]; this.fx.smoke(this.above.set(h.x, this.field.groundAt(h.x, h.z) + 1, h.z), SOOT, 1, 0.8, 2.6, 4.5, 0, 6); }
        s.mood = t < 1.5 ? SHUT : t < 1.62 ? HALF : SAD;
        s.gaze.set(0, k < 0.5 ? -0.2 + Math.min(1, t / 2.4) * 0.2 : 0.05);
        if (k < 0.5) return this.near(k * 2, [0.34, 0.22], [1.1, 1.3], [-0.04, 0], 38, -0.2);
        const q = (k - 0.5) * 2;
        this.shot(q, [-2.6, y + 0.7, START.z - 5], [-4.6, y + 0.9, START.z - 11], [1.2, y + 2.4, START.z + 6], [1.6, y + 5.4, START.z + 6], 48);
      },
    },
    {
      say: 'The child kept one lamp burning, and found an old bow. Through rain, frost, flower and fire, year after year, the child learned.', for: 10.5,
      run: (k, t) => {
        const s = this.spirit, y = s.pos.y, had = s.grown > 0.4;
        s.grown = THREE.MathUtils.smoothstep(k, 0.16, 0.42);
        if (!had && s.grown > 0.4) { this.fx.flare(s.bowPoint(this.above), this.hot.setRGB(2.4, 1.7, 0.8), 2.6, 0.6); this.sound.play('pick'); }
        this.sky = along([0.8, 0.97, 0.06, 0.97, 0.06, 0.4], k);
        if (t < 1.9) {
          s.mood = t < 1 ? SAD : CALM;
          s.gaze.set(0.1, -0.3);
          return this.near(t / 1.9, [0.55, 0.4], [1.5, 1.35], [0.12, 0.04], 40, -0.2);
        }
        s.gaze.set(0, 0);
        const n = Math.floor((t - 2.9) / 1.45), p = (t - 2.9) / 1.45 - n;
        if (n >= 0 && n < 4) {
          const x = -9 + n * 6, z = START.z - 24 - n * 2;
          this.season = YEAR[(n + 2) % 4].id;
          this.aimAt.set(x, this.field.groundAt(x, z), z);
          this.yaw = Math.atan2(x - s.pos.x, z - s.pos.z);
          this.pitch = 0.12;
          if (p < 0.62) { this.drawing = true; s.draw = Math.min(1, p / 0.55); } else this.release();
        }
        s.mood = s.grown > 0.8 ? FIRM : CALM;
        if (t > 8.75) return this.near((t - 8.75) / 1.75, [0.5, 0.36], [1.75, 1.45], [-0.1, -0.02], 38, -0.25);
        this.shot((t - 1.9) / 6.85, [-2.4, y + 1.3, START.z + 3.4], [-3.2, y + 2.3, START.z + 7.4], [0, y + 1, START.z - 1], [2.5, y + 2, START.z - 16], 50);
      },
    },
    {
      say: 'Now the last meadow is fading, and night is coming. Take up the bow. Bring the seasons home.', for: 7, cut: true,
      on: () => { this.reset(); this.beast.remove(); this.sky = 0.03; },
      run: (k) => {
        const s = this.spirit, e = k * k * (3 - 2 * k), a = s.yaw + lerp(0.5, 2.98, e), d = lerp(2.1, 5.5, e), y = s.pos.y, q = THREE.MathUtils.smoothstep(e, 0.66, 1) * 0.5 * Math.min(1, this.camera.aspect / 1.6);
        s.mood = k < 0.5 ? FIRM : -1;
        this.shot(0, [s.pos.x + Math.sin(a) * d, y + lerp(1.45, 2.05, e), s.pos.z + Math.cos(a) * d], [], [lerp(s.pos.x, TREE.x, q), y + lerp(1.42, 5, q), lerp(s.pos.z, TREE.z, q)], [], lerp(42, 54, e));
      },
    },
  ];
  private ascent: Beat[] = [
    {
      say: 'The valley woke, and its light rose higher than the clouds.', for: 6, cut: true,
      on: () => { this.past(); this.stand(START.x, START.z, 1); this.sky = 0.12; this.sound.play('wake'); },
      run: (k, _t, dt) => { this.petals(dt); const e = k * k * (3 - 2 * k); this.shot(e, [TREE.x + 13, 5, TREE.z + 27], [TREE.x + 9, 10, TREE.z + 24], [TREE.x, 8, TREE.z], [TREE.x - 6, 44, TREE.z - 40], 54); },
    },
    {
      say: 'Up there a long shadow had slept for a thousand years. It smelled the light, and it swallowed the sun.', for: 10, cut: true,
      on: () => { this.climb(true); this.heights.free.set(1, 1, 1, 1); this.sky = 1; this.steed.reset(0, SKY_Y, 104, 0); this.dragon.rise(-52, -46); },
      run: (k, t) => {
        const eye = [0, SKY_Y + 5, 62], s = U.uSunDir.value, at = (far: number, x: number, y: number) => this.want.set(eye[0] + s.x * far + x, eye[1] + s.y * far + y, eye[2] + s.z * far), d = this.dragon;
        d.called ??= { to: new THREE.Vector3(), speed: 34, nimble: 1.1, jaw: 0 };
        d.called.to.copy(t < 1.6 ? at(104, -34, 2) : t < 4 ? at(98, 6, 1) : t < 6 ? at(96, 58, -8) : at(112, -20, -30));
        d.called.speed = t < 2 ? 38 : 27;
        d.called.jaw = t > 1.7 && t < 4.4 ? 1 : 0.1;
        if (t > 1.7 && this.sky === 1) { this.sky = 0.999; this.sound.play('drake'); this.shake(0.5); }
        if (t > 1.7) this.sky = Math.min(0.999, 1 - smoothstep(t, 3, 5.6));
        this.heading.set(0, 0, 0);
        this.shot(k, eye, [0, SKY_Y + 7, 58], [7, SKY_Y + 26, -20], [6, SKY_Y + 22, -20], 58);
      },
    },
    {
      say: 'Day turned to night. Then the wind itself came down to the archer, and it had wings.', for: 9, cut: true,
      on: () => { this.climb(false); this.past(); this.stand(START.x, START.z, 1, START.x - 6, START.z - 14); this.sky = 0.88; this.steed.reset(-15, this.spirit.pos.y + 15, START.z - 40, 0); },
      run: (k, t, dt) => {
        const s = this.spirit, h = this.steed, y = s.pos.y, e = 1 - (1 - Math.min(1, t / 4.2)) ** 2.2, x = lerp(-16, s.pos.x - 1.9, e), z = lerp(START.z - 42, START.z - 2.3, e), g = this.field.groundAt(x, z), land = smoothstep(t, 3.1, 4.2), was = this.tmp.copy(h.pos);
        h.pos.set(x, lerp(y + 15, g, smoothstep(t, 0, 4)), z);
        h.vel.subVectors(h.pos, was).divideScalar(Math.max(dt, 1e-3)).clampLength(0, 16);
        if (h.pose(dt, this.clock, t < 3.6 ? Math.atan2(h.vel.x, h.vel.z) : Math.atan2(s.pos.x + 2.4 - x, s.pos.z + 0.5 - z), this.season, false, land) && land < 0.5) this.sound.play('wing');
        if (t > 4.3 && this.struck !== 99) { this.struck = 99; this.sound.play('neigh'); this.fx.smoke(h.pos, POLLEN, 9, 2.4, 0.7, 0.9, -0.3); }
        this.yaw = Math.atan2(x - s.pos.x, z - s.pos.z);
        this.pitch = lerp(0.35, 0.04, e);
        s.mood = t > 5.2 ? GLAD : CALM;
        if (t < 3.7) return this.shot(t / 3.7, [s.pos.x + 0.9, y + 1.5, START.z + 3.6], [s.pos.x + 1.1, y + 1.5, START.z + 3.3], [s.pos.x - 4, y + 5.5, START.z - 14], [s.pos.x - 1.6, y + 2, START.z - 6], 52);
        const q = smoothstep(t, 3.7, 9);
        this.shot(q, [s.pos.x + 3.3, y + 1.15, START.z - 4.2], [s.pos.x + 2.5, y + 1.35, START.z - 3.6], [s.pos.x - 1, y + 1.55, START.z - 1], [s.pos.x - 0.75, y + 1.6, START.z - 1], 46);
      },
    },
    {
      say: 'His name is Pavan. Together they rose to bring the sun home.', for: 7, cut: true,
      on: () => { this.struck = -1; this.climb(true); this.heights.reset(); this.sky = 0; this.steed.reset(-6, SKY_Y - 34, 66, Math.PI); this.steed.vel.set(0, 20, -12); this.sound.play('chime'); },
      run: (k) => {
        const p = this.steed.pos, e = k * k * (3 - 2 * k), a = lerp(0.75, 2.95, e), d = lerp(7.5, 11, e);
        this.heading.set(0.04, lerp(0.95, 0.05, Math.min(1, k * 1.5)), -0.75).clampLength(0, 1);
        this.yaw = Math.PI;
        this.pitch = 0.08;
        this.spirit.mood = FIRM;
        this.shot(0, [p.x + Math.sin(this.steed.yaw + a) * d, p.y + lerp(1.4, 3.8, e), p.z + Math.cos(this.steed.yaw + a) * d], [], [p.x, p.y + lerp(1.3, 2.4, e), p.z - 6 * e], [], 56);
      },
    },
  ];
  private struck = -1;
  private telling = this.tale;

  private cooking(dt: number) {
    if (Math.random() < dt * 13) this.fx.smoke(this.world.village.chimneys[((Math.random() * 3) | 0) * 2], SNOW, 1, 0.25, 0.95, 3, 0, 4);
  }

  private frame(now: number) {
    const raw = (now - this.last) / 1000 || 0.016;
    this.last = now;
    this.adapt(raw);
    this.pace = lerp(this.pace, Math.min(raw, 0.05), 0.12);
    this.owed += Math.min(raw, 0.05) - this.pace;
    const real = this.pace + this.owed * 0.15;
    this.owed *= 0.85;
    this.clock += real;
    this.stateTime += real;
    if (this.state !== 'pause') this.update(real);
    this.shadowTurn = !this.shadowTurn;
    if (this.shadowTurn) this.renderer.shadowMap.needsUpdate = true;
    this.film.look.uInk.value = this.ink > 0.05 ? 2 : this.ink > 0 ? 1 : 0;
    this.ink -= real;
    this.film.render();
  }

  private adapt(dt: number) {
    if (document.hidden) return;
    const by = this.judge.step(dt, this.tier < TIERS.length - 1, this.tier > 0);
    if (by) this.setTier((this.fit[+this.aloft] = this.tier + by));
  }

  update(real: number) {
    this.freeze -= real;
    const dt = this.freeze > 0 ? real * 0.05 : real;
    const { spirit, field, beast } = this, playing = this.state === 'play';

    this.simDebt = this.aloft ? 0 : Math.min(this.simDebt + dt * 2, 0.1);
    while (this.simDebt >= TICK) { field.step(TICK); this.simDebt -= TICK; }

    const fwd = this.look.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const wish = this.wish.set(0, 0, 0), c = this.controls;
    c.step(real);
    if (this.state === 'story') this.story(real);
    const { aloft } = this, [side, ahead] = c.move;
    if (playing) {
      this.time += dt;
      const cp = aloft ? Math.cos(this.pitch) : 1, f = aloft ? (side || ahead ? Math.max(ahead, -0.45) : 0.3) : ahead;
      wish.set(fwd.x * cp * f - fwd.z * side, aloft ? Math.sin(this.pitch) * f + (c.held ? 0.9 : 0) : 0, fwd.z * cp * f + fwd.x * side).clampLength(0, 1);
      if (this.drawing) spirit.draw = Math.min(1, spirit.draw + dt / 0.7);
    } else if (this.state !== 'story') spirit.draw = 0;
    if (aloft) {
      const { heading: h, clock: t } = this;
      if (!playing && this.state !== 'story') {
        const won = this.won || this.state === 'wake', r = won ? 66 : 24, rate = won ? 0.136 : 0.22, x = Math.sin((this.arc -= dt * rate)), z = Math.cos(this.arc);
        h.set(-z, 0, x).multiplyScalar((r * rate) / 24).add(this.tmp.set(x * r, SKY_Y + 8 + 1.5 * Math.sin(t * 0.7), z * r).sub(this.steed.pos).divideScalar(30)).clampLength(0, 1);
      }
      this.ride(dt, playing ? wish : h, playing ? this.yaw - side * 0.55 : Math.atan2(h.x, h.z), playing && c.dash);
    }
    const did = aloft ? null : spirit.move(dt, wish, playing && c.jump, playing && c.held, playing && c.dash);
    if (did) {
      this.sound.play(did);
      if (did === 'dash') {
        this.fx.ring(spirit.pos, this.hot.copy(TINT[this.season]).multiplyScalar(1.3), 2.4, 0.4, this.season);
        this.fx.burst(this.above.copy(spirit.pos).setY(spirit.pos.y + 0.8), this.hot, 18, 4, 0.07, 0, 0.5, 0.25);
        this.fx.smoke(spirit.pos, this.tmpC.copy(TINT[this.season]).lerp(WHITE, 0.6), 6, 1.7, 0.75, 0.5, -0.4, 0.15);
      } else {
        if (did === 'land') this.fx.smoke(spirit.pos, this.tmpC.copy(U.uGround.value[4]).lerp(WHITE, 0.75), 6, 1.3, 0.5, 0.45, -0.4, 0.1);
        this.fx.ring(spirit.pos, this.hot.copy(U.uHorizon.value).multiplyScalar(0.45), did === 'land' ? 1.9 : 1.2, 0.4, MONSOON);
      }
    }
    c.jump = c.dash = false;
    const step = !aloft && this.fx.blossoms.find((b) => b.age > 0.12 && b.age < 24 && b.kick > 0.5 && spirit.vel.y < 1 && Math.hypot(b.p.x - spirit.pos.x, b.p.z - spirit.pos.z) < 1.5 && Math.abs(spirit.pos.y - b.p.y) < 1);
    if (step && playing) {
      step.kick = 0;
      spirit.bounce();
      this.fx.burst(step.p, new THREE.Color(1.05, 0.62, 0.8), 30, 9, 0.17, 5, 1.6, 0, 1, FLOWER);
      this.fx.ring(step.p, this.hot.copy(TINT[SPRING]).multiplyScalar(1.8), 3.4, 0.5, SPRING);
      this.sound.play('bounce');
    }
    const run = Math.hypot(spirit.vel.x, spirit.vel.z);
    spirit.pose(dt, this.clock, aloft ? (playing || this.drawing ? this.yaw : this.steed.yaw) : this.drawing || run < 0.5 ? (playing || this.state === 'story' ? this.yaw : spirit.yaw) : Math.atan2(spirit.vel.x, spirit.vel.z), this.season, this.pitch);

    if ((playing && this.act === 1) || this.state === 'title') {
      const e = playing ? beast.update(dt, this.clock, spirit.pos, this.lure) : null;
      if (e === 'aim') { this.sound.play('growl'); this.fx.flare(beast.eye(this.above), this.hot.setRGB(2.6, 0.35, 0.3), 3.6, 0.45); }
      if (e === 'leap') this.sound.play('leap');
      if (e === 'freeze') { this.sound.play('freeze'); this.fx.burst(beast.centre(this.tmp), new THREE.Color(0.8, 1, 1.25), 40, 6, 0.16, 6, 1, 0, 0, SHARD); this.fx.smoke(beast.pos, SNOW, 6, 3, 2.4, 0.9); }
      if (beast.alive && beast.state !== 'frozen' && Math.random() < dt * 9) this.fx.smoke(beast.centre(this.tmp), SHADOW, 1, 1.1, 0.9, 1, 0, 1.6);
      if (beast.state === 'leap' && spirit.safe <= 0 && beast.pos.distanceTo(spirit.pos) < 2) this.wound(beast.pos);
      if (beast.state === 'gone' && (this.respawn -= dt) < 0 && playing) {
        const a = Math.random() * 6.283;
        beast.spawn(clamp(spirit.pos.x + Math.cos(a) * 30, -60, 60), clamp(spirit.pos.z + Math.sin(a) * 30, -60, 60));
        this.sound.play('growl');
      }
    }
    this.giant.update(dt, this.clock, playing && this.act === 2 ? spirit : null);
    U.uFlash.value *= Math.exp(-real * 7);
    this.nudge -= real;
    if (aloft) {
      this.airlife(dt, playing);
      for (const a of this.arrows.live) {
        const to = a.goal < 0 ? null : this.dragon.live(a.goal, this.tmp), v = a.vel.length();
        if (to) a.vel.lerp(to.sub(a.mesh.position).setLength(v), 1 - Math.exp(-dt * 6)).setLength(v);
      }
    }
    this.arrows.update(dt, this.touch, (at, s, p, what) => this.hit(at, s, p, what));
    for (const a of this.arrows.live) this.fx.burst(a.mesh.position, this.tmpC.copy(TINT[a.season]).multiplyScalar(1.8), 1, 1.6, 0.05, 2, 0.5);
    for (const h of field.heats) if (Math.random() < real * 26) {
      const a = Math.random() * 6.283, d = Math.random() * h.r * 0.7, x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d;
      this.fx.burst(this.want.set(x, field.groundAt(x, z) + 0.2, z), this.tmpC.setRGB(2.4, 1.1, 0.25), 1, 1, 0.09, -6, 1.8, 0, 0, EMBER);
    }
    this.fx.update(dt);
    this.fronts.forEach((f, i) => {
      f.age += dt;
      const t = Math.min(1, f.age / f.time), v = U.uFronts.value[i];
      v.z = f.r * (1 - (1 - t) ** 3) * 0.9;
      v.w = Math.max(0, 1 - f.age / (f.time * 1.25)) ** 1.5;
    });

    U.uFill.value = damp(U.uFill.value, this.act === 2 ? 1 : field.basinFill(), 3, real);
    if (this.act === 2) {
      U.uGale.value += dt;
      U.uWake.value = damp(U.uWake.value, this.won || this.state === 'wake' || this.giant.state === 'fall' ? 1 : 0.1 + 0.2 * this.giant.freed.length, 1.1, real);
    }
    if (playing && this.act === 1 && field.basinFill() >= 1) {
      this.locked = !!document.pointerLockElement;
      this.go('rouse');
      this.sound.play('wake');
      this.paint(TREE.x, TREE.z, SPRING, 34, 3.5, true);
      this.punch = 9;
      if (beast.state !== 'gone') { this.fx.burst(beast.centre(this.tmp), new THREE.Color(1.1, 0.66, 0.84), 90, 10, 0.2, -1, 2.6, 0, 1, FLOWER); beast.remove(); }
    }
    if (this.state === 'wake') {
      if (this.stateTime > 8.5) { this.alive = field.alive(); this.finish(true); }
    }
    if (this.state === 'rouse') this.rouse(dt);
    if (playing && this.act === 1 && this.time >= DAY) { this.sound.play('lose'); this.finish(false, 'Night has fallen'); }

    const dusk = this.time / DAY;
    if (aloft) this.world.setDawn(this.state === 'story' ? this.sky : this.dragon.light);
    else this.world.setTime(this.state === 'title' ? 0.4 : this.state === 'story' ? this.sky : lerp(dusk, 0.3, this.gold), Math.max(this.giant.fury, this.gloom));
    this.placeCamera(real);
    const pull = spirit.draw;
    this.fx.aim(playing && !aloft && pull > 0.1 && this.snap < 2 ? this.aimAt : null, this.tmpC.copy(TINT[this.season]).multiplyScalar(0.5 + pull * 1.3), (5.5 + pull * 5) * 1.05);
    this.world.update(dt, spirit.pos, this.look, this.camera);
    this.hud(real);

    if (aloft) return this.sound.update(real, this.season, 0, 0, this.dragon.light > 0.8, playing && this.dragon.state !== 'free', Math.min(1, this.steed.vel.length() / 28));
    const g = spirit.pos, life = field.sample(field.life, g.x, g.z);
    let ground = life < 0.4 ? -1 : 4;
    for (let s = 0; s < 4 && ground >= 0; s++) if (field.sample(field.season, g.x, g.z, 4, s) > 0.5) ground = s;
    const near = Math.max(0, ...field.rains.map((c) => 1 - Math.hypot(c.x - g.x, c.z - g.z) / 55));
    this.sound.update(real, ground, near, clamp(field.sample(field.speed, g.x, g.z) * 0.5 + (field.sample(field.depth, g.x, g.z) > 0.1 ? 0.5 : 0) + U.uFill.value * 0.2, 0, 1), !beast.alive, (playing && this.act === 2) || (this.state === 'story' && this.giant.here));
  }

  private wound(from: THREE.Vector3) {
    const s = this.spirit;
    if (s.safe > 0 || this.state !== 'play') return;
    s.safe = this.aloft ? 2.2 : 1.3;
    s.lamps--;
    if (this.aloft) { this.steed.flinch(); this.steed.vel.addScaledVector(this.want.subVectors(s.pos, from).normalize(), 15); }
    else { s.vel.subVectors(s.pos, from).setY(0).add(this.want.set(0.01, 0, 0)).setLength(this.act === 2 ? 7 : 13).setY(5); s.grounded = false; }
    this.freeze = 0.07;
    this.hurt = 1;
    this.trauma = Math.min(1, this.trauma + 0.6);
    this.sound.play('hurt');
    if (this.controls.touch) buzz(45);
    if (s.lamps <= 0) { this.sound.play('lose'); this.finish(false, 'Your lamps went out'); }
  }

  private placeCamera(dt: number) {
    const c = this.camera, p = this.spirit.pos, d = this.spirit.draw;
    this.punch *= Math.exp(-dt / 0.18);
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    const playing = this.state === 'play', fast = Math.hypot(this.spirit.vel.x, this.spirit.vel.z), want = calm || !playing ? 0 : Math.max(this.aloft ? clamp((fast - 25) / 12, 0, 1) : clamp((fast - 9) / 7, 0, 1), d >= 1 ? 0.3 : 0, this.punch > 4 ? 0.7 : 0);
    this.rush = damp(this.rush, want, want > this.rush ? 26 : 7, dt);
    this.film.look.uRush.value = this.rush;
    let fov = 62 - d * 13 + this.punch;
    const feet = p.y + this.spirit.lift;
    let roll = 0;
    if (this.state === 'play' || this.state === 'pause') {
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), dir = this.aimDir.set(sy * cp, sp, cy * cp);
      if (this.aloft) {
        const v = this.steed.vel, back = lerp(10.4, 8, d), up = lerp(3.3, 3, d), side = lerp(0, 1.4, d), k = 1 - Math.exp(-dt * 15);
        this.camPos.lerp(this.want.copy(this.steed.pos).addScaledVector(dir, -back).add(this.tmp.set(-sy * sp * up - cy * side, cp * up + 0.8, -cy * sp * up + sy * side)), k);
        c.position.copy(this.camPos);
        c.lookAt(this.want.copy(c.position).add(dir));
        if (!calm) roll = clamp((v.x * cy - v.z * sy) / 23, -1.2, 1.2) * 0.055;
        fov = 66 - d * 14 + this.punch + this.rush * 7;
        this.findMark(dir);
      } else {
      const back = lerp(5.4, 3.5, d), side = lerp(0.75, 0.95, d);
      const want = this.want.set(p.x - Math.cos(this.yaw) * side, feet + 2.05, p.z + Math.sin(this.yaw) * side).addScaledVector(dir, -back);
      want.y = Math.max(want.y, this.field.groundAt(want.x, want.z) + 0.45);
      this.camPos.set(damp(this.camPos.x, want.x, 22, dt), damp(this.camPos.y, want.y, 15, dt), damp(this.camPos.z, want.z, 22, dt));
      c.position.copy(this.camPos);
      c.lookAt(this.want.copy(c.position).add(dir));
      this.findAim(dir);
      }
    } else if (this.state === 'story') {
      c.position.copy(this.camPos);
      c.lookAt(this.shotLook);
      fov = this.shotFov;
    } else if (this.state === 'rouse') {
      const t = this.stateTime - BREAK, k = smoothstep(t, -0.6, 1.6), q = smoothstep(t, 3.4, 5.6), g = this.giant.solid;
      this.want.set(lerp(lerp(8, 13, k), 4, q), lerp(lerp(9, 12, k), 5.4, q), lerp(lerp(26, 41, k), 22, q));
      this.camPos.lerp(this.want, 1 - Math.exp(-dt * 2.4));
      this.camPos.y = Math.max(this.camPos.y, this.field.groundAt(this.camPos.x, this.camPos.z) + 1.5);
      c.position.copy(this.camPos);
      this.want.set(lerp(lerp(TREE.x, -9, k), g.x + 12, q), lerp(lerp(8, 13, k), 34, q), lerp(lerp(TREE.z, -30, k), g.z, q));
      if (this.stateTime < 0.1) this.shotLook.copy(this.want); else this.shotLook.lerp(this.want, 1 - Math.exp(-dt * 4));
      c.lookAt(this.shotLook);
      fov = lerp(lerp(56, 64, k), 62, q);
    } else if (this.aloft) {
      const s = this.steed.pos, t = this.clock * 0.13, wide = 9 + Math.min(4, this.stateTime), x = Math.sin(this.arc), z = Math.cos(this.arc), beside = 1.5 + Math.sin(t) * 3;
      this.camPos.addScaledVector(this.steed.vel, dt);
      this.want.copy(s).add(this.tmp.set(-x * wide - z * beside, 2.6, -z * wide + x * beside));
      this.camPos.lerp(this.want, 1 - Math.exp(-dt * 1.7));
      c.position.copy(this.camPos);
      this.shotLook.set(0, damp(this.shotLook.y, this.state === 'end' ? -9 : 1.5, 1.6, dt), 0);
      c.lookAt(this.want.set(s.x + x * 14, s.y + this.shotLook.y, s.z + z * 14));
      fov = 60;
    } else {
      const t = this.clock * 0.05, lost = this.state === 'end' && !this.won;
      const out = this.state === 'title' ? 0 : lost ? 7 : 25 + Math.min(12, this.stateTime);
      const wide = clamp(c.aspect / 1.6, 0, 1);
      if (this.state === 'title') this.want.set(-1.75 * wide + Math.sin(t * 2) * 0.35, p.y + lerp(1.9, 0.95, wide), START.z + lerp(7.4, 4.9, wide));
      else this.want.set((lost ? p.x : TREE.x) + Math.sin(t + 0.4) * out, 0, (lost ? p.z : TREE.z) + Math.cos(t + 0.4) * out);
      if (this.state !== 'title') this.want.y = Math.max(this.field.groundAt(this.want.x, this.want.z) + 2.5, lost ? p.y + 3 : 9);
      const k = this.state === 'title' ? 60 : 1.6;
      this.camPos.set(damp(this.camPos.x, this.want.x, k, dt), damp(this.camPos.y, this.want.y, k, dt), damp(this.camPos.z, this.want.z, k, dt));
      c.position.copy(this.camPos);
      if (this.state === 'title') c.lookAt(lerp(0, -9, wide), lerp(-29, 13, wide), TREE.z); else c.lookAt(lost ? p.x : TREE.x, lost ? p.y + 1 : 7, lost ? p.z : TREE.z);
      fov = this.state === 'title' ? 50 : 58;
    }
    c.rotation.z += roll;
    if (!calm && this.trauma > 0) {
      const s = this.trauma ** 2, n = (k: number) => Math.sin(this.clock * (37 + k * 11) + k * 5) * s;
      c.position.x += n(1) * 0.28; c.position.y += n(2) * 0.28; c.rotation.z += n(3) * 0.05;
    }
    c.fov = c.aspect < 1 ? Math.min(88, 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1.7, 0.95 / c.aspect)) * (180 / Math.PI)) : fov;
    c.updateProjectionMatrix();
    this.film.look.uHurt.value = Math.max(this.hurt, this.spirit.lamps === 1 && this.state === 'play' ? 0.3 + 0.15 * Math.sin(this.clock * 4) : 0);
  }
  private wish = new THREE.Vector3();
  private aimDir = new THREE.Vector3();
  private want = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private tmpC = new THREE.Color();

  private findMark(dir: THREE.Vector3) {
    const o = this.camera.position, wide = this.controls.touch ? 1.5 : 1;
    let best = 1;
    this.goal = -1;
    this.snap = 0;
    this.aimAt.copy(o).addScaledVector(dir, 130);
    for (const m of this.dragon.marks(this.steed.pos, this.season)) {
      const to = this.tmp.subVectors(m.now, o), far = to.length(), off = to.angleTo(dir) / ((m.id < 5 ? 0.06 + 4.5 / far : 0.035 + 3 / far) * wide) + (m.own ? 0 : 0.2);
      if (off > best) continue;
      best = off;
      this.goal = m.id;
      this.snap = 2;
      this.aimAt.copy(m.at);
    }
    this.dragon.aimed = this.goal;
  }

  private findAim(dir: THREE.Vector3) {
    const a = this.aimAt, o = this.camera.position, b = this.beast.centre(this.want), at = (t: number) => a.copy(o).addScaledVector(dir, t);
    const ahead = (p: THREE.Vector3) => (p.x - o.x) * dir.x + (p.y - o.y) * dir.y + (p.z - o.z) * dir.z, along = ahead(b);
    this.snap = 0;
    if (this.beast.alive && along > 4 && b.distanceTo(at(along)) < (this.controls.touch ? 2.6 : 1.6)) { this.snap = 1; return void a.copy(b); }
    const petal = this.giant.weak(this.tmp);
    if (petal && petal.distanceTo(at(Math.max(4, ahead(petal)))) < (this.controls.touch ? 8 : 5)) { this.snap = 2; return void a.copy(petal); }
    for (let t = 5, step = 0.5; t < 190; t += step) {
      at(t);
      if (a.y >= this.field.groundAt(a.x, a.z)) { step = t < 60 ? 0.6 : 1.4; continue; }
      let lo = t - step, hi = t;
      for (let i = 0; i < 5; i++) { const m = (lo + hi) / 2; at(m); if (a.y < this.field.groundAt(a.x, a.z)) hi = m; else lo = m; }
      return;
    }
  }

  private shown = { sun: -1, lamps: -1, draw: -1, snap: 0, count: 0, where: 999 };
  private ui = { sun: $('#sun circle'), gone: $('#sun .gone'), alive: $('#alive b'), hint: $('#hint'), aim: $('#aim'), charge: $('#aim .charge'), fire: $('#fire'), where: $('#where'), say: $('#story .say'), shade: $('#story .shade'), arcs: [] as Element[], lamps: [] as Element[] };

  private hud(dt: number) {
    const { ui, shown } = this, t = clamp(Math.round((this.time / DAY) * 720) / 720, 0, 1);
    if (t !== shown.sun) {
      shown.sun = t;
      ui.sun.setAttribute('cx', String(10 + 300 * t));
      ui.sun.setAttribute('cy', String(66 * (1 - t) ** 2 - 68 * t * (1 - t) + 66 * t * t));
      ui.gone.setAttribute('style', `stroke-dasharray:${t * 345} 999`);
    }
    if (shown.count++ % 8 === 0 && !this.aloft) this.alive = damp(this.alive, this.field.alive(), 4, dt * 8);
    const pct = Math.round(this.alive * 100);
    if (pct !== this.aliveShown) { ui.alive.textContent = String(pct); this.aliveShown = pct; }
    if (this.spirit.lamps !== shown.lamps) { shown.lamps = this.spirit.lamps; ui.lamps.forEach((l, i) => l.classList.toggle('out', i >= shown.lamps)); }
    const d = this.spirit.draw;
    if (d !== shown.draw) {
      shown.draw = d;
      ui.aim.classList.toggle('full', d >= 1);
      ui.arcs.forEach((g, i) => g.setAttribute('transform', `rotate(${i * 90 + d * 45}) translate(0 ${-26 + d * 13})`));
      ui.charge.setAttribute('stroke-dasharray', `${(d * 188.5).toFixed(1)} 189`);
      ui.fire.style.setProperty('--draw', d.toFixed(3));
    }
    if (this.snap !== shown.snap) { shown.snap = this.snap; ui.aim.classList.toggle('lock', this.snap > 0); }

    if (this.aloft) {
      const p = this.dragon.eye(this.tmp).project(this.camera), behind = p.z > 1, x = p.x * this.camera.aspect * (behind ? -1 : 1), y = p.y * (behind ? -1 : 1);
      const lost = this.state === 'play' && (behind || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95), a = lost ? Math.round((Math.atan2(-y, x) * 180) / Math.PI) : 999;
      if (a !== shown.where) { shown.where = a; ui.where.style.opacity = lost ? '1' : '0'; if (lost) ui.where.style.rotate = `${a}deg`; }
      const hint = this.skyHint();
      if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
      this.marker.visible = false;
      return;
    }
    const f = this.field, fill = U.uFill.value, touch = this.controls.touch;
    const sealed = f.sample(f.ice, LEAK.x, LEAK.z) > 0.2 || f.sample(f.season, LEAK.x, LEAK.z, 4, WINTER) > 0.5;
    if (!sealed && f.sample(f.depth, LEAK.x, LEAK.z) > 0.05) this.leaked = true;
    const leaking = this.leaked && !sealed && fill < 0.6;
    const wetPool = f.sample(f.depth, POOL.x, POOL.z) > 0.15;
    const close = this.beast.alive && this.beast.pos.distanceTo(this.spirit.pos) < 22;
    let hint = '';
    if (this.act === 2 || this.state === 'rouse') hint = this.stormHint();
    else if (this.beast.state === 'frozen') hint = 'Frozen. Break it with any arrow.';
    else if (this.beast.state === 'bound') hint = 'Vines hold it. Burn it with summer.';
    else if (close && this.broken === 0) hint = this.beast.wet > 0 ? 'It is soaked. Freeze it with winter.' : 'Hold it with spring, then burn it with summer. Or soak it, then freeze it.';
    else if (leaking) hint = `The stream escapes through the gap. Seal it with winter${this.swaps ? '' : touch ? ': tap its petal' : ': press 4'}.`;
    else if (!wetPool && fill < 0.05) hint = this.leaked ? 'The gap is sealed. Rain on the high pool again.' : this.shots ? 'The heart tree is dry. Rain on the high pool will find its way down.' : `${touch ? 'Hold the bow button, drag to aim, then let go' : 'Hold the left mouse button, then let go'} to shoot. Send rain to the high pool, under the pillar of light.`;
    else if (fill > 0.05) hint = `The heart tree is drinking: ${Math.round(fill * 100)}%.${wetPool ? '' : ' It needs more rain.'}`;
    if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
    const goal = leaking ? LEAK : POOL, on = this.state === 'play' && this.act === 1 && (leaking || !wetPool) ? 1 : 0, m = this.marker;
    m.material.uniforms.uA.value = damp(m.material.uniforms.uA.value, on, 3, dt);
    m.visible = m.material.uniforms.uA.value > 0.004;
    if (on) { m.position.set(goal.x, f.terrainAt(goal.x, goal.z) - 0.5, goal.z); m.material.uniforms.uC.value.copy(TINT[leaking ? WINTER : MONSOON]).multiplyScalar(1.1); }
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.camera.aspect = w / h;
    const { mp, out, msaa } = TIERS[this.tier], fit = (m: number) => Math.min(devicePixelRatio, 2.5, Math.sqrt((m * 1e6) / (w * h))), k = fit(mp);
    this.renderer.setPixelRatio(fit(out));
    this.renderer.setSize(w, h, false);
    this.world.rows = Math.floor(h * k);
    this.film.setSize(Math.floor(w * k), this.world.rows, msaa, fit(out) / k);
  }
}

if (!document.createElement('canvas').getContext('webgl2')) { document.body.dataset.state = 'none'; document.body.classList.add('ready'); throw new Error('WebGL 2 is not available'); }
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('#view'), powerPreference: 'high-performance', depth: false });
const gl = renderer.getContext(), write = gl.bufferSubData.bind(gl) as (...a: unknown[]) => void;
gl.bufferSubData = ((at: number, from: number, data: BufferSource, ...part: number[]) => (from || part.length ? write(at, from, data, ...part) : gl.bufferData(at, data, gl.DYNAMIC_DRAW))) as typeof gl.bufferSubData;
const bar = $('#load .bar i'), stage = $('#load .stage');
const step = (label: string, part: number) => {
  stage.textContent = label;
  bar.style.scale = `${part} 1`;
  return new Promise<void>((done) => { requestAnimationFrame(() => setTimeout(done, 0)); setTimeout(done, 150); });
};
await step('Painting earth, rock and water', 0.1);
const maps = await bake(renderer);
await step('Growing the valley', 0.26);
const game = new Game(renderer, maps);
await game.start(step);
$('#view').addEventListener('webglcontextrestored', () => location.reload());
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { ritu: game, THREE });
