// The rules: pieces, placing, clearing, the score, the fair deal, the end of a run, saving, and the bot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { N, SHAPES, Game, rowsOf, solvable, putRows, fitsAt, lineScore } from '../public/core.js';
import { botMove } from '../public/bot.js';

const shape = (id) => SHAPES.find((s) => s.id === id);
const empty = () => { const g = new Game(1); g.board.fill(0); return g; };
const fill = (g, cells, color = 1) => { for (const [x, y] of cells) g.board[y * N + x] = color; };
const rowCells = (y, but = []) => Array.from({ length: N }, (_, x) => [x, y]).filter(([x]) => !but.includes(x));
const colCells = (x, but = []) => Array.from({ length: N }, (_, y) => [x, y]).filter(([, y]) => !but.includes(y));

test('shapes: every turn of every piece once, inside 5 × 5, colours 1..7', () => {
  assert.equal(new Set(SHAPES.map((s) => s.id)).size, SHAPES.length);
  assert.equal(new Set(SHAPES.map((s) => s.cells.join(';'))).size, SHAPES.length, 'no two shapes are the same');
  for (const s of SHAPES) {
    assert.ok(s.w <= 5 && s.h <= 5 && s.n === s.cells.length && s.n >= 1 && s.n <= 9, s.id);
    assert.ok(s.color >= 1 && s.color <= 7 && s.weight > 0, s.id);
    assert.equal(s.masks.reduce((a, m) => a + m.toString(2).replaceAll('0', '').length, 0), s.n, s.id);
  }
  assert.equal(SHAPES.filter((s) => s.name === 'i5').length, 2);
  assert.equal(SHAPES.filter((s) => s.name === 'l4').length, 4);
  assert.equal(SHAPES.filter((s) => s.name === 'o3').length, 1);
});

test('placing: not over the edge, not on a taken cell, not from an empty slot', () => {
  const g = empty();
  g.tray = [shape('i3:0'), shape('o2:0'), null];
  assert.equal(g.place(0, 6, 0), null, 'over the right edge');
  assert.equal(g.place(0, -1, 0), null);
  assert.equal(g.place(1, 0, 7), null, 'over the bottom edge');
  assert.equal(g.place(2, 0, 0), null, 'an empty slot');
  fill(g, [[1, 1]]);
  assert.equal(g.place(1, 0, 0), null, 'on a taken cell');
  const r = g.place(1, 2, 2);
  assert.equal(r.gain, 4);
  assert.deepEqual([g.board[2 * N + 2], g.board[3 * N + 3], g.score, g.tray[1]], [shape('o2:0').color, shape('o2:0').color, 4, null]);
});

test('clearing: a row and a column full at once both go, the crossing cell counted once', () => {
  const g = empty();
  fill(g, [...rowCells(3, [5]), ...colCells(5, [3]), [0, 0]]);
  g.tray = [shape('dot:0'), shape('dot:0'), null];
  assert.deepEqual(g.linesWith(shape('dot:0'), 5, 3), { rows: [3], cols: [5] });
  const r = g.place(0, 5, 3);
  assert.equal(r.lines, 2);
  assert.equal(r.cleared.length, 15);
  assert.equal(r.gain, 1 + lineScore(2));
  assert.equal(g.board.reduce((a, v) => a + (v ? 1 : 0), 0), 1, 'only the cell outside the lines is left');
  assert.equal(g.board[0], 1);
});

test('score: lines in one move grow faster than one by one; a streak multiplies, three empty moves end it', () => {
  assert.deepEqual([1, 2, 3, 4].map(lineScore), [10, 30, 60, 100]);
  const g = empty();
  const dot = shape('dot:0');
  const clearRow = (y) => { fill(g, rowCells(y, [0])); g.tray = [dot, dot, dot]; return g.place(0, 0, y); };
  assert.equal(clearRow(0).gain, 1 + 10);
  assert.equal(clearRow(1).gain, 1 + 20, 'the second clearing move in a streak');
  g.tray = [dot, dot, dot];
  g.place(0, 0, 7); g.place(1, 1, 7);
  assert.equal(g.streak, 2, 'two moves without a line keep the streak');
  assert.equal(clearRow(2).gain, 1 + 30);
  g.tray = [dot, dot, dot];
  g.place(0, 3, 7); g.place(1, 4, 7); g.place(2, 5, 7);
  assert.equal(g.streak, 0);
  assert.equal(clearRow(3).gain, 1 + 10);
});

test('rows as masks agree with the board', () => {
  const g = empty();
  fill(g, [...rowCells(2, [7]), ...colCells(7, [2]), [3, 5]]);
  const rows = rowsOf(g.board), dot = shape('dot:0');
  assert.equal(fitsAt(rows, dot, 7, 2), true);
  assert.equal(fitsAt(rows, dot, 3, 5), false);
  const out = {};
  const next = putRows(rows, dot, 7, 2, out);
  assert.equal(out.lines, 2);
  assert.deepEqual(next, [0, 0, 0, 0, 0, 1 << 3, 0, 0]);
  g.tray = [dot, dot, dot];
  g.place(0, 7, 2);
  assert.deepEqual(rowsOf(g.board), next);
});

