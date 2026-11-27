"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen; play deals three pieces; a piece dragged with the mouse lands where its shadow is, the score grows;
- a piece let go off the board flies back, nothing changes;
- a prepared row clears when its last cell is filled;
- the run goes on after a reload (the play button), and "start over" in the pause card deals a fresh one;
- the bot (?bot) plays a run to its end with no errors: the card shows the score, the record is kept;
- the board and the tray fit phones upright and on their side and a tablet, and a touch drag holds the piece above
  the finger.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/blocks/.
"""
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import Check, serve, shots, watch_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
OUT = shots(GAME)

# the middle of a tray slot, and the pointer position that puts the slot's piece at a board cell (mouse)
SLOT = '''(k) => { const s = __blocks.L.slots[k]; return [s.x + s.w / 2, s.y + s.h / 2]; }'''
AIM = '''([k, gx, gy]) => { const L = __blocks.L, s = __blocks.game.tray[k], c = L.cell;
  return [L.bx + gx * c + s.w * c / 2, L.by + gy * c + s.h * c + c * 0.35]; }'''
FREE = '''(k) => { const g = __blocks.game, s = g.tray[k];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (g.canPlace(s, x, y)) return [x, y]; return null; }'''
FILLED = '__blocks.game.board.reduce((a, v) => a + (v ? 1 : 0), 0)'


def drag(page, slot, gx, gy, shot=None):
    sx, sy = page.evaluate(SLOT, slot)
    tx, ty = page.evaluate(AIM, [slot, gx, gy])
    page.mouse.move(sx, sy)
    page.mouse.down()
    page.mouse.move((sx + tx) / 2, (sy + ty) / 2, steps=3)
    page.mouse.move(tx, ty, steps=3)
    page.wait_for_timeout(150)
    if shot:
        page.screenshot(path=str(OUT / shot))
    page.mouse.up()
    page.wait_for_timeout(120)


def main():
    c = Check('blocks: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors = watch_errors(page)
        page.goto(base + '/?lang=ru')
        page.wait_for_selector('#home:not([hidden])')
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / 'home.png'))
        page.click('#btnPlay')
        page.wait_for_function('__blocks.mode === "play"')
        page.wait_for_timeout(1000)
        page.screenshot(path=str(OUT / 'hint.png'))
        c.ok(page.evaluate('__blocks.game.tray.every(Boolean)') and page.evaluate(FILLED) == 0, 'play deals three pieces onto an empty board')

        n = page.evaluate('__blocks.game.tray[0].n')
        drag(page, 0, 2, 3, 'drag.png')
        c.ok(page.evaluate(FILLED) == n and page.evaluate('__blocks.game.score') == n and page.evaluate('__blocks.game.tray[0]') is None,
             f'a piece dragged to the board lands there: {n} cells, {n} points')
        c.ok(page.inner_text('#score') == str(n), 'the score is shown')

        sx, sy = page.evaluate(SLOT, 1)
        page.mouse.move(sx, sy)
        page.mouse.down()
        page.mouse.move(sx, sy - 30, steps=2)
        page.mouse.move(5, 300, steps=3)
        c.ok(page.evaluate('__blocks.drag && __blocks.drag.ghost') is None, 'no shadow off the board')
        page.mouse.up()
        page.wait_for_timeout(300)
        c.ok(page.evaluate(FILLED) == n and page.evaluate('!!__blocks.game.tray[1]'), 'let go off the board, the piece is back in the tray')

        # a row with one gap, and a single cell in the tray to fill it
        page.evaluate('''() => { const g = __blocks.game; g.board.fill(0); for (let x = 0; x < 7; x++) g.board[5 * 8 + x] = 1 + x % 7;
          g.board[2 * 8 + 3] = 4; }''')
        page.evaluate('''async () => { const { SHAPES } = await import('./core.js'); __blocks.game.tray[1] = SHAPES.find((s) => s.id === 'dot:0'); }''')
        score = page.evaluate('__blocks.game.score')
        drag(page, 1, 7, 5, 'clear-aim.png')
        page.wait_for_timeout(120)
        page.screenshot(path=str(OUT / 'clear.png'))
        c.ok(page.evaluate(FILLED) == 1 and page.evaluate('__blocks.game.score') == score + 11, 'the full row clears: 1 + 10 points, the cell outside it stays')
        page.wait_for_timeout(900)

        # the run survives a reload
        at = page.evaluate(FREE, 2)
        drag(page, 2, at[0], at[1])
        kept = page.evaluate('JSON.stringify(__blocks.game.toJSON())')
        page.reload()
        page.wait_for_selector('#home:not([hidden])')
        page.click('#btnPlay')
        page.wait_for_function('__blocks.mode === "play"')
        c.ok(page.evaluate('JSON.stringify(__blocks.game.toJSON())') == kept, 'after a reload the play button goes on with the same run')
        page.wait_for_timeout(500)
        page.click('#btnPause')
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / 'pause.png'))
        left = page.evaluate('__blocks.game.score')
        page.click('#btnAgain')
        page.wait_for_timeout(300)
        c.ok(page.evaluate('__blocks.game.moves') == 0 and page.evaluate(FILLED) == 0, 'start over deals a fresh run')
        best = page.evaluate('__blocks.progress.best')
        c.ok(best == left and left > score + 11, f'the run left behind is banked: best {best}')

        # the bot plays to the end
        page.goto(base + '/?bot&seed=2&lang=ru')
        page.wait_for_selector('#home:not([hidden])')
        page.click('#btnPlay')
        page.wait_for_timeout(2500)
        page.screenshot(path=str(OUT / 'bot.png'))
        page.wait_for_selector('#over:not([hidden])', timeout=60000)
        page.wait_for_timeout(900)
        page.screenshot(path=str(OUT / 'over.png'))
        s = page.evaluate('__blocks.game.score')
        c.ok(page.inner_text('#overScore') == str(s) and page.evaluate('__blocks.progress.best') >= s, f'the bot\'s run ends with the card: {s} points')
        page.click('#btnOverHome')
        c.ok(page.inner_text('#bestN') == str(page.evaluate('__blocks.progress.best')), 'the record is on the home screen')
        ctx.close()

        # other screens: everything inside the window, nothing under the top row
        for name, w, h in [('small', 320, 568), ('side', 844, 390), ('tablet', 1024, 768), ('tablet-up', 768, 1024), ('desk', 1440, 900)]:
            ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True)
            page = ctx.new_page()
            errors += watch_errors(page)
            page.goto(base + '/?seed=7&lang=ru')
            page.click('#btnPlay')
            page.wait_for_timeout(700)
            for k, (gx, gy) in enumerate([(0, 0), (4, 5)]):
                at = page.evaluate(FREE, k) if not page.evaluate(f'__blocks.game.canPlace(__blocks.game.tray[{k}], {gx}, {gy})') else [gx, gy]
                drag(page, k, at[0], at[1])
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / f'{name}.png'))
            box = page.evaluate('''() => { const L = __blocks.L, r = document.getElementById('hud').getBoundingClientRect();
              const xs = L.slots.flatMap((s) => [s.x, s.x + s.w]), ys = L.slots.flatMap((s) => [s.y, s.y + s.h]);
              return { l: Math.min(L.bx, ...xs), r: Math.max(L.bx + L.size, ...xs), t: L.by, b: Math.max(L.by + L.size, ...ys), hud: r.bottom, cell: L.cell }; }''')
            c.ok(box['l'] >= 0 and box['r'] <= w and box['b'] <= h and box['t'] >= box['hud'] and box['cell'] >= 24,
                 f'{name} {w}×{h}: the board and the tray fit (cell {box["cell"]} px)')
            c.ok(page.evaluate('__blocks.game.moves') == 2, f'{name}: pieces are placed with a drag')
            ctx.close()

        # a finger: the piece is held above it
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors += watch_errors(page)
        page.goto(base + '/?seed=7')
        page.click('#btnPlay')
        page.wait_for_timeout(600)
        cdp = ctx.new_cdp_session(page)
        sx, sy = page.evaluate(SLOT, 0)
        touch = lambda kind, x, y: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': x, 'y': y}]})
        touch('touchStart', sx, sy)
        for i in range(1, 6):
            touch('touchMove', sx, sy - i * 40)
        page.wait_for_timeout(200)
        d = page.evaluate('''() => { const d = __blocks.drag, L = __blocks.L; return d && { bottom: d.y + d.shape.h * L.cell, touch: d.touch, ghost: !!d.ghost, cell: L.cell }; }''')
        c.ok(d and d['touch'] and (sy - 200) - d['bottom'] >= d['cell'], 'under a finger the piece is a cell or more above it')
        page.screenshot(path=str(OUT / 'finger.png'))
        touch('touchEnd', 0, 0)
        page.wait_for_timeout(200)
        c.ok(page.evaluate('__blocks.game.moves') == (1 if d and d['ghost'] else 0), 'lifting the finger places the piece where its shadow was')
        ctx.close()
        c.ok(not errors, f'no errors in the console: {errors[:3]}')
    c.done()


main()
