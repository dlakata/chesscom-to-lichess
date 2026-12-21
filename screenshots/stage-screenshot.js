// Stages a chess.com game page for the Chrome Web Store screenshot.
//
// Paste this into the DevTools console on a finished chess.com game page, with
// the current version of the extension loaded. It only changes the page in
// this tab: reload to undo. See "Regenerating the screenshot" in the README.
//
// It relies on chess.com's class names, which can change. If a step stops
// working, inspect the element and update its selector here.

(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NOAVATAR = 'https://www.chess.com/bundles/web/images/noavatar_l.gif';

  // Remember the real names, so pasting the script again still hides them
  // (by then the title only shows the aliases).
  let names = window.__c2lStageNames;
  if (!names) {
    // The tab title reads "Chess: <white> vs <black> - <game id> - Chess.com".
    const players = document.title.match(/^Chess: (.+?) vs (.+?) - /);
    if (!players) throw new Error('Open a chess.com game page first.');
    const [, white, black] = players;
    names = [
      [white, 'WhitePlayer'],
      [black, 'BlackPlayer'],
    ];
    // The logged-in user's name shows in the left sidebar too.
    const profile = document.querySelector('a.sidebar-link[href*="/member/"]');
    const me = profile && decodeURIComponent(profile.href.split('/member/')[1] || '');
    if (me && ![white, black].some((n) => n.toLowerCase() === me.toLowerCase())) names.push([me, 'You']);
    window.__c2lStageNames = names;
  }
  const replacements = names.map(([name, alias]) => [new RegExp(escapeRe(name), 'gi'), alias]);

  // Hide flags and profile badges; style the highlight ring and the "NEW" label.
  document.getElementById('c2l-stage-style')?.remove();
  const style = document.createElement('style');
  style.id = 'c2l-stage-style';
  style.textContent = `
    .cc-country-flag-component, .flair-rpc-component { display: none !important; }
    [data-c2l-review].c2l-highlight {
      box-shadow: 0 0 0 3px #fff, 0 0 0 7px #ffb02e, 0 10px 28px rgba(0, 0, 0, 0.5) !important;
    }
    #c2l-callout {
      position: fixed; z-index: 2147483002; display: flex; align-items: center; gap: 8px;
      white-space: nowrap; padding: 8px 14px; border-radius: 10px;
      background: #ffb02e; color: #1d1b18; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
      font: 600 14px/1.35 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }
    #c2l-callout b {
      padding: 2px 6px; border-radius: 4px; background: #1d1b18; color: #ffb02e;
      font-size: 10px; letter-spacing: 0.08em;
    }
    #c2l-callout::after {
      content: ''; position: absolute; left: var(--arrow-x, 50%); margin-left: -10px; bottom: -9px;
      border-left: 10px solid transparent; border-right: 10px solid transparent;
      border-top: 10px solid #ffb02e;
    }`;
  document.head.append(style);

  document.getElementById('c2l-callout')?.remove();
  const callout = document.createElement('div');
  callout.id = 'c2l-callout';
  callout.innerHTML = '<b>NEW</b>Opens this game in Lichess analysis';
  callout.hidden = true;
  document.body.append(callout);

  // chess.com re-renders constantly, so re-apply everything every 250ms.
  const stage = () => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (/^(SCRIPT|STYLE)$/.test(node.parentElement.tagName)) continue;
      let text = node.nodeValue;
      for (const [re, alias] of replacements) text = text.replace(re, alias);
      if (text !== node.nodeValue) node.nodeValue = text;
    }
    for (const img of document.querySelectorAll('img.cc-avatar-img')) {
      if (img.getAttribute('src') !== NOAVATAR) {
        img.removeAttribute('srcset');
        img.setAttribute('src', NOAVATAR);
        img.alt = 'Avatar';
      }
    }
    for (const [re, alias] of replacements) document.title = document.title.replace(re, alias);
    document.title = document.title.replace(/ - \d{6,} - /, ' - ');

    // Ring the side-panel "Lichess Review" button and pin the label above it,
    // kept inside the window with its arrow over the button.
    const button = [...document.querySelectorAll('[data-c2l-review]')].find(
      (b) => !b.closest('[class*="modal"]') && b.offsetParent !== null,
    );
    callout.hidden = !button;
    if (button) {
      button.classList.add('c2l-highlight');
      const b = button.getBoundingClientRect();
      const c = callout.getBoundingClientRect();
      const center = b.left + b.width / 2;
      const left = Math.max(12, Math.min(center - c.width / 2, innerWidth - c.width - 12));
      callout.style.left = `${Math.round(left)}px`;
      callout.style.setProperty('--arrow-x', `${Math.round(center - left)}px`);
      callout.style.top = `${Math.round(b.top - c.height - 16)}px`;
    }
  };
  clearInterval(window.__c2lStage);
  stage();
  window.__c2lStage = setInterval(stage, 250);

  // Close the game-over popup, then show the final position with the last
  // moves in view.
  document.querySelector('.game-over-modal-header-close')?.click();
  await sleep(600);
  const plies = document.querySelectorAll('.main-line-ply');
  const last = plies[plies.length - 1];
  if (last) {
    (last.querySelector('span') || last).click();
    await sleep(600);
    let scroller = last.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) {
      scroller = scroller.parentElement;
    }
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }
  stage();

  const leftover = names.filter(([name]) => new RegExp(escapeRe(name), 'i').test(document.body.innerText));
  console.log(
    [
      `Staged: ${names.map(([name, alias]) => `${name} → ${alias}`).join(', ')}.`,
      callout.hidden
        ? 'WARNING: no "Lichess Review" button found. Is the current extension version loaded? Reload the page after updating it.'
        : 'Lichess Review button highlighted.',
      leftover.length ? `WARNING: still visible: ${leftover.map(([n]) => n).join(', ')}` : 'No real names left in the page text.',
      `Viewport: ${innerWidth}×${innerHeight} (want 1280×800).`,
    ].join('\n'),
  );
})();
