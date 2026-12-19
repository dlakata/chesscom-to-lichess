// Run with: node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { parseGameUrl, decodeTcn, buildPgn } from '../src/chesscom.js';
import { analysisBoardUrl } from '../src/lichess.js';

const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
const idx = (sq) => sq.charCodeAt(0) - 97 + 8 * (Number(sq[1]) - 1);

// Inverse of decodeTcn, written independently from the decoder.
function encodeTcn(verboseMoves) {
  return verboseMoves
    .map(({ from, to, promotion }) => {
      if (!promotion) return TCN[idx(from)] + TCN[idx(to)];
      const dir = to.charCodeAt(0) - from.charCodeAt(0) + 1; // 0 left, 1 straight, 2 right
      return TCN[idx(from)] + TCN[64 + 3 * 'qnrbkp'.indexOf(promotion) + dir];
    })
    .join('');
}

// Small seeded PRNG so random games are reproducible.
function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function randomGame(seed, maxPlies = 200) {
  const rand = rng(seed);
  const chess = new Chess();
  for (let ply = 0; ply < maxPlies && !chess.isInsufficientMaterial(); ply++) {
    const moves = chess.moves({ verbose: true });
    if (!moves.length) break; // mate or stalemate
    // Always castle when possible, and favor pawn moves so games reach promotions.
    const castles = moves.filter((m) => m.isKingsideCastle() || m.isQueensideCastle());
    const pawnMoves = moves.filter((m) => m.piece === 'p');
    const pool = castles.length ? castles : pawnMoves.length && rand() < 0.4 ? pawnMoves : moves;
    chess.move(pool[Math.floor(rand() * pool.length)]);
  }
  return chess;
}

function fakeApiResponse(chess, extra = {}) {
  const history = chess.history({ verbose: true });
  return {
    type: 'live',
    id: '123',
    game: {
      isFinished: true,
      isLiveGame: true,
      type: 'chess',
      moveList: encodeTcn(history),
      moveTimestamps: history.map((_, i) => 3000 - i * 7).join(','),
      pgnHeaders: {
        Event: 'Live Chess',
        Site: 'Chess.com',
        Date: '2026.12.19',
        White: 'alice',
        Black: 'bob',
        Result: '*',
        TimeControl: '300',
        SetUp: '1',
        FEN: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      },
      ...extra,
    },
    players: { bottom: { color: 'black' }, top: { color: 'white' } },
  };
}

test('parseGameUrl recognizes chess.com game URLs', () => {
  const cases = {
    'https://www.chess.com/game/190092509566': { type: null, id: '190092509566' },
    'https://www.chess.com/game/190092509566?move=12': { type: null, id: '190092509566' },
    'https://www.chess.com/game/live/123456': { type: 'live', id: '123456' },
    'https://www.chess.com/game/daily/987': { type: 'daily', id: '987' },
    'https://www.chess.com/analysis/game/live/555?tab=review': { type: 'live', id: '555' },
    'https://www.chess.com/live/game/42': { type: 'live', id: '42' },
    'https://www.chess.com/daily/game/43': { type: 'daily', id: '43' },
    'https://www.chess.com/home': null,
    'https://www.chess.com/games/archive/someone': null,
    'https://lichess.org/game/123': null,
    'not a url': null,
    undefined: null,
  };
  for (const [url, expected] of Object.entries(cases)) {
    assert.deepEqual(parseGameUrl(url === 'undefined' ? undefined : url), expected, url);
  }
});

test('decodeTcn handles normal moves and promotions', () => {
  assert.deepEqual(decodeTcn('mC'), [{ from: 'e2', to: 'e4' }]);
  // White a7xb8=Q (capture right), black h2-h1=N (straight).
  assert.deepEqual(decodeTcn(TCN[idx('a7')] + TCN[66] + TCN[idx('h2')] + TCN[68]), [
    { from: 'a7', to: 'b8', promotion: 'q' },
    { from: 'h2', to: 'h1', promotion: 'n' },
  ]);
});

