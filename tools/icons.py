"""Draws the game's icons with the game's own tiles (view.js): pwpy tools/icons.py [game-kit checkout]

Three pieces fitted into a 3 × 3 square on the game's background, full bleed (the icons are maskable: the picture
keeps inside the middle 80 %, which every launcher shape keeps). Writes public/icons/*.png.
"""
import base64
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
JS = '''async ([size, inner]) => {
  const { paintTile, COLORS } = await import('./view.js');
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#2c3566'); bg.addColorStop(1, '#161b38');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
  const rows = [[1, 1, 3], [6, 1, 3], [6, 6, 4]], u = Math.round((size * inner) / 3), o = Math.round((size - 3 * u) / 2);
  rows.forEach((row, y) => row.forEach((col, x) => {
    ctx.setTransform(1, 0, 0, 1, o + x * u, o + y * u);
    paintTile(ctx, u, COLORS[col]);
  }));
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.62), ('icon-192.png', 192, 0.62), ('apple-touch-icon.png', 180, 0.7), ('favicon-64.png', 64, 0.9)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)
