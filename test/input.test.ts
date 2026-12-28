import assert from 'node:assert/strict';
import { stick } from '../src/input.ts';

assert.deepEqual(stick(0, 0), [0, 0]);
assert.deepEqual(stick(4, 3).map(Math.abs), [0, 0], 'a resting thumb does not creep');
const [x, y] = stick(0, -200);
assert.ok(Math.abs(x) < 1e-9 && y === 1, 'dragging up runs forward at full speed, never faster');
const half = Math.hypot(...stick(20, 20)), more = Math.hypot(...stick(25, 25));
assert.ok(half > 0.2 && half < more && more < 1, 'speed grows with travel');
console.log('input: all checks passed');
