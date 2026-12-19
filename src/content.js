// Adds an "Open in Lichess" button to chess.com game pages.
// chess.com is a single-page app, so we watch for URL changes instead of
// relying on page loads.

(() => {
  // Keep in sync with GAME_PATTERNS in chesscom.js.
  const GAME_PATH = /\/game\/(live|daily)\/\d+|\/(live|daily)\/game\/\d+|\/game\/\d+(?:[/?#]|$)/;

  let button = null;
  let busy = false;
  let lastPath = null;

  function createButton() {
    const btn = document.createElement('button');
    btn.className = 'c2l-button';
    btn.type = 'button';
    btn.title = 'Import this game into Lichess and open it for analysis';
    btn.innerHTML = '<span class="c2l-icon" aria-hidden="true">♞</span><span class="c2l-label">Open in Lichess</span>';
    btn.addEventListener('click', onClick);
    document.body.appendChild(btn);
    return btn;
  }

  function setLabel(text) {
    button.querySelector('.c2l-label').textContent = text;
  }

  async function onClick() {
    if (busy) return;
    busy = true;
    button.disabled = true;
    setLabel('Sending to Lichess…');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'c2l-export', url: location.href });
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
      button.disabled = false;
      setLabel('Open in Lichess');
    }
  }

  function toast(text, kind = 'info') {
    const el = document.createElement('div');
    el.className = `c2l-toast c2l-toast-${kind}`;
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.classList.add('c2l-toast-out'), 6000);
    setTimeout(() => el.remove(), 6500);
  }

  function sync() {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    const onGame = GAME_PATH.test(location.pathname);
    if (onGame && !button) button = createButton();
    if (button) button.hidden = !onGame;
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'c2l-toast') toast(msg.text, msg.kind);
  });

  sync();
  setInterval(sync, 1000);
})();
