// A player for the tests and for ?bot: one move ahead. Every piece of the tray is tried in every place; the board
// that is left is judged — lines cleared, how full it is, how ragged (cells walled in on three sides are hard to
// fill), whether the other pieces of the tray still fit and whether there is still room for the big ones.
import { N, SHAPES, rowsOf, fitsAt, fitsAnywhere, putRows } from './core.js';

const BIG = ['o3:0', 'i5:0', 'i5:1'].map((id) => SHAPES.find((s) => s.id === id));
const bit = (rows, x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 1 : (rows[y] >> x) & 1);

function judge(rows, rest) {
  let filled = 0, ragged = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if ((rows[y] >> x) & 1) { filled++; continue; }
    const walls = bit(rows, x - 1, y) + bit(rows, x + 1, y) + bit(rows, x, y - 1) + bit(rows, x, y + 1);
    if (walls >= 3) ragged += walls - 2;
  }
  let v = -filled - 4 * ragged;
  for (const s of rest) if (!fitsAnywhere(rows, s)) v -= 200;
  for (const s of BIG) if (fitsAnywhere(rows, s)) v += 4;
  return v;
}

// the best move for the game as it is: { slot, x, y }, or null when nothing fits
export function botMove(game) {
  const rows = rowsOf(game.board), out = { lines: 0 };
  let best = null, bestV = -Infinity;
  game.tray.forEach((s, slot) => {
    if (!s) return;
    const rest = game.tray.filter((t, k) => t && k !== slot);
    for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) {
      if (!fitsAt(rows, s, x, y)) continue;
      const v = judge(putRows(rows, s, x, y, out), rest) + 12 * out.lines;
      if (v > bestV) { bestV = v; best = { slot, x, y }; }
    }
  });
  return best;
}
