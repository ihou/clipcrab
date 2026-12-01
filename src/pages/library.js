/* ClipCrab · library – everything you kept, searchable, all local. */
(async () => {
  'use strict';
  const F = globalThis.__clipcrab;
  const t = F.t;
  const grid = document.getElementById('grid');
  const q = document.getElementById('q');
  const count = document.getElementById('count');

  document.documentElement.lang = F.lang === 'zh' ? 'zh-CN' : 'en';
  F.localize(document);
  document.title = 'ClipCrab · ' + t('lib.title');

  let items = await F.store.list();

  const fmt = (ms) => { try { return new Intl.DateTimeFormat(F.lang === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(ms)); } catch { return ''; } };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function card(m, i) {
    const c = el('article', 'clip');
    c.tabIndex = 0;
    c.style.animationDelay = Math.min(i, 12) * 30 + 'ms';
    if (m.lead && /^https:/.test(m.lead)) {
      const img = el('div', 'clip-img');
      const probe = new Image();
      probe.referrerPolicy = 'no-referrer';
      probe.onload = () => { img.style.backgroundImage = `url("${m.lead.replace(/["\\\n]/g, '')}")`; };
      probe.onerror = () => img.remove();
      probe.src = m.lead;
      c.appendChild(img);
    }
    const body = el('div', 'clip-body');
    const site = el('div', 'clip-site');
    if (m.favicon && /^https:/.test(m.favicon)) { const f = new Image(); f.referrerPolicy = 'no-referrer'; f.onerror = () => f.remove(); f.src = m.favicon; site.appendChild(f); }
    site.appendChild(el('span', '', m.siteName || ''));
    body.append(site, el('h2', 'clip-title', m.title || t('doc.untitled')), el('p', 'clip-excerpt', m.excerpt || ''));
    const meta = el('div', 'clip-meta');
    meta.appendChild(el('span', '', [fmt(m.savedAt), m.minutes ? t('unit.min', { n: m.minutes }) : '', m.byline].filter(Boolean).join(' · ')));
    const del = el('button', 'clip-del', t('lib.delete'));
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      await F.store.remove(m.id);
      items = items.filter((x) => x.id !== m.id);
      c.style.transition = 'opacity .2s, transform .2s';
      c.style.opacity = '0'; c.style.transform = 'scale(.96)';
      setTimeout(render, 200);
    });
    meta.appendChild(del);
    body.appendChild(meta);
    c.appendChild(body);
    const open = () => { location.href = chrome.runtime.getURL('src/reader/reader.html') + '?id=' + encodeURIComponent(m.id); };
    c.addEventListener('click', open);
    c.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    return c;
  }

  function render() {
    const needle = q.value.trim().toLowerCase();
    const list = needle ? items.filter((m) => [m.title, m.siteName, m.byline, m.excerpt, m.url].join('\n').toLowerCase().includes(needle)) : items;
    count.textContent = t('lib.count', { n: items.length });
    grid.replaceChildren();
    if (!list.length) {
      const empty = el('div', 'lib-empty');
      const crab = F.crab();
      F.crab.mood(crab, needle ? 'sad' : 'idle');           // nothing matches the search: it looked, and found nothing
      empty.append(crab, el('p', '', t(needle ? 'lib.none' : 'lib.empty')));
      grid.appendChild(empty);
      return;
    }
    list.forEach((m, i) => grid.appendChild(card(m, i)));
  }

  q.addEventListener('input', render);
  chrome.storage.onChanged.addListener(async (changes) => { if (changes['lib:index']) { items = await F.store.list(); render(); } });
  render();
})();
