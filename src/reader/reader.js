/*
 * ClipCrab · studio
 * Renders a clip on a true-to-size sheet, lets the reader tune typography,
 * prune blocks, and hands the result to the browser's print engine.
 */
(async () => {
  'use strict';
  const F = globalThis.__clipcrab;
  const t = F.t;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const params = new URLSearchParams(location.search);
  const embedded = window.parent !== window;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const MOD = isMac ? '⌘' : 'Ctrl ';
  const MM = 96 / 25.4;                                        // CSS px per millimetre

  const PAPERS = { a4: { w: 210, h: 297 }, letter: { w: 215.9, h: 279.4 }, a5: { w: 148, h: 210 }, long: { w: 210, h: 0 } };
  const MARGINS = { narrow: [13, 13, 14], normal: [20, 19, 21], wide: [26, 29, 27] };
  const THEMES = [
    { id: 'paper', bg: '#fbf8f1', fg: '#27241f', accent: '#a53a28', font: 'Georgia, "Songti SC", serif' },
    { id: 'clean', bg: '#ffffff', fg: '#1d1d1f', accent: '#0b63d6', font: '-apple-system, "PingFang SC", sans-serif' },
    { id: 'magazine', bg: '#ffffff', fg: '#161616', accent: '#d42f1c', font: '"Songti SC", Georgia, serif' },
    { id: 'academic', bg: '#ffffff', fg: '#111111', accent: '#1b3f7a', font: '"Times New Roman", "Songti SC", serif' },
    { id: 'night', bg: '#17181b', fg: '#dcd9d2', accent: '#e9b24d', font: '-apple-system, "PingFang SC", sans-serif' },
  ];

  const el = {
    stage: $('#stage'), sheet: $('#sheet'), doc: $('#doc'), content: $('#content'), title: $('#doc-title'),
    dek: $('#doc-dek'), meta: $('#doc-meta'), site: $('#doc-site'), favicon: $('#doc-favicon'), toc: $('#doc-toc'),
    notes: $('#doc-notes'), foot: $('#doc-foot'), panel: $('#panel'), tools: $('#tools'), tip: $('#tip'), toast: $('#toast'),
    menu: $('#menu'), save: $('#btn-save'), saveLabel: $('#save-label'), saveFill: $('#save-fill'), pageStyle: $('#page-style'),
    barTitle: $('#bar-title'), barSub: $('#bar-sub'), undo: $('#btn-undo'), chip: $('#chip-mode'),
  };

  let clip = null;
  let settings = { ...F.store.DEFAULTS };
  let scale = 1;
  let editing = false;
  let busy = false;
  let hot = null;
  const undoStack = [];

  const mascot = F.crab();                                   // lives in the bar; pinches when you cut something
  $('#mark').appendChild(mascot);

  const post = (type, extra) => { if (embedded) parent.postMessage({ __clipcrab: 1, type, ...extra }, '*'); };
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ───────────────────────────── rendering ─────────────────────────────

  function fmtDate(v) {
    if (!v) return '';
    const d = new Date(v);
    if (isNaN(d)) return String(v);
    try { return new Intl.DateTimeFormat(F.lang === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' }).format(d); } catch { return d.toDateString(); }
  }

  function shortUrl(u) {
    try {
      const x = new URL(u);
      let p = decodeURI(x.pathname).replace(/\/$/, '');
      if (p.length > 34) p = p.slice(0, 32) + '…';
      return x.hostname.replace(/^www\./, '') + p;
    } catch { return u; }
  }

  function renderClip() {
    const parsed = new DOMParser().parseFromString(`<div id="r">${clip.html || ''}</div>`, 'text/html');
    const clean = F.sanitize(parsed.getElementById('r'), {});     // defence in depth: never trust stored HTML
    el.content.replaceChildren(...Array.from(clean.childNodes).map((n) => document.adoptNode(n)));

    for (const img of $$('img', el.content)) prepImage(img);
    for (const a of $$('a[href]', el.content)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }

    el.doc.lang = clip.lang || (clip.cjk ? 'zh' : '');
    el.title.textContent = clip.title || t('doc.untitled');
    el.title.contentEditable = 'plaintext-only';
    el.site.textContent = clip.siteName || '';
    if (clip.favicon) { el.favicon.src = clip.favicon; el.favicon.onerror = () => el.favicon.classList.add('is-broken'); } else el.favicon.classList.add('is-broken');
    el.dek.hidden = !clip.dek;
    el.dek.textContent = clip.dek || '';

    const bits = [];
    if (clip.byline) bits.push(`<b>${esc(clip.byline)}</b>`);
    if (clip.published) bits.push(`<span>${esc(fmtDate(clip.published))}</span>`);
    if (clip.stats && clip.stats.count > 150) bits.push(`<span>${esc(t('unit.min', { n: clip.stats.minutes }))}</span>`);
    const web = /^https?:\/\//i.test(clip.url || '');
    if (web) bits.push(`<a href="${esc(clip.url)}" target="_blank" rel="noopener noreferrer">${esc(shortUrl(clip.url))}</a>`);
    el.meta.innerHTML = bits.join('');
    const clipped = esc(t('doc.clipped', { d: fmtDate(clip.capturedAt || Date.now()) }));
    el.foot.innerHTML = web ? `${esc(t('doc.source'))} <a href="${esc(clip.url)}" target="_blank" rel="noopener noreferrer">${esc(clip.url)}</a> · ${clipped}` : clipped;

    syncTitle();
    refreshDerived();

    if (clip.mode === 'selection' || clip.mode === 'picked') {
      el.chip.hidden = !embedded;
      el.chip.textContent = t('chip.' + clip.mode);
    }
  }

  let broken = 0, brokenTimer = 0;
  function prepImage(img) {
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.loading = 'eager';
    const mark = () => {
      if (img.naturalWidth && img.naturalHeight / img.naturalWidth > 2.3) img.classList.add('is-tall');
      schedulePageInfo();
    };
    if (img.complete && img.naturalWidth) mark();
    img.addEventListener('load', () => { img.classList.remove('is-broken'); const f = img.closest('figure'); if (f) f.classList.remove('is-broken'); mark(); });
    img.addEventListener('error', () => {
      if (img.dataset.retried !== '1' && /^https?:/.test(img.src)) {     // some hosts want a referrer, others forbid it
        img.dataset.retried = '1';
        img.referrerPolicy = 'origin';
        const src = img.src; img.removeAttribute('src'); img.src = src;
        return;
      }
      img.classList.add('is-broken');
      const f = img.closest('figure');
      if (f && $$('img', f).every((i) => i.classList.contains('is-broken'))) f.classList.add('is-broken');
      broken++;
      clearTimeout(brokenTimer);
      brokenTimer = setTimeout(offerImageFix, 1200);
      schedulePageInfo();
    });
  }

  // Hotlink-protected images: the site only serves them to its own pages. With the user's consent the
  // background adds a rule that sends the article's origin as Referer for images requested by this tab.
  let fixTried = false;
  const canFix = () => !!(chrome.permissions && chrome.declarativeNetRequest) && /^https?:/.test(clip.url || '');
  function syncFixItem() {
    const item = $('#act-fix-img');
    if (item) item.hidden = !(canFix() && $$('img.is-broken', el.content).length);
  }
  async function fixImages() {
    const ok = await new Promise((res) => { try { chrome.permissions.request({ origins: ['<all_urls>'] }, (g) => res(!!g)); } catch { res(false); } });
    if (!ok) return;
    await new Promise((res) => chrome.runtime.sendMessage({ type: 'clipcrab:referer', url: clip.url }, () => res()));
    fixTried = true;
    broken = 0;
    const list = $$('img.is-broken', el.content);
    let pending = list.length, good = 0;
    const done = () => { if (--pending > 0) return; syncFixItem(); toast(good ? t('toast.fixed') : t('toast.fixFail'), good ? { ok: true } : { timeout: 6000 }); };
    for (const img of list) {
      img.dataset.retried = '1';
      img.addEventListener('load', () => { good++; done(); }, { once: true });
      img.addEventListener('error', done, { once: true });
      const src = img.src;
      img.removeAttribute('src');
      img.src = src;
    }
    if (!list.length) syncFixItem();
  }
  function offerImageFix() {
    syncFixItem();
    if (!broken || fixTried || !canFix()) return;
    toast(t('toast.broken', { n: broken }), { timeout: 15000, action: { label: t('toast.fix'), fn: fixImages } });
  }

  /** TOC, link notes – everything computed from the body. */
  function refreshDerived() {
    const heads = $$('h2, h3, h4', el.content).filter((h) => h.textContent.trim());
    const tocSwitch = $('input[data-key="toc"]');
    if (tocSwitch) tocSwitch.closest('.switch').classList.toggle('is-locked', heads.length < 2);
    if (heads.length >= 2) {
      const min = Math.min(...heads.map((h) => +h.localName[1]));
      el.toc.innerHTML = `<h2>${esc(t('doc.toc'))}</h2><ol>` + heads.map((h, i) => { h.id = 'sec-' + (i + 1); return `<li class="l${+h.localName[1] - min + 2}"><a href="#${h.id}">${esc(h.textContent.trim())}</a></li>`; }).join('') + '</ol>';
      el.toc.hidden = false;
    } else el.toc.hidden = true;

    $$('sup.note-ref', el.content).forEach((s) => s.remove());
    const urls = [];
    for (const a of $$('a[href]', el.content)) {
      const href = a.getAttribute('href');
      if (!/^https?:/.test(href) || a.closest('[data-k="card"], figcaption')) continue;
      const text = a.textContent.trim();
      if (!text || text.replace(/…$/, '').length > 12 && href.includes(text.replace(/^https?:\/\//, '').replace(/…$/, '').slice(0, 24))) continue;  // the URL is already printed
      let n = urls.indexOf(href);
      if (n < 0) { urls.push(href); n = urls.length - 1; }
      const sup = document.createElement('sup');
      sup.className = 'note-ref';
      sup.textContent = `[${n + 1}]`;
      a.after(sup);
    }
    const notesSwitch = $('input[data-key="notes"]');
    if (notesSwitch) notesSwitch.closest('.switch').classList.toggle('is-locked', !urls.length);
    el.notes.hidden = !urls.length;
    el.notes.innerHTML = urls.length ? `<h2>${esc(t('doc.notes'))}</h2><ol>${urls.map((u) => `<li>${esc(u)}</li>`).join('')}</ol>` : '';
    schedulePageInfo();
  }

  function fileTitle() {
    const s = (el.title.textContent || clip.title || 'ClipCrab').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
    return (s.length > 96 ? s.slice(0, 96).trim() : s) || 'ClipCrab';
  }

  function syncTitle() {
    const title = el.title.textContent.trim() || t('doc.untitled');
    el.barTitle.textContent = title;
    document.title = fileTitle();
  }

  // ───────────────────────────── settings → CSS ─────────────────────────────

  function margins() {
    const m = MARGINS[settings.margin] || MARGINS.normal;
    const k = settings.paper === 'a5' ? 0.72 : 1;
    return { top: +(m[0] * k).toFixed(1), x: +(m[1] * k).toFixed(1), bottom: +(m[2] * k).toFixed(1) };
  }

  function applySettings({ animate = true } = {}) {
    const run = () => {
      const paper = PAPERS[settings.paper] || PAPERS.a4;
      const m = margins();
      const keepBg = settings.theme === 'night' ? true : settings.keepBg;
      root.dataset.theme = settings.theme;
      root.dataset.font = settings.font;
      root.dataset.img = settings.img;
      root.dataset.paper = settings.paper;
      root.classList.toggle('no-meta', !settings.meta);
      root.classList.toggle('has-toc', !!settings.toc);
      root.classList.toggle('has-notes', !!settings.notes);
      root.classList.toggle('justify', !!settings.justify);
      root.classList.toggle('keep-bg', keepBg);
      root.style.setProperty('--fs', settings.size + 'px');
      root.style.setProperty('--lh', String(settings.leading));
      root.style.setProperty('--page-w', paper.w + 'mm');
      root.style.setProperty('--page-h', (paper.h || 100000) + 'mm');
      root.style.setProperty('--m-top', m.top + 'mm');
      root.style.setProperty('--m-x', m.x + 'mm');
      root.style.setProperty('--m-bottom', m.bottom + 'mm');
      syncPanel();
      fit();
      schedulePageInfo();
    };
    if (animate === 'theme' && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(run);
    else run();
  }

  function set(key, value, how) {
    if (settings[key] === value) return;
    settings[key] = value;
    applySettings({ animate: how || true });
    clearTimeout(set.timer);
    set.timer = setTimeout(() => F.store.saveSettings(settings), 250);
  }

  /** Keep the sheet at true size when it fits; shrink it when the window is narrow. */
  function fit() {
    const paper = PAPERS[settings.paper] || PAPERS.a4;
    const sheetW = paper.w * MM;
    const panelW = 292 + 36;
    const dock = window.innerWidth >= sheetW + panelW * 2 - 180 && window.innerWidth >= 1120;
    if (fit.dock !== dock) {
      fit.dock = dock;
      root.classList.toggle('panel-docked', dock);
      if (fit.auto !== false) togglePanel(dock, true);
    }
    const avail = window.innerWidth - (root.classList.contains('panel-docked') ? panelW : 0) - 32;
    scale = Math.min(1, Math.max(0.35, avail / sheetW));
    el.sheet.style.zoom = scale < 0.999 ? String(scale) : '';
    placeTools();
  }

  let infoTimer = 0;
  function schedulePageInfo() { clearTimeout(infoTimer); infoTimer = setTimeout(pageInfo, 120); }

  function docHeightPx() { return el.doc.getBoundingClientRect().height / (scale || 1); }

  function pageInfo() {
    if (!clip) return;
    const paper = PAPERS[settings.paper] || PAPERS.a4;
    const m = margins();
    let pages = '';
    if (settings.paper === 'long') pages = t('unit.longPage');
    else {
      const inner = (paper.h - m.top - m.bottom) * MM;
      pages = t('unit.pages', { n: Math.max(1, Math.ceil((docHeightPx() / inner) * 1.03 - 0.02)) });
    }
    const text = el.content.textContent || '';
    const stats = F.textStats(text);
    const imgs = $$('img:not(.is-broken):not([data-size="inline"])', el.content).length;
    const bits = [];
    bits.push(esc(t('kind.' + (clip.weak ? 'fallback' : clip.kind || 'article'), { n: clip.count || 0 })));
    bits.push(esc(t('unit.words', { n: F.fmtNum(stats.count) })));
    if (imgs && settings.img !== 'none') bits.push(esc(t('unit.images', { n: imgs })));
    bits.push(`<b>${esc(pages)}</b>`);
    el.barSub.innerHTML = bits.join('<i>·</i>');
  }

  function cssString(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\n\r\f]/g, ' ') + '"'; }

  function clipText(s, max) {
    let w = 0, out = '';
    for (const ch of s) { w += /[\u2e80-\uffff]/.test(ch) ? 2 : 1; if (w > max) return out.trim() + '…'; out += ch; }
    return out;
  }

  /** The @page rule: size, margins, running header, page numbers, paper colour. */
  function writePageStyle() {
    const paper = PAPERS[settings.paper] || PAPERS.a4;
    const m = margins();
    const keepBg = root.classList.contains('keep-bg');
    const bg = keepBg ? getComputedStyle(root).getPropertyValue('--bg').trim() : '';
    const ink = keepBg && settings.theme === 'night' ? '#77736c' : '#9a9a9a';
    const box = `font-family: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 8pt; color: ${ink};`;
    let size, boxes, first = '';
    if (settings.paper === 'long') {
      // One continuous page. PDF caps a page at 200in, so very long pieces are split evenly.
      const total = docHeightPx() / MM + m.top + m.bottom + 3;
      const parts = Math.ceil(total / 5000);
      size = `${paper.w}mm ${Math.ceil(parts > 1 ? (docHeightPx() / MM) / parts + m.top + m.bottom + 12 : total)}mm`;
      boxes = `@top-center { content: " "; } @bottom-center { content: " "; }`;
    } else {
      size = `${paper.w}mm ${paper.h}mm`;
      // Our own margin boxes also switch off Chrome's default header/footer on that edge.
      if (settings.pageNo) {
        const title = clipText(el.title.textContent.trim(), paper.w > 160 ? 62 : 40);
        const site = clipText(clip.siteName || '', 24);
        boxes = `@top-left { content: ${cssString(title)}; ${box} } @top-right { content: ${cssString(site)}; ${box} } @bottom-center { content: counter(page) " / " counter(pages); ${box} }`;
        first = `@page :first { @top-left { content: " "; } @top-right { content: " "; } }`;
      } else boxes = `@top-center { content: " "; } @bottom-center { content: " "; }`;
    }
    el.pageStyle.textContent = `@page { size: ${size}; margin: ${m.top}mm ${m.x}mm ${m.bottom}mm; ${bg ? `background: ${bg};` : ''} ${boxes} }\n${first}`;
  }

  // ───────────────────────────── panel ─────────────────────────────

  function buildPanel() {
    $('#themes').innerHTML = THEMES.map((th, i) => `
      <button class="theme" role="radio" data-theme="${th.id}" data-tip-raw="${esc(t('theme.' + th.id))} · ${i + 1}">
        <span class="theme-chip" style="background:${th.bg};color:${th.fg};font-family:${esc(th.font)};--c-accent:${th.accent}">${F.lang === 'zh' ? '文' : 'Aa'}</span>
        <span class="theme-name">${esc(t('theme.' + th.id))}</span>
      </button>`).join('');
    for (const seg of $$('.seg')) {
      const thumb = document.createElement('span');
      thumb.className = 'seg-thumb';
      seg.prepend(thumb);
      for (const b of $$('button', seg)) b.setAttribute('role', 'radio');
    }
  }

  function syncPanel() {
    for (const b of $$('.theme')) b.setAttribute('aria-checked', String(b.dataset.theme === settings.theme));
    for (const seg of $$('.seg')) {
      const key = seg.dataset.key;
      let on = null;
      for (const b of $$('button', seg)) { const hit = b.dataset.v === String(settings[key]); b.setAttribute('aria-checked', String(hit)); if (hit) on = b; }
      const thumb = $('.seg-thumb', seg);
      if (on && on.offsetWidth) { thumb.style.width = on.offsetWidth + 'px'; thumb.style.transform = `translateX(${on.offsetLeft}px)`; thumb.style.opacity = '1'; }
      else if (!on) thumb.style.opacity = '0';
    }
    const size = $('#rng-size'), lead = $('#rng-leading');
    size.value = settings.size; lead.value = settings.leading;
    $('#out-size').textContent = String(settings.size).replace(/\.0$/, '');
    $('#out-leading').textContent = Number(settings.leading).toFixed(2);
    for (const r of [size, lead]) r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
    for (const c of $$('.switch input')) {
      const key = c.dataset.key;
      const locked = key === 'keepBg' && settings.theme === 'night';
      c.checked = locked ? true : !!settings[key];
      if (key === 'keepBg') c.closest('.switch').classList.toggle('is-locked', locked);
    }
    $('#seg-margin').style.opacity = '1';
  }

  function togglePanel(open, auto) {
    if (open === undefined) open = !root.classList.contains('panel-open');
    if (!auto) fit.auto = false;
    root.classList.toggle('panel-open', open);
    $('#btn-panel').setAttribute('aria-pressed', String(open));
    if (open) requestAnimationFrame(syncPanel);
  }

  // ───────────────────────────── block tools ─────────────────────────────

  const isGroup = (n) => n && n.nodeType === 1 && n.matches('[data-k="post"]') && n.parentElement === el.content;

  function blockOf(target) {
    let n = target && target.nodeType === 3 ? target.parentElement : target;
    if (!n || n === el.content || !el.content.contains(n)) return null;
    while (n.parentElement !== el.content && !isGroup(n.parentElement)) n = n.parentElement;
    if (isGroup(n) && n.children.length === 1) return n;
    return isGroup(n) ? null : n;
  }

  function allBlocks() {
    const out = [];
    for (const c of el.content.children) { if (isGroup(c)) out.push(...c.children); else out.push(c); }
    return out;
  }

  function setHot(b) {
    if (hot === b) return;
    if (hot) hot.classList.remove('is-target');
    hot = b;
    if (hot) hot.classList.add('is-target');
    placeTools();
  }

  // The tools sit in the left margin, and for a short block they reach above it. Heading for them, the pointer
  // usually cuts across a neighbouring block; that neighbour must not steal the tools on the way (the "menu aim"
  // triangle: last spot over the hot block → the two right corners of the tools).
  let aim = null;
  function aimingAtTools(e) {
    if (!hot || !aim || el.tools.hidden || performance.now() - aim.t > 900 || e.clientX >= aim.x) return false;
    const tr = el.tools.getBoundingClientRect();
    const side = (px, py, qx, qy, rx, ry) => (px - rx) * (qy - ry) - (qx - rx) * (py - ry);
    const x = e.clientX, y = e.clientY, bx = tr.right, by = tr.top - 16, cy = tr.bottom + 16;
    const d1 = side(x, y, aim.x, aim.y, bx, by), d2 = side(x, y, bx, by, bx, cy), d3 = side(x, y, bx, cy, aim.x, aim.y);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }

  function placeTools() {
    if (!hot || editing || !hot.isConnected) { el.tools.hidden = true; return; }
    const r = hot.getBoundingClientRect();
    const sr = el.sheet.getBoundingClientRect();
    if (r.bottom < 70 || r.top > window.innerHeight - 20) { el.tools.hidden = true; return; }
    el.tools.hidden = false;
    const solo = hot === el.dek;                              // the standfirst has no "above" or "below"
    $('#tool-above').hidden = $('#tool-below').hidden = solo;
    const gutter = margins().x * MM * scale;
    const w = 36, h = solo ? 36 : 96;
    el.tools.style.left = Math.max(6, sr.left + Math.max(2, (gutter - w) / 2)) + 'px';
    el.tools.style.top = Math.min(Math.max(r.top - 4, 84), Math.max(84, Math.min(window.innerHeight - h - 10, r.bottom - h))) + 'px';
  }

  function doomed(kind) {
    if (!hot) return [];
    if (kind === 'del') return [hot];
    const list = allBlocks();
    const i = list.indexOf(hot);
    if (i < 0) return [hot];
    return kind === 'above' ? list.slice(0, i) : list.slice(i + 1);
  }

  function previewDoom(kind) {
    $$('.is-doomed', el.sheet).forEach((n) => n.classList.remove('is-doomed'));
    if (kind) for (const n of doomed(kind)) n.classList.add('is-doomed');
  }

  async function removeBlocks(nodes) {
    nodes = nodes.filter((n) => n && n.isConnected);
    if (!nodes.length) return;
    setHot(null);
    previewDoom(null);
    F.crab.snip(mascot);
    const animate = nodes.length <= 14;
    if (animate) { nodes.forEach((n) => n.classList.add('is-leaving')); await sleep(230); }
    const record = [];
    const take = (n) => { if (!n.isConnected) return; record.push({ node: n, parent: n.parentNode, next: n.nextSibling }); n.remove(); n.classList.remove('is-leaving', 'is-doomed', 'is-target'); };
    nodes.forEach(take);
    // tidy what the removal leaves behind: empty groups, orphaned rules
    for (const g of $$('[data-k="post"]', el.content)) if (!g.children.length) take(g);
    for (const hr of $$('hr', el.content)) {
      const p = hr.previousElementSibling, nx = hr.nextElementSibling;
      if (!p || !nx || p.localName === 'hr') take(hr);
    }
    undoStack.push(record);
    el.undo.disabled = false;
    refreshDerived();
    toast(t('toast.removed', { n: nodes.length }), { action: { label: `${t('toast.undo')}  ${MOD}Z`, fn: undo } });
  }

  function undo() {
    const record = undoStack.pop();
    if (!record) return;
    for (const r of record.reverse()) {
      if (r.next && r.next.parentNode === r.parent) r.parent.insertBefore(r.node, r.next); else r.parent.appendChild(r.node);
      r.node.classList.add('is-back');
      setTimeout(() => r.node.classList.remove('is-back'), 600);
    }
    el.undo.disabled = !undoStack.length;
    const first = record[record.length - 1].node;
    if (first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    hideToast();
    refreshDerived();
  }

  function setEditing(on) {
    if (editing === on) return;
    editing = on;
    root.classList.toggle('is-editing', on);
    $('#btn-edit').setAttribute('aria-pressed', String(on));
    el.content.contentEditable = on ? 'true' : 'false';
    el.content.spellcheck = false;
    setHot(null);
    if (on) { el.content.focus({ preventScroll: true }); toast(t('toast.editOn'), { timeout: 3200 }); }
    else { if (document.activeElement === el.content) el.content.blur(); for (const img of $$('img', el.content)) if (!img.referrerPolicy) prepImage(img); refreshDerived(); }
  }

  // ───────────────────────────── export ─────────────────────────────

  function exportMeta() {
    return { title: el.title.textContent.trim(), byline: clip.byline, site: clip.siteName, date: clip.published ? fmtDate(clip.published) : '', url: clip.url };
  }

  /** The body as it currently stands (after edits), without studio decorations. */
  function currentHtml() {
    const c = el.content.cloneNode(true);
    $$('sup.note-ref', c).forEach((n) => n.remove());
    return F.sanitize(c, {}).innerHTML;
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    toast(t('toast.copied'), { ok: true });
  }

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(t('toast.saved', { f: name }), { ok: true });
  }

  function saveMarkdown() {
    if (!clip) return;
    download(fileTitle() + '.md', F.toMarkdown(el.content, exportMeta()), 'text/markdown;charset=utf-8');
    keepInLibrary();
  }

  async function exportHtml() {
    let css = '';
    try { css = await (await fetch('doc.css')).text(); } catch { css = ''; }
    const cls = Array.from(root.classList).filter((c) => /^(no-meta|has-toc|has-notes|justify|keep-bg)$/.test(c)).join(' ');
    const vars = ['--fs', '--lh', '--page-w', '--page-h', '--m-top', '--m-x', '--m-bottom'].map((v) => `${v}:${root.style.getPropertyValue(v)}`).join(';');
    const body = el.doc.cloneNode(true);
    $$('[contenteditable]', body).forEach((n) => n.removeAttribute('contenteditable'));
    $$('.is-target, .is-doomed', body).forEach((n) => n.classList.remove('is-target', 'is-doomed'));
    writePageStyle();
    return `<!doctype html>
<html lang="${esc(root.lang)}" data-theme="${esc(settings.theme)}" data-font="${esc(settings.font)}" data-img="${esc(settings.img)}" class="${cls}" style="${esc(vars)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${esc(el.title.textContent.trim())}</title>
<style>
${css}
html { background: color-mix(in srgb, var(--bg) 88%, #000); }
body { margin: 0; padding: 32px 12px; }
.sheet { margin: 0 auto; max-width: 100%; box-shadow: 0 10px 40px rgba(0,0,0,.14); }
@media (max-width: 720px) { body { padding: 0; } .sheet { padding: 28px 20px; } }
${el.pageStyle.textContent}
</style>
</head>
<body><div class="sheet">${body.outerHTML}</div></body>
</html>
`;
  }

  async function keepInLibrary() {
    try {
      const stats = F.textStats(el.content.textContent || '');
      await F.store.save({ ...clip, title: el.title.textContent.trim() || clip.title, dek: el.dek.isConnected ? clip.dek : '', html: currentHtml(), excerpt: F.excerptOf(el.content), stats: { ...clip.stats, ...stats } });
    } catch (e) { console.debug('[ClipCrab] library save failed', e); }
  }

  async function ensureImages(onProgress) {
    if (settings.img === 'none') return;
    const imgs = $$('img', el.doc).filter((i) => !i.classList.contains('is-broken') && i.getAttribute('src'));
    const pending = imgs.filter((i) => !i.complete);
    if (!pending.length) return;
    let done = imgs.length - pending.length;
    onProgress(done, imgs.length);
    await Promise.race([
      Promise.all(pending.map((i) => new Promise((res) => {
        const fin = () => { done++; onProgress(done, imgs.length); res(); };
        i.addEventListener('load', fin, { once: true });
        i.addEventListener('error', () => setTimeout(fin, i.dataset.retried === '1' ? 0 : 2500), { once: true });
      }))),
      sleep(20000),
    ]);
    await Promise.all(imgs.filter((i) => i.complete && i.naturalWidth && i.decode).map((i) => i.decode().catch(() => {})));
  }

  function showGuide() {
    return new Promise((res) => {
      const g = $('#guide');
      g.hidden = false;
      const go = () => { g.hidden = true; $('#guide-go').removeEventListener('click', go); res(); };
      $('#guide-go').addEventListener('click', go);
      $('#guide-go').focus();
    });
  }

  async function savePdf() {
    if (busy || !clip) return;
    busy = true;
    setEditing(false);
    setHot(null);
    closeMenu();
    hideToast();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    el.save.classList.remove('is-done');
    el.save.classList.add('is-busy');
    F.crab.mood(mascot, 'busy');
    el.saveLabel.textContent = t('save.preparing');
    try {
      await ensureImages((a, b) => { el.saveLabel.textContent = t('save.images', { a, b }); el.saveFill.style.width = (a / b) * 100 + '%'; });
      el.saveFill.style.width = '100%';
      if (!(await F.store.flag('printed'))) { await showGuide(); F.store.flag('printed', true); }
      el.sheet.style.zoom = '';                                // measure at true size
      const keep = scale; scale = 1;
      await frame();
      writePageStyle();
      scale = keep;
      syncTitle();
      await hostTitle(document.title);                         // the tab's title is what Chrome offers as the file name
      keepInLibrary();
      await frame(); await frame();
      window.print();                                          // Chrome returns once the dialog is dismissed
    } finally {
      setTimeout(afterPrint, 60);
    }
  }

  let titleAck = null;
  function hostTitle(value) {
    if (!embedded) return Promise.resolve();
    return new Promise((res) => { titleAck = res; post('title', { value }); setTimeout(res, 300); });
  }

  function afterPrint() {
    if (!busy) return;
    busy = false;
    fit();
    hostTitle('');
    el.saveFill.style.width = '0';
    el.save.classList.remove('is-busy');
    el.save.classList.add('is-done');
    F.crab.mood(mascot, 'happy');
    el.saveLabel.textContent = t('save.done');
    setTimeout(() => { el.save.classList.remove('is-done'); el.saveLabel.textContent = t('save'); F.crab.mood(mascot, 'idle'); }, 2400);
  }

  // ───────────────────────────── small UI helpers ─────────────────────────────

  let toastTimer = 0, toastOut = 0;
  function hideToast() {
    clearTimeout(toastTimer);
    if (el.toast.hidden) return;
    el.toast.classList.add('is-leaving');
    clearTimeout(toastOut);
    toastOut = setTimeout(() => { el.toast.hidden = true; el.toast.classList.remove('is-leaving'); }, 190);
  }
  function toast(text, { action, timeout = 5200, ok } = {}) {
    clearTimeout(toastTimer);
    clearTimeout(toastOut);                                  // a toast on its way out must not take the new one with it
    el.toast.classList.remove('is-leaving');
    el.toast.innerHTML = `${ok ? '<span class="ok">✓</span>' : ''}<span>${esc(text)}</span>`;
    if (action) {
      const b = document.createElement('button');
      b.textContent = action.label;
      b.addEventListener('click', () => { hideToast(); action.fn(); });
      el.toast.appendChild(b);
    }
    el.toast.hidden = false;
    el.toast.style.animation = 'none'; void el.toast.offsetWidth; el.toast.style.animation = '';
    if (timeout) toastTimer = setTimeout(hideToast, timeout);
  }

  function closeMenu() { el.menu.hidden = true; $('#btn-more').setAttribute('aria-pressed', 'false'); }

  function reveal() {
    root.classList.add('is-in', 'is-fresh');
    setTimeout(() => root.classList.remove('is-fresh'), 1500);
    window.focus();
    setTimeout(async () => {
      if (clip.weak) toast(t('toast.weak'), embedded ? { timeout: 9000, action: { label: t('toast.pick'), fn: () => post('pick') } } : { timeout: 7000 });
      else if (broken && canFix()) { /* the image-fix offer matters more; the tip waits for next time */ }
      else if (!(await F.store.flag('hinted'))) { F.store.flag('hinted', true); toast(t('toast.hint'), { timeout: 9000, action: { label: t('toast.ok'), fn() {} } }); }
    }, 1300);
  }

  function close() {
    if (!embedded) { window.close(); return; }
    root.classList.add('is-out');
    root.classList.remove('is-in');
    setTimeout(() => post('closed'), 190);
  }

  function wireClose() {
    $('#btn-close').addEventListener('click', close);
    $('#backdrop').addEventListener('click', close);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  // ───────────────────────────── events ─────────────────────────────

  function wire() {
    // top bar
    $('#btn-close').addEventListener('click', close);
    $('#backdrop').addEventListener('click', close);
    el.stage.addEventListener('mousedown', (e) => { if (embedded && (e.target === el.stage || e.target.id === 'sheet-wrap')) close(); });
    el.save.addEventListener('click', savePdf);
    $('#btn-md').addEventListener('click', saveMarkdown);
    el.undo.addEventListener('click', undo);
    $('#btn-edit').addEventListener('click', () => { setEditing(!editing); if (!editing) toast(t('toast.editOff'), { timeout: 1800 }); });
    $('#btn-pick').addEventListener('click', () => post('pick'));
    if (!embedded) $('#btn-pick').hidden = true;
    $('#btn-panel').addEventListener('click', () => togglePanel());
    el.chip.addEventListener('click', () => post('full'));
    $('#btn-more').addEventListener('click', (e) => { e.stopPropagation(); el.menu.hidden = !el.menu.hidden; $('#btn-more').setAttribute('aria-pressed', String(!el.menu.hidden)); });
    document.addEventListener('click', (e) => { if (!el.menu.hidden && !e.target.closest('.menu-wrap')) closeMenu(); });

    el.menu.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      closeMenu();
      const name = fileTitle();
      switch (b.dataset.act) {
        case 'copy-md': copy(F.toMarkdown(el.content, exportMeta())); keepInLibrary(); break;
        case 'save-md': saveMarkdown(); break;
        case 'save-html': download(name + '.html', await exportHtml(), 'text/html;charset=utf-8'); keepInLibrary(); break;
        case 'copy-text': copy(`${el.title.textContent.trim()}\n\n${el.content.innerText.trim()}\n\n${clip.url}`); break;
        case 'open-tab': await keepTransit(); chrome.runtime.sendMessage({ type: 'clipcrab:open-reader', id: clip.id }); break;
        case 'library': await keepInLibrary(); chrome.runtime.sendMessage({ type: 'clipcrab:open-library' }); break;
        case 'open-source': window.open(clip.url, '_blank', 'noopener'); break;
        case 'fix-img': fixImages(); break;
        case 'keys': showKeys(); break;
        default:
      }
    });

    // panel
    $('#themes').addEventListener('click', (e) => { const b = e.target.closest('.theme'); if (b) set('theme', b.dataset.theme, 'theme'); });
    for (const seg of $$('.seg')) seg.addEventListener('click', (e) => { const b = e.target.closest('button[data-v]'); if (b) set(seg.dataset.key, b.dataset.v); });
    $('#rng-size').addEventListener('input', (e) => set('size', +e.target.value));
    $('#rng-leading').addEventListener('input', (e) => set('leading', +e.target.value));
    for (const c of $$('.switch input')) c.addEventListener('change', () => set(c.dataset.key, c.checked));
    $('#btn-reset').addEventListener('click', () => { settings = { ...F.store.DEFAULTS }; applySettings({ animate: 'theme' }); F.store.saveSettings(settings); });

    // title
    el.title.addEventListener('input', syncTitle);
    el.title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.title.blur(); } });
    el.title.addEventListener('blur', () => { if (!el.title.textContent.trim()) el.title.textContent = clip.title || t('doc.untitled'); syncTitle(); });

    // block tools
    el.content.addEventListener('mousemove', (e) => {
      if (editing || busy) return;
      const b = blockOf(e.target);
      if (b !== hot && aimingAtTools(e)) return;              // just passing through on the way to the tools
      setHot(b);
      aim = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    // The standfirst is guessed from page metadata; when the guess is poor it must be as easy to drop as a paragraph.
    $('#doc-head').addEventListener('mousemove', (e) => {
      if (editing || busy) return;
      const b = e.target === el.dek ? el.dek : null;
      if (b !== hot && aimingAtTools(e)) return;
      setHot(b);
      aim = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    el.sheet.addEventListener('mouseleave', (e) => { if (!e.relatedTarget || !el.tools.contains(e.relatedTarget)) setTimeout(() => { if (!el.tools.matches(':hover')) setHot(null); }, 220); });
    el.tools.addEventListener('mouseleave', (e) => { previewDoom(null); if (!e.relatedTarget || !el.sheet.contains(e.relatedTarget)) setHot(null); });
    el.stage.addEventListener('scroll', placeTools, { passive: true });
    for (const [id, kind] of [['tool-del', 'del'], ['tool-above', 'above'], ['tool-below', 'below']]) {
      const b = $('#' + id);
      b.addEventListener('mouseenter', () => previewDoom(kind));
      b.addEventListener('mouseleave', () => previewDoom(null));
      b.addEventListener('click', () => removeBlocks(doomed(kind)));
    }
    el.content.addEventListener('paste', (e) => {
      if (!editing) return;
      e.preventDefault();
      document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain'));
    });
    el.content.addEventListener('click', (e) => { if (editing && e.target.closest('a')) e.preventDefault(); });

    // tooltips
    let tipTimer = 0;
    document.addEventListener('mouseover', (e) => {
      const h = e.target.closest && e.target.closest('[data-tip], [data-tip-raw]');
      clearTimeout(tipTimer);
      if (!h) { el.tip.hidden = true; return; }
      tipTimer = setTimeout(() => {
        el.tip.textContent = h.dataset.tipRaw || t('tip.' + h.dataset.tip);
        el.tip.hidden = false;
        const r = h.getBoundingClientRect(), tr = el.tip.getBoundingClientRect();
        const below = r.bottom + tr.height + 12 < window.innerHeight && !h.closest('#tools');
        el.tip.style.left = Math.min(window.innerWidth - tr.width - 8, Math.max(8, h.closest('#tools') ? r.right + 8 : r.left + r.width / 2 - tr.width / 2)) + 'px';
        el.tip.style.top = (h.closest('#tools') ? r.top + r.height / 2 - tr.height / 2 : below ? r.bottom + 8 : r.top - tr.height - 8) + 'px';
      }, 420);
    });
    document.addEventListener('mousedown', () => { clearTimeout(tipTimer); el.tip.hidden = true; });

    for (const m of $$('.modal')) m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'guide') m.hidden = true; if (e.target.closest('[data-close]')) m.hidden = true; });

    window.addEventListener('resize', () => { fit(); syncPanel(); });
    window.addEventListener('afterprint', afterPrint);
    window.addEventListener('keydown', onKey);
    window.addEventListener('message', (e) => {
      if (!embedded || e.source !== parent || !e.data || e.data.__clipcrab !== 1) return;
      if (e.data.type === 'reveal') reveal();
      else if (e.data.type === 'print') savePdf();
      else if (e.data.type === 'close') close();
      else if (e.data.type === 'titled' && titleAck) { titleAck(); titleAck = null; }
    });
  }

  async function keepTransit() { await F.store.putClip({ ...clip, title: el.title.textContent.trim() || clip.title, html: currentHtml(), capturedAt: Date.now() }); }

  function showKeys() {
    const rows = [
      ['k.save', [MOD + 'P']], ['k.undo', [MOD + 'Z']], ['k.del', ['Delete']], ['k.theme', ['1', '…', '5']],
      ['k.size', ['−', '+']], ['k.edit', ['E']], ['k.copy', ['⇧' + MOD + 'C']], ['k.close2', ['Esc']],
    ];
    $('#keys-list').innerHTML = rows.map(([k, keys]) => `<dt>${esc(t(k))}</dt><dd>${keys.map((x) => (x === '…' ? '…' : `<kbd>${esc(x)}</kbd>`)).join('')}</dd>`).join('');
    $('#sheet-keys').hidden = false;
  }

  function onKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key;
    if (key === 'Escape') {
      e.preventDefault();
      const modal = $$('.modal').find((m) => !m.hidden);
      if (modal) { if (modal.id === 'guide') $('#guide-go').click(); else modal.hidden = true; }
      else if (!el.menu.hidden) closeMenu();
      else if (editing) { setEditing(false); toast(t('toast.editOff'), { timeout: 1800 }); }
      else if (document.activeElement === el.title) el.title.blur();
      else close();
      return;
    }
    if (mod && (key === 'p' || key === 's')) { e.preventDefault(); savePdf(); return; }
    if (mod && e.shiftKey && key.toLowerCase() === 'c') { e.preventDefault(); copy(F.toMarkdown(el.content, exportMeta())); return; }
    const typing = editing || document.activeElement === el.title || (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox');
    if (typing) return;
    if (mod && key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (mod || e.altKey) return;
    if ((key === 'Delete' || key === 'Backspace') && hot) { e.preventDefault(); removeBlocks([hot]); return; }
    if (/^[1-5]$/.test(key)) { set('theme', THEMES[+key - 1].id, 'theme'); return; }
    if (key === '=' || key === '+') { set('size', Math.min(24, settings.size + 1)); return; }
    if (key === '-' || key === '_') { set('size', Math.max(12, settings.size - 1)); return; }
    if (key === 'e' || key === 'E') { e.preventDefault(); setEditing(true); return; }
    if (key === '?') { showKeys(); }
  }
  // ───────────────────────────── boot ─────────────────────────────
  // (kept last: every `let` above must be initialised before the first render)

  async function boot() {
    F.localize(document);
    root.lang = F.lang === 'zh' ? 'zh-CN' : 'en';
    root.classList.toggle('is-tab', !embedded);
    $('#save-kbd').textContent = MOD + 'P';
    $('#btn-md').dataset.tipRaw = t('tip.md', { k: '⇧' + MOD + 'C' });
    el.saveLabel.textContent = t('save');
    for (const k of $$('.menu kbd')) k.textContent = k.textContent.replace('⌘', MOD.trim() === 'Ctrl' ? 'Ctrl ' : '⌘');
    if (!embedded) $('#act-open-tab').hidden = true;

    [clip, settings] = await Promise.all([F.store.getClip(params.get('id') || ''), F.store.settings()]);
    if (!clip) {
      root.classList.add('is-in');
      toast(t('toast.missing'), { timeout: 0 });
      post('ready');
      wireClose();
      return;
    }

    buildPanel();
    renderClip();
    applySettings({ animate: false });
    wire();
    await frame();
    root.removeAttribute('data-boot');
    if (embedded) post('ready'); else reveal();
  }

  await boot();
})();
