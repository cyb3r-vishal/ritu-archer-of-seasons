import assert from 'node:assert/strict';
import { Field, HEAT, LEAK, MONSOON, N, POOL, START, SUMMER, TICK, WINTER } from '../src/field.ts';

function play(dam: boolean, shots: number, seconds: number) {
  const f = new Field();
  if (dam) f.bloom(LEAK.x, LEAK.z, WINTER, 9);
  const log: string[] = [];
  for (let t = 0; t < seconds * 60; t++) {
    if (t % 240 === 0 && t / 240 < shots) f.bloom(POOL.x, POOL.z, MONSOON, 9);
    f.step(TICK);
    if (t % 600 === 599) log.push(f.basinFill().toFixed(2));
  }
  console.log(`dam=${dam} shots=${shots} basin every 10s:`, log.join(' '));
  return f;
}

const leaking = play(false, 3, 50), dammed = play(true, 3, 50);
assert(leaking.basinFill() < 0.35, 'without a dam the leak must win');
assert(dammed.basinFill() >= 1, 'three rains and a dam must fill the basin');
assert(dammed.depth.every(Number.isFinite), 'water stays finite');

const f = new Field();
const start = f.alive();
assert(start > 0.005 && start < 0.08, `only the first meadow is alive, got ${start}`);
f.bloom(0, 0, WINTER, 9);
for (let i = 0; i < 2 / TICK; i++) f.step(TICK);
assert(f.alive() > start && f.sample(f.season, 0, 0, 4, WINTER) > 0.9, 'a bloom paints its season');
f.bloom(0, 0, MONSOON, 9);
for (let i = 0; i < 2 / TICK; i++) f.step(TICK);
assert(f.sample(f.season, 0, 0, 4, WINTER) < 0.1 && f.isRaining(0, 0), 'a new season replaces the old one');
f.drain(0, 0, 5, 1);
assert(f.sample(f.life, 0, 0) < 0.4, 'beasts drain life');

f.reset();
f.bloom(0, 0, SUMMER, 9);
assert(f.updraft(0, 0) === 1 && f.updraft(6, 0) > 0.9 && f.updraft(9.5, 0) === 0, 'warm air rises over summer ground only');
const back = f.snapshot(), life = f.life.slice();
f.drain(0, 0, 30, 1);
f.bloom(0, 0, MONSOON, 9);
assert(f.updraft(0, 0) === 0 && f.isRaining(0, 0), 'rain cools hot ground');
back();
assert(f.life.every((v, i) => v === life[i]) && !f.isRaining(0, 0), 'a snapshot brings the valley back');
f.bloom(0, 0, SUMMER, 9);
for (let i = 0; i < (HEAT + 1) / TICK; i++) f.step(TICK);
assert(f.updraft(0, 0) === 0, 'summer ground cools down');
f.reset();
assert(Math.abs(f.alive() - start) < 1e-6 && f.life.length === N * N && f.groundAt(START.x, START.z) < 4, 'reset restores the valley');

const t0 = performance.now();
for (let i = 0; i < 240; i++) dammed.step(TICK);
console.log(`step cost ${((performance.now() - t0) / 240).toFixed(2)} ms`);
console.log('field: all checks passed');
