# Blocks (blocks-game)

Fit the blocks, clear the lines: no ads, works offline.

A block puzzle for the family: an 8 × 8 board and a tray of three pieces. A piece is dragged onto the board as it
is (no turning); a full row or column clears. When the tray is empty three new pieces come. The run ends when none of
the pieces left fits. No timer. The deal is fair: the three pieces can always be placed, all of them, in some order —
a run is lost by one's own moves. Points: one per cell, 10/30/60/100 for one to four lines in a move, times the streak
of clearing moves (three moves without a line end it). The run is saved after every move and goes on after the page
is closed.

## Layout

- `public/` — the game, served as it is (no build step):
  - `core.js` — the rules, with no browser: the pieces, placing and clearing, the score, the fair deal from a seeded
    generator, saving a run;
  - `view.js` — the layout and the drawing (a frame is drawn only when something changed); `sounds.js` — sounds;
    `client.js` — screens and the drag;
  - `bot.js` — a player for the tests and for `?bot` in the browser (`?seed=N` fixes the run); `lang.js` and
    `lang/<code>.js` — the game's words in 13 languages;
  - `version.js`, `sw.js` — the version and the offline cache (`tools/release.mjs` writes both);
  - `kit/` — the shell from [game-kit](https://github.com/zxibizz/game-kit): screen and canvas, sound, saving,
    updates, languages, settings. **Not edited here**: change it in game-kit and run `tools/kit-sync.mjs`.
- `server/` — Node 22 without dependencies: static files and `/healthz`.
- `test/` — `node --test test/*.test.js`: `core.test.js` (the rules, the deal, the bot), `kit.test.js` comes from
  game-kit.
- `e2e/play.py` — the game in Chromium (`pwpy e2e/play.py`), screenshots in `~/tmp/e2e/blocks/`.
- `tools/icons.py` — draws the icons with the game's own tiles.

## Develop

```sh
npm start                      # http://localhost:8080
node --test test/*.test.js
node tools/release.mjs --assets   # after adding or removing a file in public/
```

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```

The tag builds `ghcr.io/zxibizz/blocks-game:X.Y.Z` (GitHub Actions, after the tests).

## game-kit

`kit.lock.json` records the version of game-kit and the hashes of its files. To move to another version:

```sh
node tools/kit-sync.mjs ../game-kit --ref vX.Y.Z
node --test test/*.test.js && node tools/release.mjs <next version>
```
