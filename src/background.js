import { parseGameUrl, fetchGame, buildPgn } from './chesscom.js';
import { importToLichess, analysisBoardUrl } from './lichess.js';

async function exportGame(pageUrl) {
  const ref = parseGameUrl(pageUrl);
  if (!ref) throw new Error('Open a chess.com game page first.');

  const { pgn, sanMoves, customFen, orientation } = buildPgn(await fetchGame(ref));

  try {
    return { url: await importToLichess(pgn, orientation) };
  } catch (err) {
    // The analysis-board URL only carries moves from the standard start.
    if (customFen) throw err;
    return { url: analysisBoardUrl(sanMoves), warning: `${err.message}. Opened on the analysis board instead.` };
  }
}

async function run(tab, pageUrl, { fromToolbar }) {
  setBadge(tab.id, '…', 'Sending to Lichess…');
  try {
    const result = await exportGame(pageUrl);
    await chrome.tabs.create({ url: result.url, index: tab.index + 1, openerTabId: tab.id });
    setBadge(tab.id, '', 'Open this game in Lichess');
    if (fromToolbar && result.warning) notifyTab(tab.id, result.warning, 'warning');
    return { ok: true, ...result };
  } catch (err) {
    const message = err instanceof TypeError ? `Network error: ${err.message}` : err.message;
    setBadge(tab.id, '!', message);
    if (fromToolbar) notifyTab(tab.id, message, 'error');
    return { ok: false, error: message };
  }
}

function setBadge(tabId, text, title) {
  chrome.action.setBadgeText({ tabId, text }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: text === '!' ? '#c33' : '#555' }).catch(() => {});
  chrome.action.setTitle({ tabId, title }).catch(() => {});
}

// Shows a toast via the content script, if it's running in that tab.
function notifyTab(tabId, text, kind) {
  chrome.tabs.sendMessage(tabId, { type: 'c2l-toast', text, kind }).catch(() => {});
}

// Toolbar icon (and its keyboard shortcut).
chrome.action.onClicked.addListener((tab) => {
  run(tab, tab.url, { fromToolbar: true });
});

// Whether the game at this URL is over. The content script only shows its
// floating button for finished games, so it's never offered mid-game.
async function gameStatus(pageUrl) {
  const ref = parseGameUrl(pageUrl);
  if (!ref) return { ok: false, error: 'Not a chess.com game page.' };
  try {
    const { game } = await fetchGame(ref);
    return { ok: true, finished: Boolean(game.isFinished) };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Messages from the content script.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!sender.tab) return false;
  if (msg?.type === 'c2l-export') {
    run(sender.tab, msg.url, { fromToolbar: false }).then(sendResponse);
    return true; // async response
  }
  if (msg?.type === 'c2l-status') {
    gameStatus(msg.url).then(sendResponse);
    return true;
  }
  return false;
});
