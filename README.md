# Chess.com → Lichess

A Chrome extension that opens the chess.com game you're looking at in Lichess for analysis.

On a finished chess.com game (for example `https://www.chess.com/game/190092509566`), the
big green **Game Review** button is split in two, both in the side panel and in the
game-over popup. The left half is chess.com's own **Game Review**, so you can still use
chess.com's review. The right half is **Lichess Review**. Click it, click the toolbar icon,
or press **Alt+Shift+L**. A new tab opens on Lichess with the game imported, oriented to your
side, with clock times. From there you can step through it with the local engine or click
**Request a computer analysis** for Lichess's full-game analysis.

On pages of finished games that have no Game Review button, an **Open in Lichess** button
appears in the bottom-right corner instead. Nothing appears while a game is still being
played.

![chess.com's Game Review button split into Game Review and Lichess Review](screenshots/open-in-lichess-1280x800.png)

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

The extension can't be used to analyze a game while it's still being played. Lichess Review
only appears where chess.com shows Game Review, which is after the game ends. Before showing
the floating button, the extension asks chess.com whether the game is over, and asks again
every 30 seconds while it isn't. Exports of unfinished games are refused, including from the
toolbar icon and the keyboard shortcut. Variants (Chess960, Crazyhouse, and so on) aren't
supported.

## Files

- `manifest.json`: Manifest V3 config.
- `src/background.js`: service worker. Handles the toolbar click and the in-page button.
- `src/chesscom.js`: URL parsing, fetching, TCN decoding, PGN building.
- `src/lichess.js`: Lichess import and the analysis-board fallback URL.
- `src/content.js`, `src/content.css`: the split Game Review / Lichess Review button, the fallback
  floating button, and toasts.
- `vendor/chess.js`: chess.js 1.4.0 (BSD-2-Clause, see `vendor/chess.js.LICENSE`).
- `screenshots/open-in-lichess-1280x800.png`: the Chrome Web Store screenshot.
- `screenshots/stage-screenshot.js`: console script that prepares a game page for that screenshot.

## Tests

Requires Node 18 or later. Nothing to install.

```bash
node --test test/
```

To see the PGN for a real game without sending it to Lichess:

```bash
node test/print-pgn.mjs https://www.chess.com/game/190092509566
```

## Regenerating the screenshot

`screenshots/open-in-lichess-1280x800.png` is the screenshot for the Chrome Web Store listing,
which requires exactly 1280×800. To make a new one:

1. Load the current version of the extension (after any change, click its reload icon in
   `chrome://extensions`). Open one of your finished games on chess.com and reload the page.
   The side panel should show **Game Review** and **Lichess Review** side by side.
2. Open DevTools (**Cmd+Option+I** on a Mac, **Ctrl+Shift+I** elsewhere) and turn on the
   device toolbar (**Cmd+Shift+M** or **Ctrl+Shift+M**). Set it to **Responsive** at
   **1280** × **800**. From the toolbar's **⋮** menu, add **device pixel ratio** and
   **device type**, then set the ratio to **1** and the type to **Desktop**. This keeps
   chess.com's desktop layout and makes the capture exactly 1280×800.
3. Paste the contents of [`screenshots/stage-screenshot.js`](screenshots/stage-screenshot.js)
   into the DevTools **Console** and press Enter. The first time, Chrome asks you to type
   `allow pasting` before it accepts pasted code. The script:
   - replaces both players' names with WhitePlayer and BlackPlayer everywhere on the page,
     including your own name in the sidebar
   - swaps the avatars for chess.com's default one and hides country flags and profile badges
   - closes the game-over popup and shows the final position, with the last moves in view
   - adds an orange ring and a "NEW" label to the Lichess Review half of the button

   It then prints a short report. Check that it found the Lichess Review button, that no real
   names are left, and that the viewport is 1280×800. It only changes the page in your tab:
   reload to undo it.
4. Open the Command Menu (**Cmd+Shift+P** or **Ctrl+Shift+P**), run **Capture screenshot**,
   and save the PNG as `screenshots/open-in-lichess-1280x800.png`.

Ratings, moves and clock times stay as they are, so pick a game you're happy to show. The
script depends on chess.com's class names; if a step stops working, update its selector in
the script.
