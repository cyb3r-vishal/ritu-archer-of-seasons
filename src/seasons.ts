import { MONSOON, SPRING, SUMMER, WINTER, type Season } from './field';

const spot = (r: number, a: number) => `${(37 + Math.cos(a) * r).toFixed(1)} ${(45 + Math.sin(a) * r).toFixed(1)}`;
const flower = [0, 1, 2, 3, 4].map((i) => { const a = i * 1.2566 - 1.5708; return `M${spot(4, a)}C${spot(13, a - 0.62)} ${spot(19, a - 0.3)} ${spot(18, a)}C${spot(19, a + 0.3)} ${spot(13, a + 0.62)} ${spot(4, a)}`; }).join('');
const sun = 'M30 45a7 7 0 1 0 14 0a7 7 0 1 0-14 0' + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `M${spot(12, i * 0.7854)}L${spot(18, i * 0.7854)}`).join('');

export const YEAR: { id: Season; name: string; en: string; sign: string; does: string }[] = [
  { id: SPRING, name: 'Vasant', en: 'Spring', sign: flower, does: 'Flowers and vines. Land on a blossom and it throws you high. Vines hold a beast still.' },
  { id: SUMMER, name: 'Grishma', en: 'Summer', sign: sun, does: 'Heat. Burns a beast that vines are holding. Its warm air lifts you while you glide.' },
  { id: MONSOON, name: 'Varsha', en: 'Monsoon', sign: 'M37 30c7 9 11 14 11 20a11 11 0 0 1-22 0c0-6 4-11 11-20z', does: 'Rain. Fills pools and streams, and soaks any beast under the cloud.' },
  { id: WINTER, name: 'Shishir', en: 'Winter', sign: 'M37 28v34M22 36l30 18M52 36L22 54M37 34l-5-4M37 34l5-4M37 56l-5 4M37 56l5 4', does: 'Frost. Turns water to ice, to dam a leak or cross a lake. Freezes a soaked beast.' },
];
export const PETAL = 'M37 3C58 22 70 38 66 58 62 74 49 81 37 81S12 74 8 58C4 38 16 22 37 3z';