test('random games round-trip through TCN and PGN', () => {
  // chess.js is slow-ish, so this takes ~30s.
  let promotions = 0;
  let castles = 0;
  let enPassants = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const original = randomGame(seed);
    const history = original.history({ verbose: true });
    promotions += history.filter((m) => m.promotion).length;
    castles += history.filter((m) => m.isKingsideCastle() || m.isQueensideCastle()).length;
    enPassants += history.filter((m) => m.isEnPassant()).length;

    const { pgn, sanMoves, customFen } = buildPgn(fakeApiResponse(original));
    assert.equal(customFen, null);
    assert.deepEqual(sanMoves, original.history(), `seed ${seed}`);

    const reloaded = new Chess();
    reloaded.loadPgn(pgn);
    assert.deepEqual(reloaded.history(), original.history(), `seed ${seed} PGN reload`);
    assert.equal(reloaded.fen(), original.fen());
  }
  // Make sure the random games actually exercised the tricky cases.
  assert.ok(promotions > 10, `promotions: ${promotions}`);
  assert.ok(castles >= 30, `castles: ${castles}`);
  assert.ok(enPassants > 3, `en passants: ${enPassants}`);
});

test('PGN headers and clocks', () => {
  const chess = new Chess();
  ['e4', 'e5', 'Nf3'].forEach((m) => chess.move(m));
  const data = fakeApiResponse(chess);
  data.game.pgnHeaders.Black = 'bob "the rook"'; // chess.js can't parse this back, so it's only tested here
  const { pgn, orientation, gameUrl } = buildPgn(data);
  assert.equal(orientation, 'black');
  assert.equal(gameUrl, 'https://www.chess.com/game/live/123');
  assert.match(pgn, /^\[Event "Live Chess"\]\n\[Site "Chess.com"\]/);
  assert.match(pgn, /\[Black "bob \\"the rook\\""\]/);
  assert.match(pgn, /\[Link "https:\/\/www\.chess\.com\/game\/live\/123"\]/);
  assert.doesNotMatch(pgn, /\[FEN /, 'standard start FEN should be dropped');
  assert.doesNotMatch(pgn, /\[SetUp /);
  assert.match(pgn, /1\. e4 \{\[%clk 0:05:00\]\} 1\.\.\. e5 \{\[%clk 0:04:59\.3\]\} 2\. Nf3 \{\[%clk 0:04:58\.6\]\} \*\n$/);
});

test('daily games get no clock comments', () => {
  const chess = new Chess();
  chess.move('d4');
  const { pgn } = buildPgn(fakeApiResponse(chess, { isLiveGame: false }));
  assert.match(pgn, /\n\n1\. d4 \*\n$/);
});

test('custom start positions keep their FEN', () => {
  const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
  const chess = new Chess(fen);
  chess.move('a8=Q+');
  const data = fakeApiResponse(chess);
  data.game.pgnHeaders.FEN = fen;
  const { pgn, customFen } = buildPgn(data);
  assert.equal(customFen, fen);
  assert.match(pgn, /\[SetUp "1"\]\n\[FEN "4k3\/P7\/8\/8\/8\/8\/8\/4K3 w - - 0 1"\]/);
  assert.match(pgn, /1\. a8=Q\+/);
});

test('refuses unfinished and variant games', () => {
  const chess = new Chess();
  chess.move('e4');
  assert.throws(() => buildPgn(fakeApiResponse(chess, { isFinished: false })), /still in progress/);
  assert.throws(
    () => buildPgn(fakeApiResponse(chess, { type: 'chess960', typeName: 'Chess960' })),
    /Chess960 isn't supported/,
  );
});

test('analysisBoardUrl numbers moves', () => {
  assert.equal(analysisBoardUrl(['e4', 'c5', 'Nf3']), 'https://lichess.org/analysis/pgn/1.%20e4%20c5%202.%20Nf3');
});
