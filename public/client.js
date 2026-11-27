// The page: screens and input; the rules are in core.js, the drawing in view.js. The shell (window, canvas, sound,
// saving, updates, languages, settings) comes from kit/.
//
// A piece is taken from the tray with a finger and held above it, so the finger does not cover it; over the board
// its shadow shows where it would land (the nearest free place, within most of a cell). Let go there, it is placed;
// anywhere else it flies back. The run is saved after every move and goes on after the page is closed.
import { IN_HUB } from './lang.js';   // first: it puts the words into the page
import { initNav, toHub } from './hubnav.js';
import { VERSION } from './version.js';
import { t } from './kit/i18n.js';
import { initShell, makeCanvas, loop, view as win } from './kit/shell.js';
import { initAudio } from './kit/audio.js';
import { load, save, remove, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons } from './kit/icons.js';
import { $, on, langSheet, settingsSheet, anySheetOpen, versionLabel } from './kit/ui.js';
import { perfStrip } from './kit/perf.js';
import { Game, N } from './core.js';
import { createView } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  trophy: 'M19 5h-2V3H7v2H5a2 2 0 0 0-2 2v1c0 2.55 1.92 4.63 4.39 4.94A5 5 0 0 0 11 15.9V19H7v2h10v-2h-4v-3.1a5 5 0 0 0 3.61-2.96C19.08 12.63 21 10.55 21 8V7a2 2 0 0 0-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2z',
});
const SET_KEY = 'blocks.settings', SAVE_KEY = 'blocks.save', RUN_KEY = 'blocks.run';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0.4, haptic: true });
const progress = { best: 0, runs: 0, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);
const SNAP = 0.85;       // a free place this near (in cells) takes the piece
const OVER_CARD = 1.1;   // seconds from the last move to the card

// ---------- the game ----------
// home; play; pause; over: nothing fits, the card is coming or shown
let mode = 'home', game = null, time = 0, dirty = true, drag = null, best0 = 0, shownScore = -1, overAt = 0, bot = null, botAt = 0;
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;
if (query.has('bot')) import('./bot.js').then((m) => { bot = m.botMove; });
const saveRun = () => { if (game && !game.over && game.moves > 0) save(RUN_KEY, game.toJSON()); else remove(RUN_KEY); };

// ---------- screen ----------
let c = null;
const view = createView(), L = view.L;
function resize() {
  c = makeCanvas(document.body, c);
  view.layout(c, win);
  if (drag) drag = null;
  dirty = true;
}
initShell({ resize });

const perf = perfStrip();
function hud() {
  if (game.score !== shownScore) { shownScore = game.score; $('score').textContent = String(game.score); }
  const best = Math.max(best0, game.score);
  if ($('hudBest').textContent !== String(best)) $('hudBest').textContent = String(best);
}
// the first run: show the first move until it is made
function hint() {
  if (progress.runs > 0 || game.moves > 0 || drag || mode !== 'play') return null;
  const shape = game.tray[0];
  if (!shape) return null;
  return { slot: 0, shape, x: Math.floor((N - shape.w) / 2), y: Math.floor((N - shape.h) / 2) };
}
function moved(r) {
  view.onPlace(r, time);
  sfx.place();
  if (r.lines) sfx.clear(r);
  if (r.dealt) view.onDeal(time + 0.05);
  hud(); saveRun();
  if (r.over) { mode = 'over'; overAt = time; view.onOver(time + 0.35); sfx.over(); }
  dirty = true;
}
loop((dt, now) => {
  const t0 = performance.now();
  time += dt;
  if (bot && mode === 'play' && time >= botAt) {
    const m = bot(game);
    if (m) moved(game.place(m.slot, m.x, m.y));
    botAt = time + 0.25;
  }
  if (mode === 'over' && time - overAt > OVER_CARD && $('over').hidden) showOver();
  const h = mode === 'play' ? hint() : null;
  if (!(dirty || drag || h || perf || view.busy(time))) return;
  dirty = false;
  if (mode === 'home') view.drawHome(c);
  else view.draw(c, game, { time, drag, hint: h, fits: game.tray.map((s) => !!s && game.fits(s)) });
  if (perf) { perf.draw(c.ctx, c.W, c.H, c.dpr, 'v' + VERSION); perf.frame(now, performance.now() - t0); }
});

