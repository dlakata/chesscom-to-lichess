// Fetches a game from chess.com and turns it into a PGN.
//
// chess.com's game pages load their data from an internal JSON endpoint,
// /callback/{live|daily}/game/{id}. The moves come back in chess.com's compact
// "TCN" encoding (two characters per move: from-square and to-square), so we
// replay them with chess.js to get proper SAN for the PGN.

import { Chess, DEFAULT_POSITION } from '../vendor/chess.js';

// Keep in sync with GAME_PATH in content.js.
const GAME_PATTERNS = [
  /\/game\/(live|daily)\/(\d+)/, // /game/live/123, /analysis/game/live/123
  /\/(live|daily)\/game\/(\d+)/, // legacy /live/game/123
  /\/game\/(\d+)(?:[/?#]|$)/, // /game/123 (live or daily, we have to probe)
];

/** Returns {type, id} for a chess.com game URL, or null. type may be null. */
export function parseGameUrl(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/(^|\.)chess\.com$/.test(parsed.hostname)) return null;
  for (const re of GAME_PATTERNS) {
    const m = parsed.pathname.match(re);
    if (m) return m.length === 3 ? { type: m[1], id: m[2] } : { type: null, id: m[1] };
  }
  return null;
}

/** Fetches the raw game JSON. Probes live then daily when the type is unknown. */
export async function fetchGame({ type, id }, fetchImpl = fetch) {
  for (const t of type ? [type] : ['live', 'daily']) {
    const res = await fetchImpl(`https://www.chess.com/callback/${t}/game/${id}`, {
      credentials: 'include', // so chess.com knows which side is "you"
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`chess.com returned HTTP ${res.status} for game ${id}.`);
    const data = await res.json();
    if (data && data.game) return { ...data, type: t, id };
  }
  throw new Error(`Couldn't find game ${id} on chess.com.`);
}

const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const square = (i) => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1);

/** Decodes chess.com TCN into [{from, to, promotion?}]. */
export function decodeTcn(tcn) {
  const moves = [];
  for (let i = 0; i < tcn.length; i += 2) {
    const from = TCN.indexOf(tcn[i]);
    let to = TCN.indexOf(tcn[i + 1]);
    if (from < 0 || from > 63 || to < 0) {
      throw new Error(`Unrecognized move encoding "${tcn.slice(i, i + 2)}" (variant game?).`);
    }
    const move = { from: square(from) };
    if (to > 63) {
      // Promotion: the piece and the direction (capture left / push / capture right)
      // are packed into the to-character.
      move.promotion = 'qnrbkp'[Math.floor((to - 64) / 3)];
      to = from + (from < 16 ? -8 : 8) + ((to - 64) % 3) - 1;
    }
    move.to = square(to);
    moves.push(move);
  }
  return moves;
}

// chess.com clocks are in tenths of a second.
function formatClock(tenths) {
  const t = tenths % 10;
  const total = Math.floor(tenths / 10);
  const h = Math.floor(total / 3600);
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}${t ? `.${t}` : ''}`;
}

const sameStartPosition = (a, b) => a.split(' ').slice(0, 4).join(' ') === b.split(' ').slice(0, 4).join(' ');
const escapeTag = (v) => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function applyMove(chess, move, ply) {
  try {
    return chess.move(move);
  } catch {
    // Some encodings castle as "king takes own rook"; translate to e1g1-style.
    const piece = chess.get(move.from);
    const target = chess.get(move.to);
    if (piece && piece.type === 'k' && target && target.type === 'r' && target.color === piece.color) {
      const file = move.to[0] > move.from[0] ? 'g' : 'c';
      try {
        return chess.move({ from: move.from, to: file + move.from[1] });
      } catch {
        /* fall through */
      }
    }
    const n = Math.floor(ply / 2) + 1;
    throw new Error(`Couldn't replay move ${n}${ply % 2 ? '...' : '.'} ${move.from}-${move.to}.`);
  }
}

/**
 * Builds a PGN from fetchGame()'s result.
 * Returns {pgn, sanMoves, customFen, orientation, gameUrl}.
 */
export function buildPgn(data) {
  const { game, players, type, id } = data;

  if (!game.isFinished) {
    throw new Error("This game is still in progress. Export it once it's over.");
  }
  if (game.type && game.type !== 'chess') {
    throw new Error(`${game.typeName || game.type} isn't supported, only standard chess.`);
  }

  const gameUrl = `https://www.chess.com/game/${type}/${id}`;
  const headers = { ...(game.pgnHeaders || {}) };
  const fen = headers.FEN || game.initialSetup || DEFAULT_POSITION;
  const customFen = sameStartPosition(fen, DEFAULT_POSITION) ? null : fen;
  if (!customFen) {
    // Lichess treats a FEN tag as "from position"; leave it out for normal games.
    delete headers.FEN;
    delete headers.SetUp;
  } else {
    headers.SetUp = '1';
    headers.FEN = fen;
  }
  headers.Link = gameUrl;

  const moves = decodeTcn(game.moveList || '');
  const clocks =
    game.isLiveGame && game.moveTimestamps ? game.moveTimestamps.split(',').map(Number) : [];

  const chess = new Chess(customFen || DEFAULT_POSITION);
  const sanMoves = [];
  const tokens = [];
  let needsNumber = true; // black's move needs "N..." at the start or after a comment
  moves.forEach((move, ply) => {
    const white = chess.turn() === 'w';
    const number = chess.moveNumber();
    const { san } = applyMove(chess, move, ply);
    sanMoves.push(san);
    // Keep the move number glued to its move so line wrapping never splits them.
    if (white) tokens.push(`${number}. ${san}`);
    else tokens.push(needsNumber ? `${number}... ${san}` : san);
    needsNumber = false;
    if (Number.isFinite(clocks[ply])) {
      tokens.push(`{[%clk ${formatClock(clocks[ply])}]}`);
      needsNumber = true;
    }
  });

  const result = headers.Result || '*';
  tokens.push(result);

  // Seven Tag Roster first, then everything else in chess.com's order.
  const roster = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
  const keys = [...roster.filter((k) => k in headers), ...Object.keys(headers).filter((k) => !roster.includes(k))];
  const tagLines = keys.map((k) => `[${k} "${escapeTag(headers[k])}"]`);

  const pgn = `${tagLines.join('\n')}\n\n${wrap(tokens)}\n`;

  // players.bottom is whoever chess.com shows at the bottom of the board, which is
  // the logged-in user when they played the game.
  const orientation = players && players.bottom && players.bottom.color === 'black' ? 'black' : 'white';

  return { pgn, sanMoves, customFen, orientation, gameUrl };
}

function wrap(tokens, width = 80) {
  const lines = [];
  let line = '';
  for (const tok of tokens) {
    if (line && line.length + 1 + tok.length > width) {
      lines.push(line);
      line = tok;
    } else {
      line = line ? `${line} ${tok}` : tok;
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}
