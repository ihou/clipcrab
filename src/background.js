/*
 * ClipCrab · service worker
 * Stateless on purpose: every entry point (toolbar click, shortcut, context
 * menu) injects the clipper into the active tab on demand. No content script
 * runs on any page until the user asks – that is what `activeTab` buys us.
 */
const FILES = [
  'src/vendor/readability.js',
  'src/core/i18n.js',
  'src/core/crab.js',
  'src/core/store.js',
  'src/core/capture.js',
  'src/core/sanitize.js',
  'src/core/adapters.js',
  'src/core/extract.js',
  'src/content/clipper.js',
];
const WELCOME = chrome.runtime.getURL('src/pages/welcome.html');
const LIBRARY = chrome.runtime.getURL('src/pages/library.html');
const READER = chrome.runtime.getURL('src/reader/reader.html');

async function clip(tab, mode = 'auto') {
  if (!tab || tab.id == null) return;
  const url = tab.url || tab.pendingUrl || '';
  if (url.startsWith(WELCOME)) {                        // our own demo page clips itself
    chrome.runtime.sendMessage({ type: 'clipcrab:self', tabId: tab.id, mode }).catch(() => {});
    return;
  }
  try {
    let alive = false;
    try { alive = !!(await chrome.tabs.sendMessage(tab.id, { type: 'clipcrab:ping' })); } catch { alive = false; }
    if (!alive) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
    await chrome.tabs.sendMessage(tab.id, { type: mode === 'pick' ? 'clipcrab:pick' : 'clipcrab:toggle', mode });
  } catch (e) {
    // chrome:// pages, the Web Store, the PDF viewer … explain instead of failing silently
    console.debug('[ClipCrab] cannot clip', url, e);
    chrome.tabs.create({ url: WELCOME + '?blocked=1', index: tab.index + 1 });
  }
}

chrome.action.onClicked.addListener((tab) => clip(tab, 'auto'));

chrome.runtime.onInstalled.addListener(({ reason }) => {
  const m = (k) => chrome.i18n.getMessage(k);
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'page', title: m('menuPage'), contexts: ['page', 'frame', 'link', 'image'] });
    chrome.contextMenus.create({ id: 'selection', title: m('menuSelection'), contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'pick', title: m('menuPick'), contexts: ['page', 'frame', 'action'] });
    chrome.contextMenus.create({ id: 'library', title: m('menuLibrary'), contexts: ['action'] });
  });
  if (reason === 'install') chrome.tabs.create({ url: WELCOME });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'library') chrome.tabs.create({ url: LIBRARY });
  else if (info.menuItemId === 'selection') clip(tab, 'selection');
  else if (info.menuItemId === 'pick') clip(tab, 'pick');
  else clip(tab, 'full');
});

/** Some image hosts only answer requests that carry the article's own Referer. */
async function fixReferer(tabId, pageUrl) {
  const origin = new URL(pageUrl).origin + '/';
  const id = 1000 + (tabId % 100000);
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [id],
    addRules: [{
      id,
      priority: 1,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set', value: origin }] },
      condition: { tabIds: [tabId], initiatorDomains: [chrome.runtime.id], resourceTypes: ['image'] },
    }],
  });
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!msg || typeof msg.type !== 'string') return undefined;
  switch (msg.type) {
    case 'clipcrab:open-reader':
      if (typeof msg.id === 'string' && /^[\w-]{4,40}$/.test(msg.id)) chrome.tabs.create({ url: `${READER}?id=${msg.id}`, index: sender.tab ? sender.tab.index + 1 : undefined });
      break;
    case 'clipcrab:open-library':
      chrome.tabs.create({ url: LIBRARY, index: sender.tab ? sender.tab.index + 1 : undefined });
      break;
    case 'clipcrab:referer':
      if (sender.tab && typeof msg.url === 'string' && chrome.declarativeNetRequest) { fixReferer(sender.tab.id, msg.url).then(() => respond({ ok: true }), () => respond({ ok: false })); return true; }
      break;
    default:
  }
  return undefined;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (!chrome.declarativeNetRequest) return;                 // a build without the image fix has no rules to drop
  chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [1000 + (tabId % 100000)] }).catch(() => {});
});

// Clips in transit that were never opened don't need to live forever.
chrome.runtime.onStartup.addListener(async () => {
  const all = await chrome.storage.local.get(null);
  const dead = Object.keys(all).filter((k) => k.startsWith('clip:') && Date.now() - ((all[k] && all[k].capturedAt) || 0) > 864e5);
  if (dead.length) chrome.storage.local.remove(dead);
});
