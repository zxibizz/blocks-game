// The rules, with no page behind them (the tests and the bot play them in Node).
//
// A board of N × N cells and a tray of three pieces. A piece is dragged onto the board as it is (no turning); a full
// row or column clears. When the tray is empty three new pieces are dealt. The run ends when none of the pieces left
// in the tray fits anywhere.
//
// The deal is fair: the three pieces can always be placed, all of them, in some order on the board as it is at the
// deal (lines cleared on the way count). So a run is lost by one's own moves, never by the deal. Random triples are
// tried first; on a crowded board, where they keep failing, a triple is built by placing pieces one after another.
//
// Everything random comes from one seeded generator kept in the game, so a seed gives the same run and a saved run
// goes on exactly as it would have.
export const N = 8;

// name, colour (1..7), weight of the whole family, rows; every distinct quarter turn becomes a shape of its own
const BASE = [
  ['dot', 3, 4, ['#']],
  ['i2', 5, 6, ['##']],
  ['i3', 2, 8, ['###']],
  ['i4', 6, 6, ['####']],
  ['i5', 1, 4, ['#####']],
  ['o2', 4, 8, ['##', '##']],
  ['o3', 7, 4, ['###', '###', '###']],
  ['r6', 5, 4, ['###', '###']],
  ['l3', 3, 8, ['#.', '##']],
  ['l5', 6, 5, ['#..', '#..', '###']],
  ['l4', 2, 6, ['#.', '#.', '##']],
  ['j4', 7, 6, ['.#', '.#', '##']],
  ['t4', 1, 6, ['###', '.#.']],
  ['s4', 4, 4, ['.##', '##.']],
  ['z4', 3, 4, ['##.', '.##']],
];

function turns(rows) {
  const out = [], seen = new Set();
  let cells = [];
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === '#') cells.push([x, y]); }));
  for (let k = 0; k < 4; k++) {
    const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
    const norm = cells.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const key = norm.join(';');
    if (!seen.has(key)) { seen.add(key); out.push(norm); }
    cells = cells.map(([x, y]) => [-y, x]);
  }
  return out;
}

export const SHAPES = [];
for (const [name, color, weight, rows] of BASE) {
  const all = turns(rows);
  all.forEach((cells, k) => {
    const w = Math.max(...cells.map((c) => c[0])) + 1, h = Math.max(...cells.map((c) => c[1])) + 1;
    const masks = new Array(h).fill(0);
    for (const [x, y] of cells) masks[y] |= 1 << x;
    SHAPES.push({ id: `${name}:${k}`, index: SHAPES.length, name, color, cells, n: cells.length, w, h, masks, weight: weight / all.length });
  });
}
const BY_ID = new Map(SHAPES.map((s) => [s.id, s]));

// ---------- boards as eight row masks: what the deal and the bot search on ----------
const FULL = (1 << N) - 1;
export function rowsOf(board) {
  const rows = new Array(N).fill(0);
  for (let i = 0; i < N * N; i++) if (board[i]) rows[(i / N) | 0] |= 1 << (i % N);
  return rows;
}
export function fitsAt(rows, s, x, y) {
  if (x < 0 || y < 0 || x + s.w > N || y + s.h > N) return false;
  for (let r = 0; r < s.h; r++) if (rows[y + r] & (s.masks[r] << x)) return false;
  return true;
}
export function fitsAnywhere(rows, s) {
  for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fitsAt(rows, s, x, y)) return true;
  return false;
}
// the rows after the piece is put down and the full lines are cleared; out.lines — how many lines went
export function putRows(rows, s, x, y, out = null) {
  const next = rows.slice();
  for (let r = 0; r < s.h; r++) next[y + r] |= s.masks[r] << x;
  let cols = FULL, lines = 0;
  for (let r = 0; r < N; r++) cols &= next[r];
  for (let r = 0; r < N; r++) if (next[r] === FULL) lines++;
  for (let b = cols; b; b &= b - 1) lines++;
  if (lines) {
    const full = next.map((v) => v === FULL);   // (decided before any line is cleared: a row and a column go together)
    for (let r = 0; r < N; r++) next[r] = full[r] ? 0 : next[r] & ~cols;
  }
  if (out) out.lines = lines;
  return next;
}
// can all of these pieces be placed, in some order?
export function solvable(rows, shapes) {
  if (!shapes.length) return true;
  const tried = new Set();
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    if (tried.has(s)) continue;
    tried.add(s);
    const rest = shapes.filter((_, k) => k !== i);
    for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) {
      if (fitsAt(rows, s, x, y) && solvable(putRows(rows, s, x, y), rest)) return true;
    }
  }
  return false;
}

// ---------- the game ----------
const HARD_AT = 4000;        // the score by which the deal is at its hardest
const DEAL_TRIES = 12;
const STREAK_GAP = 3;        // this many moves in a row without a line end the streak
export const lineScore = (lines) => (10 * lines * (lines + 1)) / 2;   // 10, 30, 60, 100…

export class Game {
  constructor(seed = 1, { deal = true } = {}) {
    this.seed = seed >>> 0;
    this.s = this.seed;
    this.board = new Uint8Array(N * N);   // 0 — empty, else the colour
    this.tray = [null, null, null];       // shapes, or null for a placed one
    this.score = 0; this.streak = 0; this.idle = 0; this.moves = 0; this.lines = 0; this.deals = 0;
    this.over = false;
    if (deal) this.deal();
  }

