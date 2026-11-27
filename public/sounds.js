// The game's sounds, made of the kit's notes and knocks (kit/audio.js). Clearing climbs a ladder with the streak.
import { note, burst, knock, semi, vary, haptic } from './kit/audio.js';

const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];   // pentatonic
const step = (base, n) => semi(base, LADDER[Math.min(LADDER.length - 1, n)]);

export const sfx = {
  tap() { note(660, { type: 'triangle', vol: 0.12, dur: 0.1, lp: 2400 }); },
  pick() { note(520 * vary(0.02), { type: 'triangle', vol: 0.07, dur: 0.06, to: 700, lp: 2400 }); },
  place() { knock(0.55, { f: 230 }); haptic(8); },
  back() { note(300, { type: 'triangle', vol: 0.08, dur: 0.1, to: 200, lp: 1400 }); },
  // lines: how many went in one move; streak: clearing moves in a row
  clear({ lines, streak }) {
    const n0 = Math.min(6, streak - 1);
    for (let i = 0; i <= Math.min(3, lines); i++) {
      const f = step(392, n0 + i * 2);
      note(f, { type: 'triangle', vol: 0.15, dur: 0.2, delay: 0.03 + i * 0.07, lp: 3000 });
      note(f * 2, { type: 'sine', vol: 0.05, dur: 0.26, delay: 0.05 + i * 0.07 });
    }
    burst({ type: 'highpass', f0: 3000, q: 0.5, vol: 0.1, dur: 0.18 });
    haptic(lines > 1 ? [18, 30, 18] : 18);
  },
  over() {
    for (const [i, n] of [7, 4, 0, -5].entries()) note(semi(330, n), { type: 'triangle', vol: 0.15, a: 0.01, dur: 0.3, delay: i * 0.14, lp: 1800 });
    haptic(40);
  },
  record() {
    for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(523, n), { type: 'triangle', vol: 0.14, dur: 0.22, delay: 0.25 + i * 0.09, lp: 2600 });
  },
};
