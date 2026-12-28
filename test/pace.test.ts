import assert from 'node:assert/strict';
import { Pace } from '../src/pace.ts';

function play(name: string, start: number, ms: (tier: number, i: number) => number) {
  const pace = new Pace(), spent = [0, 0, 0, 0, 0, 0];
  let tier = start, steps = 0;
  for (let t = 0, i = 0; t < 300; i++) {
    const dt = ms(tier, i) / 1000, by = pace.step(dt, tier < 5, tier > 0);
    t += dt;
    spent[tier] += dt / 300;
    if (by) { tier += by; steps++; }
    assert(tier >= 0 && tier < 6, `${name}: left the list of steps`);
  }
  console.log(name.padEnd(18), 'steps', steps, 'share of time', spent.map((s) => s.toFixed(2)).join(' '));
  return { spent, steps };
}
const sharp = ({ spent }: { spent: number[] }) => spent[0] + spent[1] + spent[2];
const screen = (gpu: number) => Math.ceil(gpu / 16.7) * 16.7;

const weak = play('weak chip', 1, (t) => screen([40, 30, 22, 15, 12, 9][t]));
assert(weak.spent[3] > 0.85 && weak.steps < 14, 'settles on the sharpest step that keeps up');
const strong = play('strong chip', 2, () => screen(8));
assert(strong.spent[0] > 0.6, 'moves up when there is room');
const busy = play('busy computer', 2, (_, i) => (i % 9 ? 16.7 : 33.4));
assert(sharp(busy) > 0.9, 'stays sharp when blur does not help');
let seed = 7;
const uneven = (tier: number) => ((seed = (seed * 16807) % 2147483647) % 100 < 8 ? 33.4 : screen([40, 30, 22, 15, 12, 9][tier]));
const stuck = play('busy, at the end', 5, uneven);
assert(stuck.spent[5] < 0.4 && stuck.spent[0] + stuck.spent[1] + stuck.spent[2] < 0.05, 'finds its way back from the softest step on a computer that is always a little uneven');
const saver = play('battery saver', 2, () => 33.4);
assert(sharp(saver) > 0.9, 'a steady 30 pictures a second is no reason to blur');
const robbed = play('others in bursts', 2, (_, i) => (i % 720 > 690 ? (i % 2 ? 250 : 30) : 16.7));
assert(robbed.spent[3] + robbed.spent[4] + robbed.spent[5] < 0.05, 'when another program takes the machine now and then, blur would not help');
const hitch = play('one hitch', 2, (_, i) => (i === 600 ? 180 : 16.7));
assert(hitch.spent[3] + hitch.spent[4] === 0, 'one long frame changes nothing');
console.log('pace: all checks passed');
