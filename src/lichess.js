// Sends a PGN to Lichess.

/**
 * Imports the PGN as a Lichess game (anonymous, no account needed) and returns
 * the game's URL. Imported games get the full analysis board, and you can
 * request a server-side computer analysis from there.
 */
export async function importToLichess(pgn, orientation = 'white') {
  // No host permission for lichess.org: this is a plain cross-origin request,
  // which works because Lichess's API answers with Access-Control-Allow-Origin: *.
  // Keep it a CORS "simple" request (form body, no custom headers) so there's no preflight.
  let res;
  try {
    res = await fetch('https://lichess.org/api/import', {
      method: 'POST',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ pgn }),
    });
  } catch {
    throw new Error('Lichess import failed (network error)');
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body.error ? `: ${typeof body.error === 'string' ? body.error : JSON.stringify(body.error)}` : '';
    } catch {
      /* not JSON */
    }
    const reason = res.status === 429 ? 'rate limited, try again in a minute' : `HTTP ${res.status}`;
    throw new Error(`Lichess import failed (${reason})${detail}`);
  }
  const { id, url } = await res.json();
  const base = url || `https://lichess.org/${id}`;
  return orientation === 'black' ? `${base}/black` : base;
}

/**
 * A URL that opens the moves on Lichess's analysis board without importing
 * anything. Used as a fallback when the import API refuses.
 */
export function analysisBoardUrl(sanMoves) {
  const movetext = sanMoves
    .map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san))
    .join(' ');
  return `https://lichess.org/analysis/pgn/${encodeURIComponent(movetext)}`;
}
