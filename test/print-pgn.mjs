// Prints the PGN the extension would send to Lichess, without sending it.
// Usage: node test/print-pgn.mjs https://www.chess.com/game/190092509566
import { parseGameUrl, fetchGame, buildPgn } from '../src/chesscom.js';

const url = process.argv[2];
const ref = parseGameUrl(url);
if (!ref) {
  console.error(`Not a chess.com game URL: ${url}`);
  process.exit(1);
}
// chess.com's edge blocks Node's default user agent.
const browserFetch = (u, opts) =>
  fetch(u, { ...opts, headers: { ...opts.headers, 'User-Agent': 'Mozilla/5.0 (Macintosh) Chrome/131.0' } });

const { pgn, orientation } = buildPgn(await fetchGame(ref, browserFetch));
console.log(pgn);
console.error(`(board orientation: ${orientation})`);
