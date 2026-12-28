import assert from 'node:assert/strict';
import { stick, tilt } from '../src/input.ts';

assert.deepEqual(stick(0, 0), [0, 0]);
assert.deepEqual(stick(4, 3).map(Math.abs), [0, 0], 'a resting thumb does not creep');
const [x, y] = stick(0, -200);
assert.ok(Math.abs(x) < 1e-9 && y === 1, 'dragging up runs forward at full speed, never faster');
const half = Math.hypot(...stick(20, 20)), more = Math.hypot(...stick(25, 25));
assert.ok(half > 0.2 && half < more && more < 1, 'speed grows with travel');
console.log('input: all checks passed');

const RAD = Math.PI / 180, near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
for (const turned of [0, 90, 180, 270]) for (const hold of [90, 70, 45, 20, 110]) {
  const c = Math.cos(turned * RAD), s = Math.sin(turned * RAD), right = [c, -s, 0], top = [s, c, 0], out = [0, 0, 1];
  const up = top.map((v, i) => v * Math.sin(hold * RAD) + out[i] * Math.cos(hold * RAD)), flip = up[2] < 0 ? -1 : 1;
  const gamma = Math.atan2(-up[0] * flip, up[2] * flip) / RAD, beta = Math.atan2(up[1], flip * Math.hypot(up[0], up[2])) / RAD;
  const turn = (axis: number[], speed: number) => tilt(axis[0] * speed, axis[1] * speed, axis[2] * speed, beta, gamma, turned), where = `screen at ${turned}, held at ${hold}`;
  const [a, b] = turn(top, 10), [d, e] = turn(up, 10), [f, g] = turn(right, 10);
  assert.ok(near(a, -10 * RAD) && near(b, 0), `turning the phone to the left looks left: ${where}`);
  assert.ok(near(d, -10 * RAD) && near(e, 0), `turning on the spot to the left looks left: ${where}`);
  assert.ok(near(f, 0) && near(g, -10 * RAD), `leaning its top back towards you looks up: ${where}`);
  assert.ok(turn(top, -10)[0] > 0 && turn(right, -10)[1] > 0, `and the other way round: ${where}`);
  assert.ok(Math.hypot(...turn(top, 0.1)) < 0.007 * RAD, `a resting hand does not drift: ${where}`);
}
assert.ok(Math.hypot(...tilt(0, 0, 40, 90, 0, 0)) < 1e-6, 'an upright phone rolled like a wheel does not turn the view');
console.log('gyro: all checks passed');