// a full board with two free cells in every row and column, no two of them side by side: no line is full and
// nothing but the single cell fits
const sieve = () => {
  const g = empty();
  g.board.fill(1);
  for (let k = 0; k < N; k++) { g.board[k * N + k] = 0; g.board[((k + 3) % N) * N + k] = 0; }
  return g;
};

test('solvable: the order matters, and lines cleared on the way count', () => {
  const g = sieve();
  assert.equal(solvable(rowsOf(g.board), [shape('i2:0')]), false);
  assert.equal(solvable(rowsOf(g.board), [shape('dot:0'), shape('dot:0'), shape('dot:0')]), true);
  fill(g, [[1, 0], [2, 0]], 0);   // row 0 is free at 0, 1, 2 and 5
  assert.equal(solvable(rowsOf(g.board), [shape('i3:0')]), true);
  assert.equal(solvable(rowsOf(g.board), [shape('i3:1')]), false);
  assert.equal(solvable(rowsOf(g.board), [shape('i5:0'), shape('i3:0')]), false, 'i3 does not complete the row');
  fill(g, [[5, 0]]);              // now it does, and the cleared row takes i5
  assert.equal(fitsAt(rowsOf(g.board), shape('i5:0'), 0, 0), false);
  assert.equal(solvable(rowsOf(g.board), [shape('i5:0'), shape('i3:0')]), true, 'i3 first, then i5 in the cleared row');
});

test('the deal is fair: on boards from real play every triple can be placed whole', () => {
  let deals = 0, built = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const g = new Game(seed);
    let seen = 0, s = seed * 7919;
    const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
    for (let m = 0; m < 400 && !g.over; m++) {
      if (g.deals !== seen) {
        seen = g.deals; deals++;
        assert.ok(solvable(rowsOf(g.board), g.tray), `seed ${seed}, deal ${g.deals}`);
      }
      // a careless player — a random piece in a random free place — crowds the board, where the deal is hardest
      const moves = [];
      g.tray.forEach((t, slot) => { if (t) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (g.canPlace(t, x, y)) moves.push([slot, x, y]); });
      const mv = moves[Math.floor(rnd() * moves.length)];
      assert.ok(g.place(...mv));
    }
    if (g.over) built++;
  }
  assert.ok(deals > 300, `${deals} deals checked`);
  assert.ok(built >= 60, `careless play loses: ${built} of 80 runs ended`);
});

test('the end: the run is over when no piece left in the tray fits, and not before', () => {
  const start = () => { const g = sieve(); fill(g, [[1, 0]], 0); g.tray = [shape('dot:0'), shape('i2:0'), null]; return g; };
  const g = start();
  assert.equal(g.place(0, 4, 4).over, false, 'the pair still fits');
  const g2 = start();
  const r = g2.place(0, 0, 0);
  assert.deepEqual([r.lines, r.over, g2.over], [0, true, true], 'the dot took the pair\'s place');
  assert.equal(g2.place(1, 4, 4), null, 'nothing is placed after the end');
});

test('a seed gives the same run; a saved run goes on as it would have', () => {
  const play = (g, n) => { for (let i = 0; i < n && !g.over; i++) { const m = botMove(g); g.place(m.slot, m.x, m.y); } return g; };
  const a = play(new Game(77), 60), b = play(new Game(77), 60);
  assert.deepEqual(a.toJSON(), b.toJSON());
  assert.notDeepEqual(a.toJSON(), play(new Game(78), 60).toJSON());
  const c = Game.from(JSON.parse(JSON.stringify(play(new Game(77), 31))));
  assert.deepEqual(play(c, 29).toJSON(), a.toJSON());
  assert.equal(Game.from(null), null);
  assert.equal(Game.from({ board: [1, 2], tray: [] }), null);
  assert.equal(Game.from({ ...a.toJSON(), tray: ['nope:0', null, null] }), null);
});

test('the bot plays well: it clears lines and keeps going', () => {
  const scores = [];
  for (let seed = 1; seed <= 12; seed++) {
    const g = new Game(seed);
    for (let i = 0; i < 300 && !g.over; i++) { const m = botMove(g); assert.ok(g.place(m.slot, m.x, m.y)); }
    scores.push(g.score);
  }
  scores.sort((a, b) => a - b);
  assert.ok(scores[0] >= 50, `the worst of 12 runs: ${scores[0]}`);
  assert.ok(scores[6] >= 1500, `the median of 12 runs: ${scores[6]}`);
});
