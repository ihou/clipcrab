/*
 * ClipCrab · in-page conductor
 * ---------------------------------------------------------------------------
 * Runs in the page (isolated world). Owns everything the user sees *on the
 * page itself*:
 *
 *   1. the "lens" – a spotlight that closes in on the detected article, so the
 *      user sees what was understood before anything else happens
 *   2. the studio – an extension-origin <iframe> laid over the page
 *   3. the picker – hover/click to choose regions by hand
 *
 * All UI lives in a closed shadow root inside one top-layer element, so page
 * CSS can't touch it and page modals can't cover it.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.clipper) return;

  const t = F.t;
  const EXT_ORIGIN = new URL(chrome.runtime.getURL('/')).origin;
  const READER = chrome.runtime.getURL('src/reader/reader.html');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const paint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  let host = null, ui = null, frame = null;
  let state = 'idle';                         // idle | scanning | open | picking
  let lastClipId = '';
  let savedTitle = null;
  let frameWaiters = [];

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .root { position: fixed; inset: 0; pointer-events: none; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; color: #fff; -webkit-font-smoothing: antialiased; }
    [hidden] { display: none !important; }

    .lens { position: fixed; left: 0; top: 0; width: 100%; height: 100%; border-radius: 0; opacity: 0; overflow: hidden;
      box-shadow: 0 0 0 200vmax rgba(11, 12, 15, 0);
      transition: left .62s cubic-bezier(.16, 1, .3, 1), top .62s cubic-bezier(.16, 1, .3, 1), width .62s cubic-bezier(.16, 1, .3, 1), height .62s cubic-bezier(.16, 1, .3, 1), border-radius .5s ease, box-shadow .5s ease, opacity .25s ease; }
    .lens.on { opacity: 1; box-shadow: 0 0 0 200vmax rgba(11, 12, 15, .34); }
    .lens.lock { border-radius: 14px; box-shadow: 0 0 0 200vmax rgba(11, 12, 15, .58), 0 0 0 1.5px rgba(255, 255, 255, .95), 0 0 0 6px rgba(229, 72, 45, .28), 0 0 60px 6px rgba(229, 72, 45, .4); }
    .lens::after { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 46%; transform: translateY(-110%);
      background: linear-gradient(180deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, .16) 70%, rgba(255, 190, 170, .5)); border-bottom: 1px solid rgba(255, 255, 255, .8); }
    .lens.on::after { animation: sweep 1.25s cubic-bezier(.4, 0, .2, 1) infinite; }
    .lens.lock::after { animation: sweep .7s cubic-bezier(.4, 0, .2, 1) 1 forwards; }
    @keyframes sweep { to { transform: translateY(230%); } }
    .lens i { position: absolute; width: 18px; height: 18px; border: 2.5px solid #fff; opacity: 0; transition: opacity .3s .2s; }
    .lens.lock i { opacity: 1; }
    .lens i:nth-child(1) { left: 10px; top: 10px; border-right: 0; border-bottom: 0; border-radius: 6px 0 0 0; }
    .lens i:nth-child(2) { right: 10px; top: 10px; border-left: 0; border-bottom: 0; border-radius: 0 6px 0 0; }
    .lens i:nth-child(3) { left: 10px; bottom: 10px; border-right: 0; border-top: 0; border-radius: 0 0 0 6px; }
    .lens i:nth-child(4) { right: 10px; bottom: 10px; border-left: 0; border-top: 0; border-radius: 0 0 6px 0; }

    .hud { position: fixed; left: 50%; top: 22px; display: flex; align-items: center; gap: 9px; height: 38px; padding: 0 16px 0 13px; border-radius: 99px;
      background: rgba(24, 25, 29, .9); border: 1px solid rgba(255, 255, 255, .12); box-shadow: 0 14px 40px -8px rgba(0, 0, 0, .6);
      backdrop-filter: blur(18px) saturate(1.5); font-weight: 600; white-space: nowrap; letter-spacing: .01em;
      transform: translate(-50%, -14px); opacity: 0; transition: transform .45s cubic-bezier(.16, 1, .3, 1), opacity .25s ease; }
    .hud.on { transform: translate(-50%, 0); opacity: 1; }
    .hud.bad { background: rgba(120, 28, 18, .94); }
    .hud .crab { width: 30px; height: 22.5px; margin: -1px 0 0 -3px; }
    .hud.bad .crab-shell, .hud.bad .crab-jaw { fill: #ff8a6e; }
    .hud b { font-weight: 600; }
    .hud span span { color: rgba(255, 255, 255, .55); font-weight: 500; margin: 0 .5em; }

    .frame { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; margin: 0; padding: 0; background: transparent; color-scheme: dark;
      opacity: 0; pointer-events: none; backdrop-filter: blur(0px); transition: opacity .28s ease, backdrop-filter .45s ease; }
    .frame.on { opacity: 1; pointer-events: auto; backdrop-filter: blur(16px) saturate(1.15); }

    .hbox, .pbox { position: fixed; border-radius: 8px; pointer-events: none; }
    .hbox { background: rgba(58, 130, 255, .13); box-shadow: 0 0 0 2px #3a82ff, 0 0 0 6px rgba(58, 130, 255, .18); transition: left .09s ease, top .09s ease, width .09s ease, height .09s ease; }
    .pbox { background: rgba(229, 72, 45, .14); box-shadow: 0 0 0 2px #e5482d; }
    .tag { position: absolute; left: -2px; top: -26px; height: 22px; padding: 0 8px; border-radius: 6px; background: #3a82ff; color: #fff; font-size: 11.5px; font-weight: 600; line-height: 22px; white-space: nowrap; }
    .pbox .tag { background: #e5482d; }
    .tag.in { top: 4px; left: 4px; }

    .pickbar { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; padding: 9px 9px 9px 18px; border-radius: 16px; pointer-events: auto;
      background: rgba(24, 25, 29, .94); border: 1px solid rgba(255, 255, 255, .12); box-shadow: 0 20px 50px -10px rgba(0, 0, 0, .7); backdrop-filter: blur(18px); animation: up .4s cubic-bezier(.16, 1, .3, 1); }
    @keyframes up { from { opacity: 0; transform: translate(-50%, 16px); } }
    .pickbar b { font-weight: 600; }
    .pickbar small { display: block; margin-top: 2px; font-size: 11.5px; color: rgba(255, 255, 255, .55); }
    .pickbar button { all: unset; height: 34px; padding: 0 15px; border-radius: 10px; font: 600 13px/34px inherit; font-family: inherit; color: #fff; cursor: pointer; background: rgba(255, 255, 255, .1); white-space: nowrap; }
    .pickbar button:hover { background: rgba(255, 255, 255, .18); }
    .pickbar button.go { background: linear-gradient(180deg, #f0563a, #d93a20); box-shadow: 0 1px 0 rgba(255, 255, 255, .28) inset; }
    .pickbar button.go:hover { filter: brightness(1.08); }
    .pickbar .btns { display: flex; gap: 6px; }
    @media (prefers-reduced-motion: reduce) { * { animation-duration: .01ms !important; transition-duration: .01ms !important; } }
  `;

  // ───────────────────────────── mounting ─────────────────────────────

  function mount() {
    if (host) return;
    host = document.createElement('clipcrab-root');
    host.setAttribute('data-clipcrab-ui', '');
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;z-index:2147483647!important;pointer-events:none!important;overflow:visible!important;display:block!important;color-scheme:dark!important;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS + F.crab.css;
    const rootEl = document.createElement('div');
    rootEl.className = 'root';
    const mk = (tag, cls, parent = rootEl) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };
    const lens = mk('div', 'lens');
    for (let i = 0; i < 4; i++) mk('i', '', lens);
    const hud = mk('div', 'hud');
    const crab = F.crab();                              // the mascot doubles as the progress indicator
    hud.appendChild(crab);
    const hudText = mk('span', '', hud);
    const boxes = mk('div', 'boxes');
    shadow.append(style, rootEl);
    ui = { shadow, root: rootEl, lens, hud, hudText, crab, boxes, mk };
    (document.documentElement || document.body).appendChild(host);
    try { host.setAttribute('popover', 'manual'); host.showPopover(); } catch { /* older Chrome: z-index will do */ }
  }

  function unmount() {
    stopPicker(false);
    if (host) { try { host.hidePopover(); } catch { /* not a popover */ } host.remove(); }
    host = null; ui = null; frame = null;
    state = 'idle';
    restoreTitle();
  }

  function restoreTitle() {
    if (savedTitle != null) { document.title = savedTitle; savedTitle = null; }
  }

  // ───────────────────────────── lens + HUD ─────────────────────────────

  function setHud(html, mode) {
    if (!ui) return;
    ui.hudText.textContent = '';
    const parts = Array.isArray(html) ? html : [html];
    parts.forEach((p, i) => {
      if (i) { const s = document.createElement('span'); s.textContent = '·'; ui.hudText.appendChild(s); }
      const b = document.createElement('b');
      b.textContent = p;
      ui.hudText.appendChild(b);
    });
    ui.hud.classList.toggle('ok', mode === 'ok');
    ui.hud.classList.toggle('bad', mode === 'bad');
    F.crab.mood(ui.crab, mode === 'ok' ? 'happy' : mode === 'bad' ? 'sad' : 'busy');
    ui.hud.classList.add('on');
  }

  function lensTo(rect, lock) {
    if (!ui) return;
    const l = ui.lens;
    l.style.left = rect.left + 'px';
    l.style.top = rect.top + 'px';
    l.style.width = rect.width + 'px';
    l.style.height = rect.height + 'px';
    l.classList.add('on');
    l.classList.toggle('lock', !!lock);
  }

  /** Where on screen is the content we found? */
  function regionRect(regions) {
    const vw = window.innerWidth, vh = window.innerHeight;
    let l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity;
    for (const reg of regions || []) {
      let rc;
      try { rc = reg.getBoundingClientRect(); } catch { continue; }
      if (!rc || rc.width < 4 || rc.height < 4) continue;
      l = Math.min(l, rc.left); tp = Math.min(tp, rc.top); r = Math.max(r, rc.right); b = Math.max(b, rc.bottom);
    }
    const pad = 12;
    let box = { left: Math.max(pad, l - pad), top: Math.max(pad + 62, tp - pad), right: Math.min(vw - pad, r + pad), bottom: Math.min(vh - pad, b + pad) };
    const w = box.right - box.left, h = box.bottom - box.top;
    if (!isFinite(w) || !isFinite(h) || w < 80 || h < 60 || w > vw * 0.96) {
      const cw = Math.min(780, vw - 80);                 // off-screen or page-wide: frame a reading column
      box = { left: (vw - cw) / 2, top: 78, right: (vw + cw) / 2, bottom: vh - 30 };
    }
    return { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top };
  }

  function summary(clip) {
    const kind = clip.weak ? 'fallback' : clip.kind || 'article';
    const bits = [t('kind.' + kind, { n: clip.count || 0 }), t('unit.words', { n: F.fmtNum(clip.stats.count) })];
    if (clip.stats.images) bits.push(t('unit.images', { n: clip.stats.images }));
    return bits;
  }

  async function fail(key) {
    setHud(t(key || 'hud.error'), 'bad');
    if (ui) ui.lens.classList.remove('on', 'lock');
    await sleep(2600);
    if (state === 'scanning') unmount();
  }

  // ───────────────────────────── the studio frame ─────────────────────────────

  function openFrame(id) {
    if (frame) frame.remove();
    frame = document.createElement('iframe');
    frame.className = 'frame';
    frame.setAttribute('allow', 'clipboard-write');
    frame.setAttribute('title', 'ClipCrab');
    frame.src = `${READER}?id=${encodeURIComponent(id)}`;
    ui.root.appendChild(frame);
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 4500);
      frameWaiters.push(() => { clearTimeout(timer); resolve(); });
    });
  }

  function tell(type, extra) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ __clipcrab: 1, type, ...extra }, EXT_ORIGIN);
  }

  function revealFrame() {
    if (!frame || !ui) return;
    state = 'open';
    frame.classList.add('on');
    tell('reveal');
    try { frame.focus({ preventScroll: true }); } catch { /* fine */ }
    ui.hud.classList.remove('on');
    setTimeout(() => { if (ui && state === 'open') { ui.lens.classList.remove('on', 'lock'); ui.lens.style.opacity = '0'; } }, 260);
  }

  function closeOverlay() {
    if (state !== 'open') { unmount(); return; }
    state = 'closing';
    tell('close');
    setTimeout(() => { if (state === 'closing') finishClose(); }, 420);
  }

  function finishClose() {
    if (frame) frame.classList.remove('on');
    setTimeout(unmount, 240);
  }

  window.addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || e.origin !== EXT_ORIGIN || !e.data || e.data.__clipcrab !== 1) return;
    switch (e.data.type) {
      case 'ready': frameWaiters.splice(0).forEach((fn) => fn()); break;
      case 'closed': finishClose(); break;
      case 'pick': hideFrame(); startPicker(); break;
      case 'full': hideFrame(); run({}); break;
      case 'title':
        if (e.data.value) { if (savedTitle == null) savedTitle = document.title; document.title = String(e.data.value).slice(0, 200); } else restoreTitle();
        tell('titled');
        break;
      default:
    }
  });

  function hideFrame() {
    if (frame) { frame.remove(); frame = null; }
    restoreTitle();
  }

  // Keys pressed while focus is still on the page (not inside the studio).
  window.addEventListener('keydown', (e) => {
    if (state !== 'open') return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeOverlay(); }
    else if ((e.metaKey || e.ctrlKey) && (e.key === 'p' || e.key === 's')) { e.preventDefault(); e.stopPropagation(); tell('print'); }
  }, true);

  // ───────────────────────────── orchestration ─────────────────────────────

  async function run(opts) {
    mount();
    state = 'scanning';
    ui.lens.style.opacity = '';
    lensTo({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }, false);
    setHud(t('hud.scanning'));
    await paint();

    if (document.readyState === 'loading') {                   // clicked while the page is still arriving
      setHud(t('hud.loading'));
      await new Promise((res) => { document.addEventListener('DOMContentLoaded', res, { once: true }); setTimeout(res, 6000); });
      if (state !== 'scanning') return undefined;
      if (!document.body) return fail('hud.notReady');
      setHud(t('hud.scanning'));
    }

    let clip;
    try {
      clip = await F.extract({ ...opts, onProgress: (n) => setHud(t('hud.thread', { n })) });
    } catch (e) {
      console.error('[ClipCrab] extract failed', e);
      return fail();
    }
    if (!clip || !clip.html || !clip.html.trim()) return fail('hud.empty');
    if (state !== 'scanning') return undefined;               // cancelled meanwhile

    const started = performance.now();
    lensTo(regionRect(clip.regions), true);
    setHud(summary(clip), 'ok');

    try {
      const ok = await F.store.putClip(clip);
      if (!ok) throw new Error('storage');
    } catch (e) {
      console.error('[ClipCrab] could not hand over the clip', e);
      return fail();
    }
    lastClipId = clip.id;
    await openFrame(clip.id);
    await sleep(Math.max(0, 640 - (performance.now() - started)));   // let the lens land before the studio rises
    if (state === 'scanning') revealFrame();
    return undefined;
  }

  function start(mode) {
    if (state === 'scanning' || state === 'closing') return;
    if (state === 'open') { closeOverlay(); return; }
    if (state === 'picking') { stopPicker(true); return; }
    let range = null;
    if (mode !== 'full') {
      const sel = window.getSelection();
      const min = mode === 'selection' ? 1 : 24;
      if (sel && sel.rangeCount && !sel.isCollapsed && sel.toString().trim().length >= min) range = sel.getRangeAt(0).cloneRange();
    }
    run(range ? { range } : {});
  }

  // ───────────────────────────── manual picking ─────────────────────────────

  const pk = { on: false, cur: null, trail: [], picks: [], raf: 0, hbox: null, bar: null, count: null, style: null };

  const fromUs = (e) => !!host && e.composedPath && e.composedPath().includes(host);

  function candidate(el) {
    while (el && el !== document.body && el !== document.documentElement) {
      const r = el.getBoundingClientRect();
      const d = getComputedStyle(el).display;
      if (r.width >= 40 && r.height >= 16 && !/^inline($|-)/.test(d) && d !== 'contents') return el;
      el = el.parentElement;
    }
    return null;
  }

  function place(box, el, label) {
    const r = el.getBoundingClientRect();
    box.style.left = r.left + 'px'; box.style.top = r.top + 'px'; box.style.width = r.width + 'px'; box.style.height = r.height + 'px';
    const tag = box.firstChild;
    if (tag) { if (label != null) tag.textContent = label; tag.classList.toggle('in', r.top < 30); }
  }

  function drawPicker() {
    if (!pk.on || !ui) return;
    pk.hbox.hidden = !pk.cur || pk.picks.includes(pk.cur);
    if (pk.cur && !pk.hbox.hidden) place(pk.hbox, pk.cur, t('unit.words', { n: F.fmtNum(F.textStats(pk.cur.textContent || '').count) }));
    pk.picks = pk.picks.filter((p) => p.el.isConnected || (p.box.remove(), false));
    pk.picks.forEach((p, i) => place(p.box, p.el, String(i + 1)));
    pk.count.textContent = pk.picks.length ? `${t('pick.done')} · ${pk.picks.length}` : t('pick.done');
    pk.raf = requestAnimationFrame(drawPicker);
  }

  function togglePick(el) {
    const i = pk.picks.findIndex((p) => p.el === el);
    if (i >= 0) { pk.picks[i].box.remove(); pk.picks.splice(i, 1); return; }
    // a new pick swallows anything nested inside it, and replaces any ancestor
    pk.picks = pk.picks.filter((p) => { const nested = el.contains(p.el) || p.el.contains(el); if (nested) p.box.remove(); return !nested; });
    const box = ui.mk('div', 'pbox', ui.boxes);
    ui.mk('div', 'tag', box);
    pk.picks.push({ el, box });
  }

  const pickHandlers = {
    mousemove(e) {
      if (fromUs(e)) { pk.cur = null; return; }
      const el = candidate(document.elementFromPoint(e.clientX, e.clientY));
      if (el !== pk.cur) { pk.cur = el; pk.trail = []; }
    },
    click(e) {
      if (fromUs(e)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (pk.cur) togglePick(pk.cur);
    },
    block(e) { if (!fromUs(e)) { e.preventDefault(); e.stopImmediatePropagation(); } },
    keydown(e) {
      const k = e.key;
      if (!['Escape', 'Enter', 'ArrowUp', 'ArrowDown', 'Backspace'].includes(k)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (k === 'Escape') stopPicker(true);
      else if (k === 'Enter') finishPicker();
      else if (k === 'ArrowUp' && pk.cur && pk.cur.parentElement && pk.cur.parentElement !== document.documentElement) { pk.trail.push(pk.cur); pk.cur = pk.cur.parentElement; }
      else if (k === 'ArrowDown' && pk.trail.length) pk.cur = pk.trail.pop();
      else if (k === 'Backspace' && pk.picks.length) pk.picks.pop().box.remove();
    },
  };
  const BLOCKED = ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'auxclick', 'contextmenu', 'submit'];

  function startPicker() {
    mount();
    state = 'picking';
    ui.hud.classList.remove('on');
    ui.lens.classList.remove('on', 'lock');
    Object.assign(pk, { on: true, cur: null, trail: [], picks: [] });
    pk.hbox = ui.mk('div', 'hbox', ui.boxes);
    ui.mk('div', 'tag', pk.hbox);
    pk.hbox.hidden = true;

    pk.bar = ui.mk('div', 'pickbar');
    const text = ui.mk('div', '', pk.bar);
    ui.mk('b', '', text).textContent = t('pick.hint');
    ui.mk('small', '', text).textContent = t('pick.keys');
    const btns = ui.mk('div', 'btns', pk.bar);
    const cancel = ui.mk('button', '', btns);
    cancel.textContent = t('pick.cancel');
    cancel.addEventListener('click', () => stopPicker(true));
    pk.count = ui.mk('button', 'go', btns);
    pk.count.addEventListener('click', finishPicker);

    pk.style = document.createElement('style');
    pk.style.setAttribute('data-clipcrab-ui', '');
    pk.style.textContent = 'html.clipcrab-picking, html.clipcrab-picking * { cursor: crosshair !important; }';
    (document.head || document.documentElement).appendChild(pk.style);
    document.documentElement.classList.add('clipcrab-picking');

    window.addEventListener('mousemove', pickHandlers.mousemove, true);
    window.addEventListener('click', pickHandlers.click, true);
    window.addEventListener('keydown', pickHandlers.keydown, true);
    for (const ev of BLOCKED) window.addEventListener(ev, pickHandlers.block, true);
    drawPicker();
  }

  function stopPicker(resume) {
    if (!pk.on) return;
    pk.on = false;
    cancelAnimationFrame(pk.raf);
    window.removeEventListener('mousemove', pickHandlers.mousemove, true);
    window.removeEventListener('click', pickHandlers.click, true);
    window.removeEventListener('keydown', pickHandlers.keydown, true);
    for (const ev of BLOCKED) window.removeEventListener(ev, pickHandlers.block, true);
    document.documentElement.classList.remove('clipcrab-picking');
    if (pk.style) pk.style.remove();
    if (ui) { ui.boxes.replaceChildren(); if (pk.bar) pk.bar.remove(); }
    pk.picks = []; pk.cur = null;
    if (!resume) return;
    if (lastClipId && ui) {                                   // back to the clip we came from
      state = 'scanning';
      openFrame(lastClipId).then(() => { if (state === 'scanning') revealFrame(); });
    } else unmount();
  }

  function finishPicker() {
    const els = pk.picks.map((p) => p.el);
    if (!els.length && pk.cur) els.push(pk.cur);
    if (!els.length) { pk.bar.querySelector('b').textContent = t('pick.empty'); return; }
    stopPicker(false);
    run({ elements: els });
  }

  // ───────────────────────────── entry points ─────────────────────────────

  try {
    chrome.runtime.onMessage.addListener((msg, sender, respond) => {
      if (!msg || typeof msg.type !== 'string') return undefined;
      if (msg.type === 'clipcrab:ping') { respond({ ok: true }); return undefined; }
      if (msg.type === 'clipcrab:toggle') { start(msg.mode || 'auto'); respond({ ok: true }); }
      else if (msg.type === 'clipcrab:pick') {
        if (state === 'idle') startPicker(); else if (state === 'open') { hideFrame(); startPicker(); }
        respond({ ok: true });
      }
      return undefined;
    });
  } catch { /* extension context gone – the next click re-injects */ }

  F.clipper = { start, pick: startPicker, close: closeOverlay, state: () => state };
})();