  rnd() {   // mulberry32
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // later in a run the big pieces come more often and the smallest ones less
  weight(s) {
    const k = Math.min(1, this.score / HARD_AT);
    return s.weight * (s.n >= 5 ? 1 + 1.5 * k : s.n <= 2 ? 1 - 0.5 * k : 1);
  }
  pick(list, weight) {
    let total = 0;
    for (const s of list) total += weight(s);
    let r = this.rnd() * total;
    for (const s of list) { r -= weight(s); if (r < 0) return s; }
    return list[list.length - 1];
  }

  deal() {
    const rows = rowsOf(this.board);
    let tri = null;
    for (let k = 0; k < DEAL_TRIES && !tri; k++) {
      const t = [0, 1, 2].map(() => this.pick(SHAPES, (s) => this.weight(s)));
      if (solvable(rows, t)) tri = t;
    }
    if (!tri) {
      // built one piece after another on a copy of the board; the bigger pieces first, to keep the board a puzzle
      // (a line full is cleared at once, so every row has a gap and the single cell always fits)
      tri = [];
      let sim = rows;
      for (let k = 0; k < 3; k++) {
        const fit = SHAPES.filter((s) => fitsAnywhere(sim, s));
        const s = this.pick(fit, (q) => this.weight(q) * q.n * q.n);
        const at = [];
        for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (fitsAt(sim, s, x, y)) at.push([x, y]);
        const [x, y] = at[Math.floor(this.rnd() * at.length)];
        sim = putRows(sim, s, x, y);
        tri.push(s);
      }
      for (let i = 2; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [tri[i], tri[j]] = [tri[j], tri[i]]; }
    }
    this.tray = tri;
    this.deals++;
  }

  canPlace(s, x, y) {
    if (x < 0 || y < 0 || x + s.w > N || y + s.h > N) return false;
    for (const [cx, cy] of s.cells) if (this.board[(y + cy) * N + x + cx]) return false;
    return true;
  }
  fits(s) {
    for (let y = 0; y + s.h <= N; y++) for (let x = 0; x + s.w <= N; x++) if (this.canPlace(s, x, y)) return true;
    return false;
  }
  // the rows and columns that would be full with the piece there
  linesWith(s, x, y) {
    const rows = [], cols = [], b = this.board;
    const has = (cx, cy) => b[cy * N + cx] || s.cells.some(([px, py]) => px + x === cx && py + y === cy);
    for (let r = y; r < y + s.h; r++) { let full = true; for (let c = 0; c < N && full; c++) full = !!has(c, r); if (full) rows.push(r); }
    for (let c = x; c < x + s.w; c++) { let full = true; for (let r = 0; r < N && full; r++) full = !!has(c, r); if (full) cols.push(c); }
    return { rows, cols };
  }

  // Puts the piece of a tray slot down. Returns null if it can't be done, else what happened (for the page to show).
  place(slot, x, y) {
    const s = this.tray[slot];
    if (this.over || !s || !this.canPlace(s, x, y)) return null;
    const { rows, cols } = this.linesWith(s, x, y);
    for (const [cx, cy] of s.cells) this.board[(y + cy) * N + x + cx] = s.color;
    const cleared = [], seen = new Set();
    const take = (i) => { if (!seen.has(i)) { seen.add(i); cleared.push({ i, color: this.board[i] }); } };
    for (const r of rows) for (let c = 0; c < N; c++) take(r * N + c);
    for (const c of cols) for (let r = 0; r < N; r++) take(r * N + c);
    for (const { i } of cleared) this.board[i] = 0;
    const lines = rows.length + cols.length;
    let gain = s.n;
    if (lines) { this.streak++; this.idle = 0; gain += lineScore(lines) * this.streak; }
    else if (++this.idle >= STREAK_GAP) this.streak = 0;
    this.score += gain; this.lines += lines; this.moves++;
    this.tray[slot] = null;
    const dealt = this.tray.every((t) => !t);
    if (dealt) this.deal();
    this.over = !this.tray.some((t) => t && this.fits(t));
    return { shape: s, slot, x, y, rows, cols, cleared, lines, gain, streak: lines ? this.streak : 0, dealt, over: this.over };
  }

  // ---------- saving ----------
  toJSON() {
    return { seed: this.seed, s: this.s, board: Array.from(this.board), tray: this.tray.map((t) => (t ? t.id : null)),
      score: this.score, streak: this.streak, idle: this.idle, moves: this.moves, lines: this.lines, deals: this.deals };
  }
  static from(o) {
    try {
      if (!o || !Array.isArray(o.board) || o.board.length !== N * N || !Array.isArray(o.tray) || o.tray.length !== 3) return null;
      const g = new Game(o.seed, { deal: false });
      g.s = o.s >>> 0;
      o.board.forEach((v, i) => { g.board[i] = v >= 0 && v <= 7 ? v : 0; });
      g.tray = o.tray.map((id) => (id == null ? null : BY_ID.get(id)));
      if (g.tray.some((t) => t === undefined) || g.tray.every((t) => !t)) return null;
      for (const k of ['score', 'streak', 'idle', 'moves', 'lines', 'deals']) g[k] = Number.isFinite(o[k]) ? o[k] : 0;
      g.over = !g.tray.some((t) => t && g.fits(t));
      return g;
    } catch { return null; }
  }
}
