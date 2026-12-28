export interface Actions {
  playing(): boolean;
  look(yaw: number, pitch: number): void;
  draw(on: boolean): void;
  swap(slot?: number, dir?: number): void;
  pause(): void;
  restart(): void;
  mute(): void;
  gyro(state: string): void;
}

const REACH = 54;

export function stick(dx: number, dy: number): [number, number] {
  const d = Math.hypot(dx, dy), m = Math.min(1, Math.max(0, (d / REACH - 0.14) / 0.76));
  return d ? [(dx / d) * m, (-dy / d) * m] : [0, 0];
}

const RAD = Math.PI / 180;

export function tilt(x: number, y: number, z: number, beta: number, gamma: number, turned: number): [number, number] {
  const { sin, cos, abs } = Math, s = sin(turned * RAD), c = cos(turned * RAD), b = beta * RAD, g = gamma * RAD;
  const nod = x * c - y * s, swing = x * s + y * c;
  const level = swing * (sin(b) * c - cos(b) * sin(g) * s) + z * cos(b) * cos(g);
  const yaw = abs(swing) > abs(level) ? swing : level, calm = Math.min(1, Math.hypot(nod, yaw) / 1.5) * RAD;
  return [-yaw * calm, -nod * calm];
}

const motion = globalThis.DeviceMotionEvent as (typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> }) | undefined;

const el = (id: string) => document.getElementById(id)!;

export const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch {} };

export class Controls {
  touch = matchMedia('(pointer: coarse)').matches;
  jump = false;
  dash = false;
  speed = 1;
  gyro = false;
  mustAsk = false;
  private keys = new Set<string>();
  private glide = false;
  private thumb = { id: -1, x: 0, y: 0, to: [0, 0] as [number, number] };
  private eye = { id: -1, x: 0, y: 0 };
  private owed = [0, 0];
  private lean: [number, number] = [90, 0];
  private felt = 0;
  private rest = () => {};

  private canvas: HTMLElement;
  private act: Actions;

  constructor(canvas: HTMLElement, act: Actions) {
    this.canvas = canvas;
    this.act = act;
    this.setTouch(this.touch);
    addEventListener('pointerdown', (e) => this.setTouch(e.pointerType !== 'mouse'), true);
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('gesturestart', (e) => e.preventDefault());
    this.bindDesk();
    this.bindThumbs();
  }

  get held() { return this.glide || this.keys.has('Space'); }

