import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './glsl';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const LEVELS = 6;

export class Film {
  shot: THREE.WebGLRenderTarget;
  private down: THREE.WebGLRenderTarget[];
  private up: THREE.WebGLRenderTarget[];
  private rays: THREE.WebGLRenderTarget[];
  private sketch = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  private quad = new FullScreenQuad();
  private first = true;
  private at = new THREE.Vector3();
  private from = { value: null as THREE.Texture | null };
  private over = { value: null as THREE.Texture | null };
  private px = { value: new THREE.Vector2() };
  private sunAt = { value: new THREE.Vector2() };
  look = {
    uShot: { value: null as THREE.Texture | null }, uBlur: { value: null as THREE.Texture | null }, uSky: { value: null as THREE.Texture | null }, uRays: { value: null as THREE.Texture | null },
    uTime: U.uTime,
    uGlare: { value: 0 },
    uAspect: { value: 1 },
    uHurt: { value: 0 },
    uRush: { value: 0 },
    uInk: { value: 0 },
    uInkCol: { value: new THREE.Color() },
  };

  private halve = this.stage(`uniform sampler2D from; uniform vec2 px; varying vec2 vUv;
    void main() {
      vec4 c = min(texture2D(from, vUv), 14.) * 4.;
      c += min(texture2D(from, vUv + px), 14.) + min(texture2D(from, vUv - px), 14.) + min(texture2D(from, vUv + vec2(px.x, -px.y)), 14.) + min(texture2D(from, vUv - vec2(px.x, -px.y)), 14.);
      gl_FragColor = c / 8.;
    }`, { from: this.from, px: this.px });
  private widen = this.stage(`uniform sampler2D from, over; uniform vec2 px; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(from, vUv + vec2(-px.x * 2., 0.)) + texture2D(from, vUv + vec2(px.x * 2., 0.)) + texture2D(from, vUv + vec2(0., px.y * 2.)) + texture2D(from, vUv - vec2(0., px.y * 2.));
      c += 2. * (texture2D(from, vUv + px) + texture2D(from, vUv - px) + texture2D(from, vUv + vec2(px.x, -px.y)) + texture2D(from, vUv - vec2(px.x, -px.y)));
      gl_FragColor = mix(texture2D(over, vUv), c / 12., .62);
    }`, { from: this.from, over: this.over, px: this.px });
  private stream = this.stage(`uniform sampler2D from; uniform vec2 uSunAt; varying vec2 vUv;
    void main() {
      vec2 d = (uSunAt - vUv) * .82 / 64., p = vUv; vec3 s = vec3(0.);
      for (int i = 0; i < 8; i++) { vec4 t = texture2D(from, p); p += d; s += min(t.rgb, 3.) * smoothstep(.35, .0, t.a) * smoothstep(.45, 1.3, dot(t.rgb, vec3(.3, .59, .11))); }
      gl_FragColor = vec4(s / 8., 1.);
    }`, { from: this.from, uSunAt: this.sunAt });
  private grade = this.stage(`
    uniform sampler2D uShot, uBlur, uRays; uniform float uHurt, uAspect, uRush, uInk, uTime, uGlare; uniform vec3 uInkCol; varying vec2 vUv;
    float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
    void main() {
      vec3 c = clamp(texture2D(uShot, vUv).rgb, 0., 60.), b = texture2D(uBlur, vUv).rgb;
      c = mix(c, max(c, b), .2) + max(b - .72, 0.) * .42;
      vec2 p = (vUv - .5) * vec2(uAspect, 1.);
      if (uGlare > .001) c += texture2D(uRays, vUv).rgb;
      c = min(c, .62) + .38 * (1. - exp(-max(c - .62, 0.) / .38));
      c = mix(c * 12.92, 1.055 * pow(max(c, .0031), vec3(1. / 2.4)) - .055, step(.0031308, c));
      float l = lum(c), d = length((vUv - .5) * vec2(1.05, 1.));
      c = mix(vec3(l), c, 1.1);
      c *= mix(vec3(.975, .985, 1.05), vec3(1.025, 1.005, .975), smoothstep(.25, .85, l));
      c += pow(max(1. - l, 0.), 3.) * vec3(.022, .016, .055);
      c *= mix(vec3(1.), vec3(.8, .8, .9), smoothstep(.42, .95, d) * .8);
      if (uRush > .01) {
        float a = atan(p.y, p.x) * 30., id = floor(a), h = fract(sin(id * 91.7 + floor(uTime * 13.) * 47.3) * 43758.5), start = .5 + .32 * fract(h * 17.3);
        c = mix(c, vec3(1.), step(.55, h) * smoothstep(start, start + .5, length(p)) * smoothstep(.5, .1, abs(fract(a) - .5) + .25 * smoothstep(1., .5, length(p))) * uRush * .6);
      }
      c = mix(c, vec3(.85, .1, .2) * (l + .2), smoothstep(.25, .75, d) * uHurt);
      if (uInk > .5) { float k = smoothstep(.4, .47, l); c = uInk > 1.5 ? mix(vec3(1.), uInkCol * .16, k) : mix(uInkCol * .16, mix(uInkCol, vec3(1.), .45), k); }
      c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
      gl_FragColor = vec4(c, 1.);
    }`, this.look);
  private ink = this.stage(`
    uniform sampler2D from; uniform vec2 px; uniform float uCrisp; varying vec2 vUv;
    vec3 T(vec2 o) { return texture2D(from, vUv + o * px).rgb; }
    float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
    void main() {
      vec3 c = T(vec2(0.)), A = T(vec2(-1, -1)), B = T(vec2(1, -1)), D = T(vec2(-1, 1)), E = T(vec2(1, 1));
      vec4 q = vec4(lum(A), lum(B), lum(D), lum(E)); float m = lum(c), lo = min(m, min(min(q.x, q.y), min(q.z, q.w))), hi = max(m, max(max(q.x, q.y), max(q.z, q.w)));
      if (hi - lo < max(.03, hi * .08)) { gl_FragColor = vec4(c + (c - (A + B + D + E) * .25) * .4, 1.); return; }
      vec2 g = vec2(-((q.x + q.y) - (q.z + q.w)), (q.x + q.z) - (q.y + q.w));
      g = clamp(g / (min(abs(g.x), abs(g.y)) + max((q.x + q.y + q.z + q.w) * .03, .008)), -6., 6.);
      vec3 n = .5 * (T(g * -.1667) + T(g * .1667)), w = n * .5 + .25 * (T(g * -.5) + T(g * .5));
      float k = lum(w); if (k >= lo && k <= hi) n = w;
      g = vec2(-g.y, g.x) / max(length(g), .001);
      vec3 P = T(g), Q = T(-g);
      gl_FragColor = vec4(clamp(n + (n - (P + Q) * .5) * uCrisp, min(min(P, Q), n) * .9, max(max(P, Q), n)), 1.);
    }`, { from: this.from, px: this.px, uCrisp: { value: 0 } });
  private flare = this.stage(`
    uniform sampler2D from; uniform vec2 uSunAt; uniform float uAspect, uGlare, uNight; uniform vec3 uSunCol; varying vec2 vUv; varying float vSun;
    vec3 ghost(vec2 p, vec2 s, float along, float size, vec3 tint) {
      vec2 q = p - s * along; float a = atan(q.y, q.x), d = length(q) / size * (1. + .035 * cos(a * 7.));
      return tint * smoothstep(1., .93, d) * (.35 + .65 * pow(d, 5.));
    }
    void main() {
      vec2 d = (uSunAt - vUv) * .82 / 8., q = vUv; vec3 c = vec3(0.);
      for (int i = 0; i < 8; i++) { c += texture2D(from, q).rgb; q += d; }
      vec2 p = (vUv - .5) * vec2(uAspect, 1.), s = (uSunAt - .5) * vec2(uAspect, 1.); float sd = length(p - s);
      c *= .0625 * uGlare * smoothstep(1.7, .1, sd);
      c += vSun * (exp(-sd * 2.6) * .17 + exp(-sd * 9.) * .3);
      vec3 g = ghost(p, s, .42, .05, vec3(1., .72, .35)) + ghost(p, s, .18, .1, vec3(.5, .9, .6) * .6) + ghost(p, s, -.24, .035, vec3(.5, .7, 1.)) + ghost(p, s, -.5, .16, vec3(1., .5, .65) * .5) + ghost(p, s, -.78, .075, vec3(.45, .75, 1.) * .8) + ghost(p, s, -1.12, .24, vec3(.7, .6, 1.) * .4);
      float bow = length(p + s * .35) - .78; g += vec3(smoothstep(.05, .0, abs(bow - .03)), smoothstep(.05, .0, abs(bow)), smoothstep(.05, .0, abs(bow + .03))) * .22 * smoothstep(.0, .5, dot(normalize(p + s * .35), normalize(-s + 1e-4)));
      gl_FragColor = vec4((c + g * vSun * .1 * (1. - .5 * uNight)) * uSunCol, 1.);
    }`, { from: this.from, uSunAt: this.sunAt, uSky: this.look.uSky, uAspect: this.look.uAspect, uGlare: this.look.uGlare, uNight: U.uNight, uSunCol: U.uSunCol }, `
    uniform sampler2D uSky; uniform vec2 uSunAt; uniform float uGlare; varying vec2 vUv; varying float vSun;
    void main() {
      vUv = uv; gl_Position = vec4(position.xy, 0., 1.); vSun = 0.;
      if (uGlare > .001) for (int i = 0; i < 9; i++) { float f = float(i); vSun += 1. - clamp(textureLod(uSky, uSunAt + vec2(cos(f * 2.4), sin(f * 2.4)) * sqrt(f / 9.) * .022, 0.).a, 0., 1.); }
      vSun *= uGlare / 9.;
    }`);

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    const hdr = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'), type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    const plate = () => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.shot = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4 });
    this.down = Array.from({ length: LEVELS }, plate);
    this.up = Array.from({ length: LEVELS - 1 }, plate);
    this.rays = [plate(), plate()];
    this.look.uShot.value = this.shot.texture;
    this.look.uBlur.value = this.up[1].texture;
    this.look.uSky.value = this.down[2].texture;
    this.look.uRays.value = this.rays[1].texture;
  }

  private stage(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, vertexShader = VERT) {
    return new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms, vertexShader, fragmentShader });
  }

  setSize(w: number, h: number, samples: number, enlarge: number) {
    if (this.shot.samples !== samples) { this.shot.samples = samples; this.shot.dispose(); }
    this.shot.setSize(w, h);
    this.down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    for (const t of this.rays) t.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    this.sketch.setSize(w, h);
    this.look.uAspect.value = w / h;
    this.ink.uniforms.uCrisp.value = samples && enlarge < 1.05 ? 0 : Math.min(1.8, 0.5 + (enlarge - 1) * 1.3);
  }

  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.quad.render(this.renderer);
  }

  render() {
    const { renderer: r, camera, at, down, up, rays, from, over, px } = this;
    r.setRenderTarget(this.shot);
    r.render(this.scene, camera);

    down.forEach((to, i) => {
      from.value = i ? down[i - 1].texture : this.shot.texture;
      px.value.set(0.5 / to.width, 0.5 / to.height);
      this.draw(this.halve, to);
    });
    for (let i = LEVELS - 2; i >= 1; i--) {
      from.value = i === LEVELS - 2 ? down[LEVELS - 1].texture : up[i + 1].texture;
      over.value = down[i].texture;
      px.value.set(0.5 / up[i].width, 0.5 / up[i].height);
      this.draw(this.widen, up[i]);
    }

    at.copy(U.uSun.value).transformDirection(camera.matrixWorldInverse);
    const ahead = -at.z;
    at.applyMatrix4(camera.projectionMatrix);
    const out = Math.max(Math.abs(at.x), Math.abs(at.y));
    this.look.uGlare.value = ahead < 0.05 ? 0 : THREE.MathUtils.smoothstep(1.7 - out, 0, 0.8) * (1 - U.uStorm.value * 0.8) * (1 - U.uNight.value * 0.55);
    this.sunAt.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
    if (this.look.uGlare.value > 0.001) {
      from.value = down[1].texture;
      this.draw(this.stream, rays[0]);
      from.value = rays[0].texture;
      this.draw(this.flare, rays[1]);
    }
    if (!this.ink.uniforms.uCrisp.value && !this.first) return this.draw(this.grade, null);
    this.first = false;
    this.draw(this.grade, this.sketch);
    from.value = this.sketch.texture;
    px.value.set(1 / this.sketch.width, 1 / this.sketch.height);
    this.draw(this.ink, null);
  }
}
