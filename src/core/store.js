/*
 * ClipCrab · storage
 *   clip:<id>   a clip in transit from page → reader (garbage-collected after a day)
 *   lib:<id>    a clip kept in the library
 *   lib:index   lightweight list for the library page
 *   settings    typography preferences (synced across devices when possible)
 *   flags       one-time hints
 * Everything stays on this machine; nothing is ever uploaded.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.store) return;

  const local = () => chrome.storage.local;
  const get = (area, key) => new Promise((res) => { try { area.get(key, (v) => res(chrome.runtime.lastError ? {} : v || {})); } catch { res({}); } });
  const set = (area, obj) => new Promise((res) => { try { area.set(obj, () => res(!chrome.runtime.lastError)); } catch { res(false); } });
  const del = (area, keys) => new Promise((res) => { try { area.remove(keys, () => res(true)); } catch { res(false); } });

  const DEFAULTS = {
    theme: 'paper', font: 'auto', size: 16, leading: 1.75,
    paper: /^en-(US|CA)/i.test(navigator.language || '') ? 'letter' : 'a4',
    margin: 'normal', img: 'full', meta: true, toc: false, pageNo: true, notes: false, justify: false, keepBg: false,
  };

  const metaOf = (c) => ({
    id: c.id, url: c.url, title: c.title, byline: c.byline || '', siteName: c.siteName || '', favicon: c.favicon || '',
    lead: c.lead && !/^data:/.test(c.lead) ? c.lead : '', excerpt: c.excerpt || '', published: c.published || '',
    count: (c.stats && c.stats.count) || 0, minutes: (c.stats && c.stats.minutes) || 0, kind: c.kind || '', savedAt: c.savedAt || Date.now(),
  });

  F.store = {
    DEFAULTS,

    async putClip(clip) {
      const { regions, ...plain } = clip;                   // live DOM nodes can't be stored
      return set(local(), { ['clip:' + clip.id]: plain });
    },
    async getClip(id) {
      const k1 = 'clip:' + id, k2 = 'lib:' + id;
      const v = await get(local(), [k1, k2]);
      return v[k1] || v[k2] || null;
    },
    async sweep(maxAgeMs = 864e5) {
      const all = await get(local(), null);
      const dead = Object.keys(all).filter((k) => k.startsWith('clip:') && Date.now() - ((all[k] && all[k].capturedAt) || 0) > maxAgeMs);
      if (dead.length) await del(local(), dead);
    },

    async settings() {
      let v = {};
      try { v = (await get(chrome.storage.sync, 'settings')).settings || {}; } catch { v = {}; }
      if (!Object.keys(v).length) v = (await get(local(), 'settings')).settings || {};
      return { ...DEFAULTS, ...v };
    },
    async saveSettings(s) {
      await set(local(), { settings: s });
      try { await set(chrome.storage.sync, { settings: s }); } catch { /* sync may be off */ }
    },

    async flag(name, value) {
      const flags = (await get(local(), 'flags')).flags || {};
      if (value === undefined) return !!flags[name];
      flags[name] = value;
      await set(local(), { flags });
      return value;
    },

    async list() { return (await get(local(), 'lib:index'))['lib:index'] || []; },
    async save(clip) {
      const { regions, ...plain } = clip;
      plain.savedAt = Date.now();
      let index = await this.list();
      // one entry per page for whole-article clips; selections may coexist
      const stale = index.filter((m) => m.id === plain.id || (m.url === plain.url && plain.mode === 'article' && m.mode !== 'selection'));
      index = index.filter((m) => !stale.includes(m));
      const meta = metaOf(plain);
      meta.mode = plain.mode;
      index.unshift(meta);
      const drop = stale.filter((m) => m.id !== plain.id).map((m) => 'lib:' + m.id);
      if (drop.length) await del(local(), drop);
      return set(local(), { ['lib:' + plain.id]: plain, 'lib:index': index.slice(0, 2000) });
    },
    async remove(id) {
      const index = (await this.list()).filter((m) => m.id !== id);
      await del(local(), ['lib:' + id]);
      return set(local(), { 'lib:index': index });
    },
  };
})();
