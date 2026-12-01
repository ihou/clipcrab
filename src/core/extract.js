/*
 * ClipCrab · extract
 * ---------------------------------------------------------------------------
 * The pipeline:   adapters  →  Readability (on a captured snapshot)  →  fallback
 * followed by sanitising, metadata, and stats. Always returns a clip object –
 * a page we can't understand still yields its main content rather than nothing.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.extract) return;

  // Chrome that is never content, on any site.
  const JUNK = [
    'a.anchor', 'a.header-anchor', 'a.hash-link', 'a.headerlink', 'a.heading-anchor', 'a.anchorjs-link', 'a.markdownIt-Anchor',
    '.mw-editsection', '.hljs-button', 'clipboard-copy', '.zeroclipboard-container', '.copy-code-button', '.code-copy-btn',
    'ins.adsbygoogle', '.adsbygoogle', '[id^="div-gpt-ad"]', '[id^="google_ads_"]', 'clipcrab-root', '[data-clipcrab-ui]',
  ].join(', ');
  const isJunk = (el) => { try { return el.matches(JUNK); } catch { return false; } };
  // Share / reaction bars: Readability only catches them when their markup is nested the way it expects.
  const SHARE_RE = /(^|[\s_-])(share|shares|sharing|sharedaddy|social-share|share-bar|addthis|addtoany|post-actions|article-actions|like-button|reward|dashang)($|[\s_-])/i;
  const isShareBar = (el) => {
    const sig = (typeof el.className === 'string' ? el.className : '') + ' ' + (el.id || '');
    return sig.length > 4 && SHARE_RE.test(sig) && (el.textContent || '').trim().length < 160 && !el.querySelector('img[width], picture, video, pre, table');
  };
  const DATEISH = /^\d{4}\s*[-/.年]\s*\d{1,2}|^\d{1,2}\s*[-/.月]\s*\d{1,2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d|\b\d{1,2}:\d{2}\b|\d+\s*(min|mins|minutes?|hours?|days?|weeks?|months?|years?|分钟|小时|天|周|个月|年)\b|\b(ago|read|views?|updated|edited)\b|(前|阅读|浏览|发布|更新|编辑|字数?)$|^(今天|昨天|刚刚)|^\d+$/i;

  const clean = (s) => (s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[\s ]+/g, ' ').trim();
  const inertDoc = (title) => document.implementation.createHTMLDocument(title || '');

  function metaContent(...names) {
    for (const n of names) {
      const el = document.querySelector(`meta[property="${n}"], meta[name="${n}"], meta[itemprop="${n}"]`);
      const v = el && el.getAttribute('content');
      if (v && v.trim()) return v.trim();
    }
    return '';
  }

  function jsonLd() {
    const out = {};
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try { data = JSON.parse(s.textContent); } catch { continue; }
      const stack = Array.isArray(data) ? [...data] : [data];
      let guard = 0;
      while (stack.length && guard++ < 300) {
        const o = stack.shift();
        if (!o || typeof o !== 'object') continue;
        if (Array.isArray(o['@graph'])) stack.push(...o['@graph']);
        const type = [].concat(o['@type'] || []).join(' ');
        if (!/Article|Posting|Report|WebPage|Recipe|Book|Review/i.test(type)) continue;
        const pageOnly = /WebPage/i.test(type) && !/Article|Posting/i.test(type);
        if (!out.title && o.headline && !pageOnly) out.title = String(o.headline);
        const authors = [].concat(o.author || []).map((a) => (typeof a === 'string' ? a : a && a.name)).filter((a) => typeof a === 'string');
        if (!out.byline && authors.length) out.byline = authors.slice(0, 3).join(', ');
        if (!out.published && (o.datePublished || o.dateCreated)) out.published = String(o.datePublished || o.dateCreated);
        if (!out.siteName && o.publisher && typeof o.publisher.name === 'string') out.siteName = o.publisher.name;
      }
    }
    return out;
  }

  /** "Great Article | Some Site" → "Great Article". Only cuts what it can tell is the site, never half a headline. */
  function cleanTitle(raw, siteName) {
    const t = clean(raw);
    if (!t) return '';
    const flat = (x) => clean(x).toLowerCase().replace(/[\s.\-_'’·]/g, '');
    const sites = [flat(siteName), ...location.hostname.replace(/^www\./, '').split('.').slice(0, -1).map(flat)].filter((x) => x.length >= 2);
    const siteLike = (p) => {
      const f = flat(p);
      return f.length >= 2 && sites.some((x) => x === f || (Math.min(x.length, f.length) >= 4 && (x.includes(f) || f.includes(x)) && Math.min(x.length, f.length) / Math.max(x.length, f.length) > 0.5));
    };
    const parts = t.split(/\s+[|\-–—·•»]+\s+|\s*[|｜_]\s*|\s+[-–—]\s*|\s*[-–—]\s+/).map(clean).filter(Boolean);
    if (parts.length < 2) return t;
    let a = 0, b = parts.length - 1;
    while (b > a && siteLike(parts[b])) b--;
    while (a < b && siteLike(parts[a])) a++;
    if (a === 0 && b === parts.length - 1) {
      // No part is recognisably the site. "Long headline - Short Name" is still the common shape; "Dune – Part Two" is not.
      const last = parts[b], head = t.slice(0, t.lastIndexOf(last)).replace(/[\s|｜_\-–—·•»]+$/, '');
      const cjk = /[㐀-鿿]/.test(head);
      if (last.length <= 22 && last.split(/\s+/).length <= 3 && head.length >= (cjk ? 10 : 22) && head.length >= last.length * 1.6) return head;
      return t;
    }
    const start = t.indexOf(parts[a]);
    const end = t.lastIndexOf(parts[b]) + parts[b].length;
    return start >= 0 && end > start ? t.slice(start, end) : t;
  }

  /** "By Jane Doe · Nov 3, 2026 · 5 min read" → "Jane Doe" */
  function cleanByline(s) {
    s = clean(s).replace(/^(by|written by|posted by|author|作者|文|撰文|来源|原创)\s*[:：/|｜]?\s*/i, '');
    const parts = s.split(/\s*[·•|｜]\s*|\s+[-–—]\s+|\s{2,}/).map(clean).filter((p) => p && !DATEISH.test(p));
    s = parts.slice(0, 3).join(' · ');
    if (!s || s.length > 90 || /^https?:/i.test(s)) return '';
    return s;
  }

  function normDate(s) {
    s = clean(s);
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {                   // ISO: already unambiguous
      const iso = Date.parse(s);
      if (!isNaN(iso)) return new Date(iso).toISOString();
    }
    let m = s.match(/(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?(?:\s*[T ]?\s*(\d{1,2})[:：](\d{2}))?/);
    if (m && !/[A-Za-z]{3}/.test(s.replace(/T|Z/g, ''))) {
      const d = new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
      if (!isNaN(d)) return d.toISOString();
    }
    const t = Date.parse(s);
    if (!isNaN(t) && t > 0 && t < Date.now() + 864e5 * 366) return new Date(t).toISOString();
    return s.length <= 40 ? s : '';
  }

  function favicon() {
    let best = '', score = -1;
    for (const l of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="shortcut icon"]')) {
      const href = l.href;
      if (!href || !/^https?:/.test(href)) continue;
      const size = parseInt((l.getAttribute('sizes') || '').split('x')[0], 10) || (l.rel.includes('apple') ? 180 : 16);
      const s = size >= 32 && size <= 256 ? 1000 - Math.abs(size - 64) : size;
      if (s > score) { score = s; best = href; }
    }
    return best || (/^https?:$/.test(location.protocol) ? location.origin + '/favicon.ico' : '');
  }

  function pageMeta() {
    const ld = jsonLd();
    const siteName = clean(metaContent('og:site_name', 'application-name', 'al:android:app_name')) || clean(ld.siteName) || location.hostname.replace(/^www\./, '');
    let title = '';
    const h1s = Array.from(document.querySelectorAll('h1')).filter((h) => { const r = h.getBoundingClientRect(); return r.width > 0 && r.height > 0 && clean(h.textContent).length > 3; });
    const docTitle = clean(document.title);
    if (h1s.length === 1 && docTitle.toLowerCase().includes(clean(h1s[0].textContent).toLowerCase().slice(0, 60))) title = clean(h1s[0].textContent);
    if (!title) title = cleanTitle(ld.title || metaContent('og:title', 'twitter:title') || docTitle, siteName);
    if (!title && h1s.length) title = clean(h1s[0].textContent);
    let byline = cleanByline(metaContent('author', 'article:author', 'parsely-author', 'dc.creator', 'citation_author')) || cleanByline(ld.byline);
    if (!byline) {
      const el = document.querySelector('[rel="author"], [itemprop="author"] [itemprop="name"], [itemprop="author"], .byline__name, .author-name, .post-author-name');
      if (el) byline = cleanByline(el.textContent);
    }
    let published = metaContent('article:published_time', 'datePublished', 'date', 'pubdate', 'publishdate', 'parsely-pub-date', 'dc.date.issued', 'citation_publication_date', 'citation_date', 'citation_online_date', 'og:published_time') || ld.published || '';
    if (!published) {
      const t = document.querySelector('article time[datetime], main time[datetime], header time[datetime], time[datetime][itemprop*="date"], time[pubdate]');
      if (t) published = t.getAttribute('datetime') || '';
    }
    if (!published) {
      const el = document.querySelector('[itemprop~="datePublished"], abbr.published[title], time.published, time.entry-date, .dt-published, .entry-date[datetime]');
      if (el) published = el.getAttribute('content') || el.getAttribute('datetime') || (el.localName === 'abbr' ? el.getAttribute('title') : '') || clean(el.textContent).slice(0, 40);
    }
    if (!published) {                                      // …/2024/Dec/31/slug, …/2024-12-31-slug
      const m = location.pathname.match(/\/((?:19|20)\d{2})[/-](\d{1,2}|[a-z]{3})[/-](\d{1,2})(?=[/-]|$)/i);
      const mon = m && (parseInt(m[2], 10) || 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].toLowerCase()) + 1);
      if (m && mon >= 1 && mon <= 12 && +m[3] >= 1 && +m[3] <= 31) published = `${m[1]}-${mon}-${+m[3]}`;
    }
    // A meta description is only a standfirst on real article pages; elsewhere it is the site's tagline.
    const articleish = /article/i.test(metaContent('og:type')) || !!ld.title || !!document.querySelector('meta[property^="article:"]');
    return {
      siteName, title, byline, articleish,
      published: normDate(published),
      description: clean(metaContent('og:description', 'description', 'twitter:description')),
      lead: F.toAbs(metaContent('og:image', 'twitter:image', 'twitter:image:src'), location.href),
      lang: (document.documentElement.lang || metaContent('og:locale', 'language') || '').slice(0, 10),
      favicon: favicon(),
    };
  }

  function cleanUrl(href) {
    try {
      const u = new URL(href);
      for (const k of Array.from(u.searchParams.keys())) if (/^(utm_|spm$|fbclid$|gclid$|mc_[ce]id$|igshid$|si$|ref_src$|ref_url$|share_token$|chksm$|scene$|sessionid$|clicktime$|enterid$|ascene$|devicetype$|pass_ticket$|wx_header$)/i.test(k)) u.searchParams.delete(k);
      return u.href;
    } catch { return href; }
  }

  /** Readability over a computed-style snapshot of the page. */
  function generic(regions) {
    if (typeof Readability !== 'function') return null;
    const doc = inertDoc(document.title);
    const track = [];
    const snap = F.capture(document.body, { doc, dropFixed: true, track, skip: (el) => isJunk(el) || isShareBar(el) });
    const body = snap.firstElementChild;
    if (!body) return null;
    const base = doc.createElement('base');
    base.setAttribute('href', location.href);
    doc.head.appendChild(base);
    for (const m of document.querySelectorAll('head meta[property], head meta[name], head meta[itemprop]')) doc.head.appendChild(doc.importNode(m, false));
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      const c = doc.createElement('script');
      c.setAttribute('type', 'application/ld+json');
      c.textContent = s.textContent;
      doc.head.appendChild(c);
    }
    if (document.documentElement.lang) doc.documentElement.setAttribute('lang', document.documentElement.lang);
    if (body.getAttribute('class')) doc.body.setAttribute('class', body.getAttribute('class'));
    if (body.getAttribute('id')) doc.body.setAttribute('id', body.getAttribute('id'));
    doc.body.append(...Array.from(body.childNodes));

    let art = null;
    try { art = new Readability(doc, { charThreshold: 250, nbTopCandidates: 6 }).parse(); } catch (e) { console.debug('[ClipCrab] readability failed', e); }
    if (!art || !art.content || (art.length || 0) < 180) return null;

    const d2 = inertDoc('');
    d2.body.innerHTML = art.content;
    const marked = Array.from(d2.body.querySelectorAll('[data-fx]')).filter((el) => !el.parentElement.closest('[data-fx]'));
    for (const el of marked.slice(0, 40)) { const live = track[+el.getAttribute('data-fx')]; if (live) regions.push(live); }
    // The one visible <h1> inside the article is a better title than <title>, which apps often leave generic.
    // An <h1> merely *above* it may be the site's masthead, so that one is only used to tidy a matching <title>.
    const seen = (h) => { const r = h.getBoundingClientRect(), n = clean(h.textContent).length; return r.width > 0 && r.height > 0 && n >= 4 && n <= 200; };
    const all = Array.from(document.querySelectorAll('h1')).filter(seen);
    const inside = all.filter((h) => regions.some((reg) => reg.contains(h)));
    const above = all.filter((h) => !inside.includes(h) && regions.some((reg) => reg.parentElement && reg.parentElement.contains(h) && (h.compareDocumentPosition(reg) & Node.DOCUMENT_POSITION_FOLLOWING)));
    const h1 = inside.length === 1 ? clean(inside[0].textContent) : '';
    const h1Above = !inside.length && above.length === 1 ? clean(above[0].textContent) : '';
    return { holder: d2.body, h1, h1Above, title: cleanTitle(art.title, metaContent("og:site_name")), byline: cleanByline(art.byline), excerpt: clean(art.excerpt), siteName: clean(art.siteName), published: art.publishedTime || '', lang: art.lang || '' };
  }

  const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  /**
   * @param {object} opts
   *   range     Range      – clip only this selection
   *   elements  Element[]  – clip exactly these (manual picking)
   *   onProgress (n) => void
   */
  async function extract(opts = {}) {
    if (!document.body) return null;                       // mid-navigation, or not an HTML page
    const t0 = performance.now();
    const meta = pageMeta();
    const regions = [];
    let holder = null, info = {}, source = '', mode = 'article', weak = false;

    if (opts.range) {
      let anc = opts.range.commonAncestorContainer;
      if (anc.nodeType !== 1) anc = anc.parentElement;
      holder = F.capture(anc, { range: opts.range, skip: isJunk });
      source = 'selection'; mode = 'selection';
      regions.push(opts.range);
    } else if (opts.elements && opts.elements.length) {
      const doc = inertDoc('');
      holder = doc.createElement('div');
      const sorted = opts.elements.filter((e) => e.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      for (const el of sorted) { holder.appendChild(F.capture(el, { doc, skip: isJunk })); regions.push(el); }
      source = 'picked'; mode = 'picked';
    } else {
      const env = { progress: opts.onProgress, noScroll: !!opts.noScroll };
      for (const ad of F.adapters || []) {
        let ok = false;
        try { ok = ad.match(); } catch { ok = false; }
        if (!ok) continue;
        let res = null;
        try { res = await ad.extract(env); } catch (e) { console.debug('[ClipCrab] adapter failed:', ad.name, e); }
        if (!res || !res.parts || !res.parts.length) continue;
        const doc = inertDoc('');
        const h = doc.createElement('div');
        const live = [];
        const skip = res.skip ? (el) => isJunk(el) || res.skip(el) : isJunk;
        for (const p of res.parts) {
          if (p.ownerDocument === document) { h.appendChild(F.capture(p, { doc, skip })); live.push(p); } else h.appendChild(p);
        }
        const len = clean(h.textContent).length;
        const short = /post|thread|qa/.test(res.kind || '');
        if (len < (short ? 1 : 120) && !(short && h.querySelector('img'))) continue;
        if (res.soft && len < 1500 && live.length) {
          // Selector-based adapters go stale when a site ships a new layout. If the generic detector finds an
          // article several times larger that *contains* what the adapter picked, the adapter only caught a fragment.
          const r2 = [];
          const g = generic(r2);
          if (g && clean(g.holder.textContent).length > Math.max(600, len * 2.5) && r2.some((el) => live.every((p) => el.contains(p)))) {
            holder = g.holder; source = 'readability';
            info = { ...g, title: clean(res.title) || g.title, byline: res.byline === null ? null : clean(res.byline) || g.byline, siteName: res.siteName || g.siteName, published: res.published === null ? null : res.published || g.published };
            regions.push(...r2);
            break;
          }
        }
        holder = h; info = res; source = ad.name;
        regions.push(...(res.regions && res.regions.length ? res.regions : live));
        break;
      }
      if (!holder) {
        const g = generic(regions);
        if (g) { holder = g.holder; info = g; source = 'readability'; }
      }
      if (!holder) {                                      // last resort: the main landmark, cleaned
        let main = null, best = 0;
        for (const el of document.querySelectorAll('article, main, [role="main"], #content, #main, .content, .post, .article')) {
          const len = (el.textContent || '').length;
          if (len > best) { best = len; main = el; }
        }
        main = main && best > 400 ? main : document.body;
        holder = F.capture(main, { dropFixed: true, skip: isJunk });
        regions.push(main);
        source = 'fallback'; weak = true;
      }
    }

    if (mode !== 'article') {
      // A selection still belongs to a page, and the site adapter knows that page's real title and author
      // better than generic metadata does (Wikipedia has no byline, an X post is by its poster, …).
      for (const ad of F.adapters || []) {
        let ok = false;
        try { ok = ad.match(); } catch { ok = false; }
        if (!ok) continue;
        try {
          const res = await Promise.race([ad.extract({ noScroll: true }), new Promise((r) => setTimeout(r, 900))]);
          if (res) info = { title: res.title, byline: res.byline, siteName: res.siteName, published: res.published, lang: res.lang };
        } catch { /* generic metadata it is */ }
        break;
      }
    }

    let title = clean(info.title) || meta.title || clean(document.title) || location.hostname;
    {
      const flat = (x) => clean(x).toLowerCase().replace(/\s/g, '');
      const a = flat(title), site = flat(meta.siteName);
      if (info.h1 && flat(info.h1) !== site) title = info.h1;
      else if (info.h1Above && a.includes(flat(info.h1Above).slice(0, 40)) && flat(info.h1Above) !== site) title = info.h1Above;
    }
    const byline = info.byline === null ? '' : clean(info.byline) || meta.byline;
    const content = F.sanitize(holder, { title, byline });

    let lead = info.lead || meta.lead || '';
    if (info.leadInBody && info.lead) {
      const first = content.querySelector('img');
      const firstIsEarly = first && !first.closest('figure')?.previousElementSibling;
      if (!(firstIsEarly && F.imageKey(first.getAttribute('src')) === F.imageKey(info.lead))) {
        const fig = content.ownerDocument.createElement('figure');
        const img = content.ownerDocument.createElement('img');
        img.setAttribute('src', info.lead);
        img.setAttribute('alt', '');
        fig.appendChild(img);
        fig.setAttribute('data-k', 'lead');
        content.prepend(fig);
      }
    }

    const text = content.textContent || '';
    const stats = F.textStats(text);
    stats.images = content.querySelectorAll('img').length;

    // A standfirst is only worth showing when it isn't just the first paragraph again.
    let dek = clean(info.subtitle) || '';
    if (!dek && mode === 'article' && source === 'readability' && meta.articleish) {
      const cand = clean(info.excerpt) || meta.description;
      const head = clean(text).slice(0, 400).replace(/\s/g, '');
      const probe = cand.replace(/[\s…]|\.{3}$/g, '').slice(0, 36);
      if (cand && cand.length > 30 && cand.length < 280 && probe && !head.includes(probe) && clean(cand) !== title) dek = cand;
    }

    const cjkRatio = stats.count ? stats.cjk / stats.count : 0;
    // Trust the text over <html lang>: apps like X say "en" around Chinese articles.
    let lang = info.lang || meta.lang || '';
    if (cjkRatio > 0.3 && !/^(zh|ja|ko)/i.test(lang)) {
      const kana = (text.match(/[\u3040-\u30ff]/g) || []).length, hangul = (text.match(/[\uac00-\ud7af]/g) || []).length;
      lang = hangul > stats.cjk * 0.3 ? 'ko' : kana > stats.cjk * 0.08 ? 'ja' : 'zh';
    }
    return {
      v: 1,
      id: newId(),
      url: cleanUrl(location.href),
      title,
      dek,
      byline,
      siteName: clean(info.siteName) || meta.siteName,
      published: info.published === null ? '' : normDate(info.published) || meta.published,
      lang,
      cjk: cjkRatio > 0.3,
      favicon: meta.favicon,
      lead,
      html: content.innerHTML,
      excerpt: F.excerptOf(content),
      source, mode, weak,
      kind: info.kind || mode,
      count: info.count || 0,
      stats,
      capturedAt: Date.now(),
      ms: Math.round(performance.now() - t0),
      regions,                                             // live nodes – stripped before storage
    };
  }

  F.extract = extract;
  F.cleanTitle = cleanTitle;
})();
