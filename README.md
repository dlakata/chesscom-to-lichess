# Chess.com → Lichess

A Chrome extension that opens the chess.com game you're looking at in Lichess for analysis.

On a finished chess.com game (for example `https://www.chess.com/game/190092509566`), the
big green **Game Review** button becomes **Lichess Review**, both in the side panel and in
the game-over popup. Click it, click the toolbar icon, or press **Alt+Shift+L**. A new tab
opens on Lichess with the game imported, oriented to your side, with clock times. From there
you can step through it with the local engine or click **Request a computer analysis** for
Lichess's full-game analysis.

On game pages that have no Game Review button, an **Open in Lichess** button appears in the
bottom-right corner instead. While the extension is on, chess.com's own Game Review button is
hidden.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder.
4. Reload any chess.com tabs that were already open.

After editing the code, click the reload icon on the extension's card in `chrome://extensions`.

## How it works

1. Gets the game ID from the URL. These forms work: `/game/{id}`, `/game/live/{id}`,
   `/game/daily/{id}`, `/analysis/game/live/{id}`, and the older `/live/game/{id}`.
2. Fetches `https://www.chess.com/callback/{live|daily}/game/{id}`, the same JSON the
   chess.com page loads. Moves come back in chess.com's compact TCN encoding.
3. Decodes the moves and replays them with [chess.js](https://github.com/jhlywa/chess.js)
   (bundled in `vendor/`) to build a standard PGN with chess.com's headers, a `Link` tag back
   to the game, and `[%clk]` clock comments for live games.
4. Posts the PGN to Lichess's [import API](https://lichess.org/api#tag/Games/operation/gameImport)
   anonymously (no Lichess account or token needed) and opens the imported game.
   If the import fails (Lichess allows about 100 anonymous imports an hour), it opens the
   moves on `lichess.org/analysis` instead, which imports nothing.

Unfinished games are refused, so the extension can't be used to analyze a game while it's
still being played. Variants (Chess960, Crazyhouse, and so on) aren't supported.

## Files

- `manifest.json`: Manifest V3 config.
- `src/background.js`: service worker. Handles the toolbar click and the in-page button.
- `src/chesscom.js`: URL parsing, fetching, TCN decoding, PGN building.
- `src/lichess.js`: Lichess import and the analysis-board fallback URL.
- `src/content.js`, `src/content.css`: the Lichess Review button, the fallback floating button, and toasts.
- `vendor/chess.js`: chess.js 1.4.0 (BSD-2-Clause, see `vendor/chess.js.LICENSE`).

## Tests

Requires Node 18 or later. Nothing to install.

```bash
node --test test/
```

To see the PGN for a real game without sending it to Lichess:

```bash
node test/print-pgn.mjs https://www.chess.com/game/190092509566
```