  get move(): [number, number] {
    if (this.thumb.id >= 0) return this.thumb.to;
    const k = (a: string, b: string) => +(this.keys.has(a) || this.keys.has(b));
    return [k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')];
  }

  step(dt: number) {
    const k = 1 - Math.exp(-dt * 26), x = this.owed[0] * k, y = this.owed[1] * k;
    if (Math.abs(x) + Math.abs(y) < 1e-6) return;
    this.owed[0] -= x;
    this.owed[1] -= y;
    this.act.look(x, y);
  }

  clear() {
    this.keys.clear();
    this.glide = this.jump = this.dash = false;
    this.thumb.id = this.eye.id = -1;
    this.owed = [0, 0];
    el('stick').className = '';
    this.rest();
    document.querySelectorAll('.pad.on').forEach((b) => b.classList.remove('on'));
  }

  lock() {
    if (this.touch) return;
    const ask = (o?: object) => Promise.resolve((this.canvas.requestPointerLock as (o?: object) => unknown).call(this.canvas, o));
    ask({ unadjustedMovement: true }).catch(() => ask()).catch(() => {});
  }

  findGyro(found: () => void) {
    if (!motion || !this.touch) return;
    let heard = 0;
    const feel = (e: DeviceMotionEvent) => {
      heard++;
      const real = e.rotationRate?.alpha != null;
      if (real) found();
      if (real || heard > 30) removeEventListener('devicemotion', feel);
    };
    addEventListener('devicemotion', feel);
    setTimeout(() => {
      if (heard || !motion.requestPermission) return;
      this.mustAsk = true;
      found();
    }, 1500);
  }

  async setGyro(on: boolean) {
    const may = !on || !this.mustAsk || (await motion!.requestPermission!().catch(() => '')) === 'granted';
    this.gyro = on && may;
    this.felt = 0;
    const hear = this.gyro ? addEventListener : removeEventListener;
    hear('devicemotion', this.onMotion);
    hear('deviceorientation', this.onLean);
    this.act.gyro(may ? (on ? 'on' : 'off') : 'not allowed');
    if (!this.gyro || !this.mustAsk) return;
    setTimeout(async () => {
      if (!this.gyro || this.felt) return;
      await this.setGyro(false);
      this.act.gyro('not found');
    }, 3000);
  }

  private onLean = (e: DeviceOrientationEvent) => {
    if (e.beta !== null && e.gamma !== null) this.lean = [e.beta, e.gamma];
  };

  private onMotion = (e: DeviceMotionEvent) => {
    const r = e.rotationRate, dt = Math.min(0.1, (e.timeStamp - this.felt) / 1000);
    if (r?.alpha == null || r.beta == null || r.gamma == null) return;
    this.felt = e.timeStamp;
    if (!this.act.playing()) return;
    const [right, down] = tilt(r.alpha, r.beta, r.gamma, ...this.lean, window.orientation ?? screen.orientation?.angle ?? 0), k = dt * 2 * this.speed;
    this.owed[0] += right * k;
    this.owed[1] += down * k;
  };

  private setTouch(on: boolean) {
    this.touch = on;
    document.body.classList.toggle('touch', on);
  }

  private bindDesk() {
    const { act, canvas } = this;
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (act.playing() && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Space') this.jump = true;
      if (e.code.startsWith('Shift')) this.dash = true;
      if (/^Digit[1-4]$/.test(e.code)) act.swap(+e.code[5] - 1);
      if (e.code === 'KeyQ' || e.code === 'KeyE') act.swap(undefined, e.code === 'KeyQ' ? -1 : 1);
      if (e.code === 'KeyF') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
      if (e.code === 'KeyM') act.mute();
      if (e.code === 'KeyR') act.restart();
      if (e.code === 'Escape') act.pause();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('mousemove', (e) => {
      if (this.touch || Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      act.look(e.movementX * 0.0022 * this.speed, e.movementY * 0.0022 * this.speed);
    });
    canvas.addEventListener('mousedown', (e) => {
      if (this.touch || !act.playing()) return;
      if (!document.pointerLockElement) this.lock();
      if (e.button === 2) act.swap();
      if (e.button === 0) act.draw(true);
    });
    addEventListener('mouseup', (e) => { if (e.button === 0 && !this.touch) act.draw(false); });
    let turned = 0;
    addEventListener('wheel', (e) => { if (performance.now() - turned > 120) { turned = performance.now(); act.swap(undefined, e.deltaY < 0 ? -1 : 1); } }, { passive: true });
  }

  private bindThumbs() {
    const { act, canvas, thumb, eye } = this, ring = el('stick'), knob = ring.firstElementChild as HTMLElement;
    const place = () => {
      ring.style.translate = `${thumb.x}px ${thumb.y}px`;
      knob.style.translate = `${thumb.to[0] * 34}px ${-thumb.to[1] * 34}px`;
    };
    const down = (e: PointerEvent, on: HTMLElement) => { e.preventDefault(); on.setPointerCapture(e.pointerId); };
    const seize = (e: PointerEvent) => { eye.id = e.pointerId; eye.x = e.clientX; eye.y = e.clientY; };
    const drag = (e: PointerEvent) => {
      if (e.pointerId === thumb.id) {
        let dx = e.clientX - thumb.x, dy = e.clientY - thumb.y;
        const over = Math.hypot(dx, dy) - REACH;
        if (over > 0) { const k = over / (over + REACH); thumb.x += dx * k; thumb.y += dy * k; dx *= 1 - k; dy *= 1 - k; }
        thumb.to = stick(dx, dy);
        place();
      } else if (e.pointerId === eye.id) {
        const dx = e.clientX - eye.x, dy = e.clientY - eye.y, gain = 0.0048 * this.speed * (1 + Math.min(0.7, Math.hypot(dx, dy) / 40));
        eye.x = e.clientX;
        eye.y = e.clientY;
        this.owed[0] += dx * gain;
        this.owed[1] += dy * gain;
      }
    };
    this.rest = () => { if (thumb.id >= 0) return; thumb.x = 96; thumb.y = innerHeight - 104; thumb.to = [0, 0]; place(); };
    this.rest();
    addEventListener('resize', this.rest);
    const up = (e: PointerEvent) => {
      if (e.pointerId === thumb.id) { thumb.id = -1; ring.className = ''; this.rest(); }
      if (e.pointerId === eye.id) eye.id = -1;
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !act.playing()) return;
      down(e, canvas);
      if (e.clientX < innerWidth * 0.45 && thumb.id < 0) {
        thumb.id = e.pointerId;
        thumb.x = e.clientX;
        thumb.y = e.clientY;
        thumb.to = [0, 0];
        ring.className = 'on';
        place();
      } else if (eye.id < 0) seize(e);
    });
    canvas.addEventListener('pointermove', drag);
    for (const t of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(t, up);

    const pad = (id: string, press: (e: PointerEvent) => void, lift: (e: PointerEvent) => void = () => {}) => {
      const b = el(id);
      b.addEventListener('pointerdown', (e) => { if (!act.playing()) return; down(e, b); b.classList.add('on'); buzz(8); press(e); });
      b.addEventListener('pointermove', drag);
      for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, (e) => { if (b.classList.contains('on')) { b.classList.remove('on'); lift(e); } up(e); });
    };
    pad('fire', (e) => { seize(e); act.draw(true); }, () => act.draw(false));
    pad('jump', () => { this.jump = this.glide = true; }, () => { this.glide = false; });
    pad('dash', () => { this.dash = true; });
    el('rest').onclick = () => act.pause();
    el('lotus').addEventListener('pointerdown', (e) => {
      const slot = (e.target as Element).closest<HTMLElement>('[data-slot]');
      if (slot) act.swap(+slot.dataset.slot!);
    });
  }
}
