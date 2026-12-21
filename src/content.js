// Runs on chess.com. Splits chess.com's big green "Game Review" buttons in
// two: chess.com's Game Review on the left, "Lichess Review" on the right. On
// pages of finished games that don't have a Game Review button, it shows a
// floating "Open in Lichess" button instead. Nothing is shown while a game is
// still being played.
//
// chess.com is a single-page app that re-renders often, so everything here is
// re-checked whenever the page changes.

(() => {
  // Keep in sync with GAME_PATTERNS in chesscom.js.
  const GAME_PATH = /\/game\/(live|daily)\/\d+|\/(live|daily)\/game\/\d+|\/game\/\d+(?:[/?#]|$)/;

  // chess.com's Game Review buttons are primary-style links to
  // /analysis/game/{live|daily}/{id}?tab=review (in the side panel and in the
  // game-over popup). Matching on the link keeps this working in every language.
  const REVIEW_SELECTOR = 'a[href*="tab=review"][data-variant="primary"]';
  const KNIGHT_SVG =
    '<text x="12" y="21.5" text-anchor="middle" font-size="27" fill="currentColor">♞</text>';

  const REVIEW_LABEL = 'Lichess Review';
  const REVIEW_BUSY_LABEL = 'Opening…';
  const FLOATING_LABEL = 'Open in Lichess';
  const BUSY_LABEL = 'Opening Lichess…';

  const splits = new Map(); // chess.com's button -> our two-button replacement
  let floating = null;
  let busy = false;

  // chrome.runtime.sendMessage throws, rather than rejecting, once the
  // extension has been reloaded under this page.
  async function sendToExtension(msg) {
    return chrome.runtime.sendMessage(msg);
  }

  async function exportGame(gameUrl, setBusy) {
    if (busy) return;
    busy = true;
    setBusy(true);
    try {
      const res = await sendToExtension({ type: 'c2l-export', url: gameUrl });
      if (!res) throw new Error('No response from the extension. Try reloading the page.');
      if (!res.ok) throw new Error(res.error);
      if (res.warning) toast(res.warning, 'warning');
    } catch (err) {
      const msg = /Extension context invalidated/.test(err.message)
        ? 'The extension was updated. Reload this page and try again.'
        : err.message;
      toast(msg, 'error');
    } finally {
      busy = false;
      setBusy(false);
    }
  }

  // --- Split replacement for chess.com's Game Review button ---
  //
  // chess.com's button stays in the page, hidden, so chess.com's own code
  // keeps working on it. After it we insert our own row of two copies of it,
  // which keep chess.com's exact styling: a chess.com half and a Lichess half.

  // The visible label is the last text node outside the icon.
  function findLabelNode(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.nodeValue.trim() && !n.parentElement.closest('svg') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
    });
    let last = null;
    while (walker.nextNode()) last = walker.currentNode;
    return last;
  }

  // Copies chess.com's button, with its label in an element of its own that
  // content.css can wrap onto two lines when half a button is too narrow.
  function copyButton(original) {
    const btn = original.cloneNode(true);
    btn.removeAttribute('data-c2l-replaced');
    const text = findLabelNode(btn);
    let label;
    if (text && text.parentElement !== btn) {
      label = text.parentElement; // the side panel wraps it in a span already
    } else {
      label = document.createElement('span');
      if (text) text.replaceWith(label);
      else btn.append(label);
    }
    label.classList.add('c2l-split-label');
    label.textContent = text ? text.nodeValue.trim() : '';
    return { btn, label };
  }

  // Left half: chess.com's Game Review, with chess.com's own label. It's a
  // plain link to the game's review page, the address chess.com's button links
  // to (cloneNode doesn't copy chess.com's click handlers). Cmd-click opens it
  // in a new tab as usual.
  function makeChessComHalf(original) {
    const { btn } = copyButton(original);
    btn.setAttribute('data-c2l-chesscom', '');
    return btn;
  }

  // Right half: Lichess Review. Copied from chess.com's button for the
  // styling; the link and icon are replaced and the click is ours.
  function makeLichessHalf(original) {
    const { btn, label } = copyButton(original);
    btn.removeAttribute('target');
    btn.setAttribute('href', '#');
    btn.setAttribute('aria-label', REVIEW_LABEL);
    btn.setAttribute('data-c2l-review', '');
    btn.title = 'Import this game into Lichess and open it for analysis';
    label.textContent = REVIEW_LABEL;

    const svg = btn.querySelector('svg');
    if (svg) {
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.innerHTML = KNIGHT_SVG;
    }

    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // The original links to this game's review page, so it names the game
      // even where the page URL doesn't.
      exportGame(original.href, (on) => {
        label.textContent = on ? REVIEW_BUSY_LABEL : REVIEW_LABEL;
        btn.setAttribute('aria-busy', String(on));
      });
    });
    return btn;
  }

  function makeSplit(original) {
    const split = document.createElement('div');
    split.className = 'c2l-split';
    split.append(makeChessComHalf(original), makeLichessHalf(original));
    return split;
  }

  function syncReviewButtons() {
    for (const original of document.querySelectorAll(REVIEW_SELECTOR)) {
      if (original.closest('.c2l-split')) continue; // our own chess.com half
      let split = splits.get(original);
      if (!split) {
        split = makeSplit(original);
        splits.set(original, split);
      }
      if (!original.hasAttribute('data-c2l-replaced')) original.setAttribute('data-c2l-replaced', '');
      if (original.nextSibling !== split) original.after(split);
    }
    for (const [original, split] of splits) {
      if (!original.isConnected) {
        split.remove();
        splits.delete(original);
      }
    }
  }

  // --- Floating button, for game pages without a Game Review button ---

  function createFloating() {
    const btn = document.createElement('button');
    btn.className = 'c2l-button';
    btn.type = 'button';
    btn.title = 'Import this game into Lichess and open it for analysis';
    btn.innerHTML = `<span class="c2l-icon" aria-hidden="true">♞</span><span class="c2l-label">${FLOATING_LABEL}</span>`;
    const label = btn.querySelector('.c2l-label');
    btn.addEventListener('click', () =>
      exportGame(location.href, (on) => {
        btn.disabled = on;
        label.textContent = on ? BUSY_LABEL : FLOATING_LABEL;
      }),
    );
    document.body.appendChild(btn);
    return btn;
  }

  // The floating button only appears once the game is over, so it's never on
  // screen while a game is being played. The background worker checks with
  // chess.com; we cache the answer per game and re-check unfinished games now
  // and then. If the check fails, the button stays hidden: an export would fail
  // the same way.
  const RECHECK_MS = 30000;
  const gameStatus = new Map(); // game id -> { finished, checkedAt }
  let statusPending = false;

  function gameFinished() {
    const id = (location.pathname.match(/\d{4,}/) || [location.pathname])[0];
    const known = gameStatus.get(id);
    if (known?.finished) return true;
    if (!statusPending && (!known || Date.now() - known.checkedAt > RECHECK_MS)) {
      statusPending = true;
      const record = (finished) => gameStatus.set(id, { finished, checkedAt: Date.now() });
      sendToExtension({ type: 'c2l-status', url: location.href })
        .then((res) => record(Boolean(res?.ok && res.finished)))
        .catch(() => record(false))
        .finally(() => {
          statusPending = false;
          sync();
        });
    }
    return false;
  }

  function syncFloating() {
    const onGame = GAME_PATH.test(location.pathname);
    const reviewShown = [...splits.values()].some((el) => el.isConnected && el.offsetParent !== null);
    const show = onGame && !reviewShown && gameFinished();
    if (show && !floating) floating = createFloating();
    if (floating) floating.hidden = !show;
  }

  // --- Toasts, for errors and warnings ---

  function toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `c2l-toast c2l-toast-${kind}`;
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('c2l-toast-out'), 6000);
    setTimeout(() => el.remove(), 6500);
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'c2l-toast') toast(msg.text, msg.kind);
  });

  // --- Keep up with chess.com's re-renders and in-app navigation ---

  function sync() {
    syncReviewButtons();
    syncFloating();
  }

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      sync();
    }, 150);
  }).observe(document.body, { childList: true, subtree: true });

  sync();
  setInterval(sync, 1000);
})();
