// The picture: where the board and the tray are on the screen, and the drawing of everything on the canvas.
//
// Nothing here moves on its own: the page asks busy() and draws a frame only when something changed or an effect is
// still playing (a board game left on the table must not eat the battery). Lengths are CSS px; the canvas transform
// carries the density. The tiles are drawn once per size into sprites.
import { N, SHAPES } from './core.js';

export const COLORS = [null, '#ff5d6c', '#ff9838', '#ffd23f', '#49d17d', '#35c3f0', '#5b8bff', '#b57bff'];
const GREY = '#5d6688';
const BG_TOP = '#262e57', BG_BOTTOM = '#141932', PANEL = '#121735', HOLE = '#1d2550';
const POP = 0.14, CLEAR = 0.32, FLOAT = 0.9, BACK = 0.16, DEAL = 0.22, GROW = 0.09;
const TRAY_SCALE = 0.5;

const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (c, to, k) => { const a = hex(c), b = hex(to); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
const ease = (k) => 1 - (1 - k) * (1 - k);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function paintTile(ctx, S, color) {
  const g = S * 0.045, r = S * 0.2;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(g, g, S - 2 * g, S - 2 * g, r); ctx.clip();
  ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = mix(color, '#ffffff', 0.38); ctx.fillRect(0, 0, S, S * 0.2);
  ctx.fillStyle = mix(color, '#000000', 0.3); ctx.fillRect(0, S * 0.8, S, S);
  ctx.fillStyle = mix(color, '#000000', 0.12); ctx.fillRect(S * 0.82, 0, S, S);
  ctx.fillStyle = mix(color, '#ffffff', 0.16); ctx.fillRect(0, 0, S * 0.18, S);
  const face = ctx.createLinearGradient(0, S * 0.18, 0, S * 0.82);
  face.addColorStop(0, mix(color, '#ffffff', 0.14)); face.addColorStop(1, color);
  ctx.fillStyle = face;
  ctx.beginPath(); ctx.roundRect(S * 0.17, S * 0.17, S * 0.66, S * 0.66, r * 0.55); ctx.fill();
  ctx.restore();
}

// the icon and the home screen use it too
export function drawPiece(ctx, shape, x, y, cell, tile) {
  for (const [cx, cy] of shape.cells) tile(ctx, shape.color, x + cx * cell, y + cy * cell, cell);
}

export function createView() {
  const L = { w: 0, h: 0, cell: 40, tcell: 20, bx: 0, by: 0, size: 320, slots: [], side: false };
  let sprites = [], spritePx = 0;
  const popAt = new Float64Array(N * N).fill(-9);
  let clears = [], floats = [], backs = [], dealAt = [-9, -9, -9], overAt = -1, flashAt = -9, until = 0;

  function layout(c, win) {
    const pad = 12, top = win.top + 62 * win.ui, bottom = win.h - win.insets.b - pad;
    const left = win.insets.l + pad, right = win.w - win.insets.r - pad;
    const availW = right - left, availH = bottom - top;
    L.w = win.w; L.h = win.h;
    L.side = availW > availH * 1.25;
    if (L.side) {
      // the tray is a column to the right of the board
      const trayW = 5 * TRAY_SCALE + 0.6;
      L.cell = Math.floor(Math.min(availH / N, availW / (N + trayW + 0.4), 76));
      L.size = L.cell * N; L.tcell = L.cell * TRAY_SCALE;
      const total = L.size + (trayW + 0.4) * L.cell;
      L.bx = Math.round(left + (availW - total) / 2); L.by = Math.round(top + (availH - L.size) / 2);
      const tx = L.bx + L.size + 0.4 * L.cell, tw = trayW * L.cell;
      L.slots = [0, 1, 2].map((k) => ({ x: tx, y: L.by + (k * L.size) / 3, w: tw, h: L.size / 3 }));
    } else {
      const trayH = 5 * TRAY_SCALE + 0.5;
      L.cell = Math.floor(Math.min(availW / N, availH / (N + trayH + 0.3), 76));
      L.size = L.cell * N; L.tcell = L.cell * TRAY_SCALE;
      const total = L.size + (trayH + 0.3) * L.cell;
      L.bx = Math.round(left + (availW - L.size) / 2); L.by = Math.round(top + Math.max(0, (availH - total) * 0.5));
      const ty = L.by + L.size + 0.3 * L.cell, th = trayH * L.cell;
      L.slots = [0, 1, 2].map((k) => ({ x: L.bx + (k * L.size) / 3, y: ty, w: L.size / 3, h: th }));
    }
    const px = Math.max(8, Math.round(L.cell * c.dpr));
    if (px !== spritePx) {
      spritePx = px;
      sprites = [...COLORS.slice(1), GREY].map((col) => {
        const cv = document.createElement('canvas'); cv.width = cv.height = px;
        paintTile(cv.getContext('2d'), px, col);
        return cv;
      });
    }
    return L;
  }

  const tile = (ctx, color, x, y, s) => ctx.drawImage(sprites[color - 1], x, y, s, s);
  const tileMid = (ctx, color, mx, my, s) => ctx.drawImage(sprites[color - 1], mx - s / 2, my - s / 2, s, s);

  // where a piece lies in its tray slot (top-left, at tray scale)
  function slotPos(slot, shape) {
    const s = L.slots[slot];
    return { x: s.x + (s.w - shape.w * L.tcell) / 2, y: s.y + (s.h - shape.h * L.tcell) / 2 };
  }
  // the slot under a point; the whole slot takes the finger, and a margin around the tray
  function slotAt(x, y) {
    const m = L.cell * 0.4;
    return L.slots.findIndex((s) => x >= s.x - (L.side ? m : 0) && x < s.x + s.w + (L.side ? m : 0) && y >= s.y - (L.side ? 0 : m) && y < s.y + s.h + (L.side ? 0 : m * 2));
  }

  const keep = (t) => { if (t > until) until = t; };

  // ---------- effects ----------
  function onPlace(r, time) {
    for (const [cx, cy] of r.shape.cells) popAt[(r.y + cy) * N + r.x + cx] = time;
    keep(time + POP);
    if (r.lines) {
      // the lines go from the piece outwards
      const mx = r.x + r.shape.w / 2 - 0.5, my = r.y + r.shape.h / 2 - 0.5;
      for (const c of r.cleared) {
        const x = c.i % N, y = (c.i / N) | 0;
        clears.push({ x, y, color: c.color, at: time + 0.025 * Math.max(Math.abs(x - mx), Math.abs(y - my)) });
      }
      flashAt = time;
      keep(time + CLEAR + 0.3);
    }
    const fx = L.bx + (r.x + r.shape.w / 2) * L.cell, fy = L.by + (r.y + r.shape.h / 2) * L.cell;
    floats.push({ x: fx, y: fy, text: '+' + r.gain, at: time, big: r.lines > 0, color: COLORS[r.shape.color] });
    if (r.streak > 1) floats.push({ x: fx, y: fy - L.cell * 0.75, text: '×' + r.streak, at: time + 0.08, big: true, color: '#ffffff' });
    keep(time + FLOAT + 0.1);
  }
  function onBack(slot, shape, from, time) {
    backs.push({ slot, shape, from, at: time });
    keep(time + BACK);
  }
  function onDeal(time) { dealAt = [0, 1, 2].map((k) => time + k * 0.06); keep(time + DEAL + 0.15); }
  function onOver(time) { overAt = time; keep(time + 1); }
  function clear() { popAt.fill(-9); clears = []; floats = []; backs = []; dealAt = [-9, -9, -9]; overAt = -1; flashAt = -9; until = 0; }
  const busy = (time) => time < until;

  // ---------- drawing ----------
  function background(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, L.h);
    g.addColorStop(0, BG_TOP); g.addColorStop(1, BG_BOTTOM);
    ctx.fillStyle = g; ctx.fillRect(0, 0, L.w, L.h);
  }

  // behind the menu: a few pieces lying about, away from the title and the button
  function drawHome(c) {
    const { ctx, dpr } = c;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    background(ctx);
    const u = Math.min(L.w, L.h) / 9;
    const lay = [['l5:0', 0.1, 0.83, -0.2], ['o2:0', 0.86, 0.72, 0.25], ['t4:0', 0.8, 0.93, -0.12], ['i3:1', 0.07, 0.52, 0.12], ['s4:0', 0.45, 0.9, 0.08], ['l3:0', 0.93, 0.47, -0.3]];
    for (const [id, fx, fy, rot] of lay) {
      const s = SHAPES.find((q) => q.id === id);
      ctx.save();
      ctx.translate(fx * L.w, fy * L.h); ctx.rotate(rot);
      drawPiece(ctx, s, (-s.w * u) / 2, (-s.h * u) / 2, u, tile);
      ctx.restore();
    }
  }

  function draw(c, game, st) {
    const { ctx, dpr } = c, { time } = st, cell = L.cell;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    background(ctx);

    // the board
    const m = cell * 0.14;
    ctx.fillStyle = PANEL;
    ctx.beginPath(); ctx.roundRect(L.bx - m, L.by - m, L.size + 2 * m, L.size + 2 * m, cell * 0.3); ctx.fill();
    ctx.fillStyle = HOLE;
    ctx.beginPath();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) ctx.roundRect(L.bx + x * cell + cell * 0.06, L.by + y * cell + cell * 0.06, cell * 0.88, cell * 0.88, cell * 0.18);
    ctx.fill();

    // the lines the dragged piece would clear light up
    const drag = st.drag, ghost = drag && drag.ghost;
    if (ghost && (ghost.rows.length || ghost.cols.length)) {
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.beginPath();
      for (const r of ghost.rows) ctx.roundRect(L.bx, L.by + r * cell, L.size, cell, cell * 0.2);
      for (const col of ghost.cols) ctx.roundRect(L.bx + col * cell, L.by, cell, L.size, cell * 0.2);
      ctx.fill();
    }

    // the tiles; at the end of a run they turn grey from the top
    const greyRows = overAt >= 0 ? (time - overAt) / 0.07 : 0;
    for (let i = 0; i < N * N; i++) {
      const col = game.board[i];
      if (!col) continue;
      const x = i % N, y = (i / N) | 0, k = clamp01((time - popAt[i]) / POP);
      const s = cell * (k < 1 ? 1 + 0.16 * Math.sin(k * Math.PI) : 1);
      tileMid(ctx, y < greyRows ? 8 : col, L.bx + (x + 0.5) * cell, L.by + (y + 0.5) * cell, s);
    }
    if (ghost) {
      ctx.globalAlpha = 0.42;
      drawPiece(ctx, drag.shape, L.bx + ghost.x * cell, L.by + ghost.y * cell, cell, tile);
      ctx.globalAlpha = 1;
    }

    // cleared tiles shrink away with a white flash
    clears = clears.filter((q) => time < q.at + CLEAR);
    for (const q of clears) {
      const k = clamp01((time - q.at) / CLEAR), mx = L.bx + (q.x + 0.5) * cell, my = L.by + (q.y + 0.5) * cell;
      const s = cell * (k < 0.25 ? 1 + 0.5 * k : 1.125 * (1 - (k - 0.25) / 0.75));
      ctx.globalAlpha = 1 - k * k;
      tileMid(ctx, q.color, mx, my, s);
      if (k < 0.5) {
        ctx.globalAlpha = 0.75 * (1 - k * 2);
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.roundRect(mx - s * 0.45, my - s * 0.45, s * 0.9, s * 0.9, s * 0.2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // the tray
    for (let k = 0; k < 3; k++) {
      const s = game.tray[k];
      if (!s || (drag && drag.slot === k) || backs.some((b) => b.slot === k)) continue;
      const p = slotPos(k, s), d = clamp01((time - dealAt[k]) / DEAL);
      if (d <= 0) continue;
      const sc = d < 1 ? ease(d) * (1 + 0.12 * Math.sin(d * Math.PI)) : 1, tc = L.tcell * sc;
      ctx.globalAlpha = st.fits[k] ? 1 : 0.3;
      drawPiece(ctx, s, p.x + (s.w * (L.tcell - tc)) / 2, p.y + (s.h * (L.tcell - tc)) / 2, tc, tile);
    }
    ctx.globalAlpha = 1;

    // a piece let go off the board flies back to its slot
    backs = backs.filter((b) => time < b.at + BACK && game.tray[b.slot] === b.shape);
    for (const b of backs) {
      const k = ease(clamp01((time - b.at) / BACK)), to = slotPos(b.slot, b.shape), tc = cell + (L.tcell - cell) * k;
      drawPiece(ctx, b.shape, b.from.x + (to.x - b.from.x) * k, b.from.y + (to.y - b.from.y) * k, tc, tile);
    }

    // the first run: a faint copy of a piece travels from the tray to the board
    if (st.hint) {
      const s = st.hint.shape, from = slotPos(st.hint.slot, s), ph = (time % 2.2) / 2.2;
      const k = ease(clamp01((ph - 0.15) / 0.5)), tc = L.tcell + (cell - L.tcell) * k;
      const tx = L.bx + st.hint.x * cell, ty = L.by + st.hint.y * cell;
      ctx.globalAlpha = 0.5 * clamp01(ph / 0.1) * clamp01((1 - ph) / 0.2);
      drawPiece(ctx, s, from.x + (tx - from.x) * k, from.y + (ty - from.y) * k, tc, tile);
      ctx.globalAlpha = 1;
    }

    // the piece under the finger: it grows out of its slot and casts a shadow
    if (drag) {
      const s = drag.shape, k = ease(clamp01((time - drag.at) / GROW)), from = slotPos(drag.slot, s);
      const tc = L.tcell + (cell - L.tcell) * k, x = from.x + (drag.x - from.x) * k, y = from.y + (drag.y - from.y) * k;
      ctx.fillStyle = 'rgba(5,8,25,.3)';
      ctx.beginPath();
      for (const [cx, cy] of s.cells) ctx.roundRect(x + cx * tc + tc * 0.08, y + cy * tc + tc * 0.2, tc * 0.92, tc * 0.92, tc * 0.2);
      ctx.fill();
      drawPiece(ctx, s, x, y, tc, tile);
    }

    // the points float up from the piece
    floats = floats.filter((f) => time < f.at + FLOAT);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const f of floats) {
      const k = clamp01((time - f.at) / FLOAT);
      if (time < f.at) continue;
      const size = cell * (f.big ? 0.62 : 0.44) * (k < 0.15 ? 0.6 + (0.4 * k) / 0.15 : 1);
      ctx.font = `800 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      const x = Math.min(L.w - size, Math.max(size, f.x)), y = Math.max(size, f.y - cell * 0.9 * ease(k));
      ctx.lineWidth = size * 0.22; ctx.strokeStyle = 'rgba(12,16,40,.85)'; ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.big ? '#fff' : f.color; ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  return { L, layout, draw, drawHome, slotPos, slotAt, onPlace, onBack, onDeal, onOver, clear, busy, GROW };
}