// ---------- input ----------
function moveDrag(e) {
  const s = drag.shape, cell = L.cell;
  // above the finger by more than a cell; a mouse pointer covers nothing, so only a little
  const lift = drag.touch ? Math.max(cell * 1.3, 58) : cell * 0.35;
  drag.x = e.clientX - (s.w * cell) / 2;
  drag.y = e.clientY - lift - s.h * cell;
  const fx = (drag.x - L.bx) / cell, fy = (drag.y - L.by) / cell;
  let best = null, bestD = SNAP;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const gx = Math.round(fx) + dx, gy = Math.round(fy) + dy;
    if (!game.canPlace(s, gx, gy)) continue;
    const d = Math.hypot(gx - fx, gy - fy);
    if (d < bestD) { bestD = d; best = { x: gx, y: gy }; }
  }
  if (best && drag.ghost && drag.ghost.x === best.x && drag.ghost.y === best.y) return;
  drag.ghost = best ? { ...best, ...game.linesWith(s, best.x, best.y) } : null;
}
document.addEventListener('pointerdown', (e) => {
  if (mode !== 'play' || drag || e.target !== c.cv || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const slot = view.slotAt(e.clientX, e.clientY);
  if (slot < 0 || !game.tray[slot]) return;
  drag = { id: e.pointerId, slot, shape: game.tray[slot], touch: e.pointerType !== 'mouse', at: time, x: 0, y: 0, ghost: null };
  moveDrag(e);
  sfx.pick();
});
document.addEventListener('pointermove', (e) => { if (drag && e.pointerId === drag.id) moveDrag(e); });
function drop(e, cancel) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null; dirty = true;
  if (!cancel && d.ghost && mode === 'play') { moved(game.place(d.slot, d.ghost.x, d.ghost.y)); return; }
  view.onBack(d.slot, d.shape, { x: d.x, y: d.y }, time);
  if (time - d.at > 0.12) sfx.back();
}
document.addEventListener('pointerup', (e) => drop(e, false));
document.addEventListener('pointercancel', (e) => drop(e, true));
document.addEventListener('keydown', (e) => {
  if (e.repeat || anySheetOpen()) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); }
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON') return;   // the button takes it
    if (mode === 'home') play(); else if (mode === 'over' && !$('over').hidden) startGame(); else if (mode === 'pause') resume();
  }
});

// ---------- screens ----------
const screens = ['home', 'pause', 'over'];
function show(id) { for (const s of screens) $(s).hidden = s !== id; $('hud').hidden = id === 'home'; dirty = true; }
function showHome() {
  mode = 'home'; drag = null;
  show('home');
  $('bestN').textContent = String(progress.best);
  updateHome();
}
function begin(g) {
  mode = 'play'; game = g; drag = null; best0 = progress.best; shownScore = -1; botAt = time + 0.6;
  view.clear(); view.onDeal(time);
  hud();
  show(null);
}
function startGame() { remove(RUN_KEY); begin(new Game(newSeed())); }
// the play button goes on with the run left on the table, if there is one
function play() {
  const kept = query.has('seed') ? null : Game.from(load(RUN_KEY, 1, null));
  if (kept && !kept.over) begin(kept); else startGame();
}
function bank() {   // the run's result goes into the save, once
  if (!game || game.banked || game.moves === 0) return false;
  game.banked = true;
  const record = game.score > progress.best;
  if (record) progress.best = game.score;
  progress.runs++;
  saveProgress();
  return record;
}
function showOver() {
  const first = progress.runs === 0, record = bank();
  remove(RUN_KEY);
  $('overScore').textContent = String(game.score);
  $('overBest').textContent = String(progress.best);
  $('over').classList.toggle('rec', record && !first);
  if (record && !first) sfx.record();
  show('over');
}
function pause() {
  if (mode !== 'play') return;
  mode = 'pause'; drag = null; show('pause');
}
function resume() { mode = 'play'; show(null); }
on('btnPlay', play);
on('btnPause', pause);
on('btnResume', resume);
on('btnHome', () => { saveRun(); showHome(); });   // the run stays on the table
on('btnAgain', () => { bank(); startGame(); });
on('btnOverAgain', startGame);
on('btnOverHome', showHome);
const langs = langSheet({ beforeReload: () => { saveProgress(); if (mode !== 'home') saveRun(); } });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap });
on('btnLang', () => langs.open());
$('btnHub').hidden = !IN_HUB;   // a button back to the hub when opened inside it
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
// the phone's "back": in a run — the pause, on the home screen — out to the hub (hubnav.js)
initNav({ inside: () => mode !== 'home', back: () => pause() });
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { dirty = true; return; }
  if (drag) { view.onBack(drag.slot, drag.shape, { x: drag.x, y: drag.y }, time); drag = null; }
});
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
showHome();
window.__blocks = { get mode() { return mode; }, get game() { return game; }, get drag() { return drag; }, progress, L, view };   // for the browser checks
