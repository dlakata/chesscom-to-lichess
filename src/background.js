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

// The in-page button.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type !== 'c2l-export' || !sender.tab) return false;
  run(sender.tab, msg.url, { fromToolbar: false }).then(sendResponse);
  return true; // async response
});
