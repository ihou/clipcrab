/*
 * ClipCrab · capture
 * ---------------------------------------------------------------------------
 * A computed-style-aware DOM cloner. Instead of trusting markup (which on
 * modern sites is a soup of <div>s and atomic CSS classes), it walks the LIVE
 * page and asks the browser what every node actually looks like:
 *
 *   - invisible things (display:none, sr-only, fixed overlays) never make it in
 *   - bold / italic / strike that only exist as CSS become real <strong>/<em>/<s>
 *   - block-vs-inline is recorded, so <span style="display:block"> is a paragraph
 *   - white-space: pre text keeps its line breaks, monospace blocks become <pre>
 *   - lazy images are resolved to their best real URL
 *   - open AND closed shadow roots are flattened
 *   - canvases, inline SVG charts, <video> posters, math (KaTeX / MathJax /
 *     Wikipedia) are converted to something that survives outside the page
 *
 * The result is an inert tree (in a detached document) that Readability and
 * the sanitizer can work on without touching the page.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.capture) return;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MATH_NS = 'http://www.w3.org/1998/Math/MathML';

  const SKIP = new Set([
    'script', 'style', 'noscript', 'template', 'link', 'meta', 'head', 'title', 'base',
    'object', 'embed', 'applet', 'param', 'source', 'track', 'map', 'area',
    'input', 'button', 'select', 'option', 'optgroup', 'textarea', 'datalist', 'output',
    'progress', 'meter', 'dialog', 'frame', 'frameset', 'portal', 'menu',
  ]);

  // Tags we are willing to reproduce verbatim in the inert tree.
  const KNOWN = new Set([
    'a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'blockquote', 'body', 'br',
    'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div',
    'dl', 'dt', 'em', 'figcaption', 'figure', 'font', 'footer', 'form', 'h1', 'h2', 'h3', 'h4',
    'h5', 'h6', 'header', 'hgroup', 'hr', 'i', 'ins', 'kbd', 'label', 'li', 'main', 'mark', 'nav',
    'ol', 'p', 'picture', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'span',
    'strike', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead',
    'time', 'tr', 'tt', 'u', 'ul', 'var', 'wbr', 'fieldset', 'legend', 'big', 'acronym',
  ]);

  const LEGACY_INLINE = new Set(['font', 'big', 'acronym']);

  const INLINE_TAGS = new Set([
    'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd',
    'label', 'mark', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'small', 'span', 'strike', 'strong',
    'sub', 'sup', 'time', 'tt', 'u', 'var', 'big', 'acronym',
  ]);

  const KEEP_ATTRS = [
    'id', 'class', 'title', 'colspan', 'rowspan', 'start', 'reversed', 'datetime', 'lang', 'dir',
    'role', 'rel', 'itemprop', 'itemtype', 'aria-label', 'aria-level', 'cite', 'data-lang',
    'data-language', 'data-tex', 'data-k',
  ];

  const NATURALLY_BOLD = new Set(['strong', 'b', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th', 'dt', 'summary', 'legend']);
  const NATURALLY_ITALIC = new Set(['em', 'i', 'cite', 'dfn', 'var', 'address']);
  const NATURALLY_STRUCK = new Set(['s', 'del', 'strike']);

  const MONO_RE = /mono|courier|consolas|menlo|monaco|source code|fira code|jetbrains|cascadia|inconsolata|\bhack\b|andale|lucida console/i;
  const GUTTER_RE = /(^|[\s_-])(line-?numbers?(-rows)?|linenos?|linenodiv|gutter|lnt|ln-num(ber)?s?|pre-numbering|code-?toolbar|copy(-?(btn|button|code))?|clipboard)([\s_-]|$)/i;
  const AD_FRAME_RE = /doubleclick|googlesyndication|adservice|amazon-adsystem|adnxs|taboola|outbrain|criteo|moatads|\/ads?[/?]|recaptcha|googletagmanager|facebook\.com\/(plugins|tr)|disqus/i;
  const BLOCK_DISPLAY_RE = /^(block|flex|grid|list-item|flow-root|table|table-row|table-cell|table-caption|table-row-group|table-header-group|table-footer-group|-webkit-box)$/;

  const LAZY_ATTRS = [
    'data-src', 'data-original', 'data-actualsrc', 'data-lazy-src', 'data-lazyload', 'data-lazy',
    'data-url', 'data-echo', 'data-hi-res-src', 'data-original-src', 'data-croporisrc',
    'data-full-src', 'data-zoom-src', 'data-large-src', 'data-raw-src', 'data-orig-file',
    'data-canonical-src', 'data-ks-lazyload', 'data-layzr', 'nitro-lazy-src', 'data-image',
    'data-img-src', 'data-backup', 'data-origin', 'data-s', 'data-pin-media',
  ];
  // Attributes that usually point at a better-than-displayed original.
  const HIRES_ATTRS = new Set(['data-original', 'data-hi-res-src', 'data-full-src', 'data-zoom-src', 'data-raw-src', 'data-orig-file', 'data-croporisrc']);
  const PLACEHOLDER_RE = /(^|[/_.-])(blank|spacer|placeholder|loading|lazy(load)?|grey|gray|transparent|1x1|pixel|dot|empty|default[-_]?(img|image)?)\.(gif|png|svg|jpe?g|webp)(\?|$)/i;

  /** Does this computed style keep literal line breaks? ('' when it doesn't, else the mode) */
  const nlMode = (cs) => {
    const c = cs.whiteSpaceCollapse;
    if (c) return c === 'preserve' || c === 'break-spaces' ? 'pre' : c === 'preserve-breaks' ? 'line' : '';
    const w = cs.whiteSpace || '';
    return /^(pre|pre-wrap|break-spaces)$/.test(w) ? 'pre' : w === 'pre-line' ? 'line' : '';
  };

  const toAbs = (url, base) => {
    if (!url) return '';
    try { return new URL(String(url).trim(), base).href; } catch { return ''; }
  };

  const looksLikeUrl = (v) => !!v && v.length > 4 && !/\s/.test(v.trim()) && /^(https?:)?\/\/|^\/|^\.{1,2}\/|^[\w-]+\/[\w-]|\.(jpe?g|png|webp|gif|avif|svg)(\?|$)/i.test(v.trim());

  /** Pick the biggest reasonable candidate out of a srcset string. */
  function bestFromSrcset(srcset, base) {
    if (!srcset) return '';
    let best = '', bestScore = -1;
    // Split on commas that are followed by whitespace + a URL (URLs themselves may contain commas).
    for (const part of srcset.split(/,\s+(?=\S)/)) {
      const m = part.trim().match(/^(\S+)(?:\s+([\d.]+)([wx]))?/);
      if (!m) continue;
      const n = m[2] ? parseFloat(m[2]) : 1;
      let score = m[3] === 'w' ? n : n * 1000;
      if (m[3] === 'w' && n > 2600) score = 2600 - (n - 2600) / 100; // huge originals: don't prefer
      if (score > bestScore) { bestScore = score; best = m[1]; }
    }
    return toAbs(best, base);
  }

  /** Site-specific "give me the big one" rewrites. Conservative on purpose. */
  function upgradeImageUrl(url) {
    try {
      const u = new URL(url);
      const h = u.hostname;
      if (h === 'pbs.twimg.com' && /^\/(media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb|card_img)\//.test(u.pathname)) {
        const ext = u.pathname.match(/\.(jpe?g|png|webp)$/i);
        if (ext) { u.pathname = u.pathname.replace(/\.(jpe?g|png|webp)$/i, ''); u.searchParams.set('format', ext[1].toLowerCase().replace('jpeg', 'jpg')); }
        if (!u.searchParams.get('format')) u.searchParams.set('format', 'jpg');
        const name = u.searchParams.get('name');
        if (!name || /^(small|medium|\d+x\d+|thumb|tiny|mini|240x240|360x360|900x900)$/.test(name)) u.searchParams.set('name', 'large');
        return u.href;
      }
      if (h === 'pbs.twimg.com' && /^\/profile_images\//.test(u.pathname)) {
        return url.replace(/_(normal|bigger|mini|x96|200x200)(\.\w+)$/, '_400x400$2');
      }
      if (h === 'miro.medium.com') {
        return url.replace(/\/resize:fit:(\d+)\//, (m, w) => (+w < 1400 ? '/resize:fit:1400/' : m));
      }
      if (/\.zhimg\.com$/.test(h)) {
        return url.replace(/_(\d{2,4}w|b|hd|qhd|xl|l|m|s|xs)(\.\w+)(\?.*)?$/, '_r$2');
      }
      if (/(^|\.)sinaimg\.cn$/.test(h)) {
        return url.replace(/\/(thumb\d+|orj\d+|mw\d+|bmiddle|small|square|thumbnail|wap\d+)\//, '/large/');
      }
      if (/(^|\.)hdslb\.com$/.test(h)) {
        return url.replace(/@[\w.!-]+$/, '');
      }
    } catch { /* keep as is */ }
    return url;
  }

  function isPlaceholderSrc(img, cur) {
    if (!cur) return true;
    if (/^data:image\/svg/i.test(cur)) return cur.length < 600;        // empty sizing SVGs are tiny; drawings are not
    if (/^data:image\//i.test(cur)) return cur.length < 2500;
    if (PLACEHOLDER_RE.test(cur)) return true;
    if (img.complete && img.naturalWidth > 0 && img.naturalWidth <= 2 && img.naturalHeight <= 2) return true;
    return false;
  }

  /** Resolve an <img> to the best URL we can find. Returns '' when there is none. */
  function resolveImage(img, base, info) {
    base = base || img.baseURI;
    const attrSrc = img.getAttribute('src') || '';
    const cur = img.currentSrc || toAbs(attrSrc, base);
    const placeholder = isPlaceholderSrc(img, cur);
    if (info) info.placeholder = placeholder || !img.complete || !img.naturalWidth;

    let lazy = '', hires = '';
    for (const name of LAZY_ATTRS) {
      const v = img.getAttribute(name);
      if (!looksLikeUrl(v)) continue;
      if (HIRES_ATTRS.has(name) && !hires) hires = toAbs(v, base);
      if (!lazy) lazy = toAbs(v, base);
    }

    let fromSet = bestFromSrcset(img.getAttribute('srcset') || img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset') || '', base);
    if (!fromSet && img.parentElement && img.parentElement.localName === 'picture') {
      // Prefer broadly supported formats, then anything.
      const sources = Array.from(img.parentElement.querySelectorAll('source'));
      const pick = sources.find((s) => !/avif|jxl/.test(s.type || '')) || sources[0];
      if (pick) fromSet = bestFromSrcset(pick.getAttribute('srcset') || pick.getAttribute('data-srcset') || '', base);
    }

    let url = '';
    if (hires) url = hires;
    else if (placeholder && lazy) url = lazy;
    else if (fromSet && (placeholder || !img.currentSrc)) url = fromSet;
    else if (fromSet && img.currentSrc) url = fromSet; // srcset's largest beats the DPR-chosen one for print
    else if (!placeholder) url = cur;
    else url = lazy || fromSet;

    if (!url) {
      // <img src=placeholder><noscript><img src=real></noscript>
      for (const sib of [img.nextElementSibling, img.previousElementSibling, img.parentElement && img.parentElement.nextElementSibling]) {
        if (sib && sib.localName === 'noscript') {
          const m = (sib.textContent || '').match(/<img[^>]+src=["']([^"']+)["']/i);
          if (m) { url = toAbs(m[1].replace(/&amp;/g, '&'), base); break; }
        }
      }
    }
    if (!url && cur && !/^data:/i.test(cur)) url = cur;
    if (!url) return '';
    if (/^blob:/i.test(url)) return blobToData(img) || '';
    if (/^data:/i.test(url)) return /^data:image\//i.test(url) && url.length < 4e6 ? url : '';
    if (!/^https?:/i.test(url)) return '';
    return upgradeImageUrl(url);
  }

  function blobToData(img) {
    try {
      if (!img.naturalWidth) return '';
      const c = document.createElement('canvas');
      const scale = Math.min(1, 2000 / img.naturalWidth);
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.9);
    } catch { return ''; }
  }

  const isEmojiAlt = (alt) => !!alt && alt.length <= 12 && /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(alt);

  function embedInfo(src) {
    let u;
    try { u = new URL(src); } catch { return null; }
    const h = u.hostname.replace(/^www\./, '');
    let m;
    if (/youtube(-nocookie)?\.com$/.test(h) && (m = u.pathname.match(/\/embed\/([\w-]{6,})/))) {
      return { kind: 'YouTube', url: `https://www.youtube.com/watch?v=${m[1]}`, thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` };
    }
    if (h === 'player.vimeo.com' && (m = u.pathname.match(/\/video\/(\d+)/))) return { kind: 'Vimeo', url: `https://vimeo.com/${m[1]}` };
    if (h === 'player.bilibili.com') {
      const bv = u.searchParams.get('bvid'), aid = u.searchParams.get('aid');
      if (bv || aid) return { kind: 'Bilibili', url: `https://www.bilibili.com/video/${bv || 'av' + aid}` };
    }
    if (h === 'platform.twitter.com' && u.searchParams.get('id')) return { kind: 'X', url: `https://x.com/i/status/${u.searchParams.get('id')}` };
    if (h === 'v.qq.com' && u.searchParams.get('vid')) return { kind: '腾讯视频', url: `https://v.qq.com/x/page/${u.searchParams.get('vid')}.html` };
    if (AD_FRAME_RE.test(src)) return null;
    if (!/^https?:$/.test(u.protocol)) return null;
    return { kind: h, url: u.href, generic: true };
  }

  /**
   * @param {Element} root   live element to capture
   * @param {object}  opts
   *   range      Range   – only capture what the range covers
   *   dropFixed  boolean – drop position:fixed subtrees (page chrome)
   *   skip       (el) => boolean        – adapter hook: ignore this subtree
   *   replace    (el, doc) => Node|null|undefined – adapter hook: custom rendering
   *   track      Element[] – when given, block elements are indexed (data-fx) so
   *                          the result can be mapped back to the live page
   * @returns {HTMLElement} wrapper <div> in an inert document
   */
  function capture(root, opts = {}) {
    if (!root) return (opts.doc || document.implementation.createHTMLDocument('')).createElement('div');
    const srcDoc = root.ownerDocument || document;
    const win = srcDoc.defaultView || window;
    const base = srcDoc.baseURI || location.href;
    const doc = opts.doc || document.implementation.createHTMLDocument('');
    const range = opts.range || null;
    const track = opts.track || null;
    const pageUrl = (srcDoc.location && srcDoc.location.href) || base;
    const pageNoHash = pageUrl.split('#')[0];
    const out = doc.createElement('div');
    let budget = opts.maxNodes || 120000;

    const styleOf = (el) => { try { return win.getComputedStyle(el); } catch { return null; } };

    function kidsOf(node) {
      let sr = node.shadowRoot || null;
      if (!sr && node.localName && node.localName.includes('-')) {
        try { sr = globalThis.chrome && chrome.dom && chrome.dom.openOrClosedShadowRoot ? chrome.dom.openOrClosedShadowRoot(node) : null; } catch { sr = null; }
      }
      if (sr) return sr.childNodes;
      if (node.localName === 'slot' && node.assignedNodes) {
        const assigned = node.assignedNodes({ flatten: true });
        if (assigned.length) return assigned;
      }
      return node.childNodes;
    }

    function addText(node, into, ctx) {
      if (ctx.hidden) return;
      let s = node.data;
      if (!s) return;
      if (range) {
        if (!range.intersectsNode(node)) return;
        const a = node === range.startContainer ? range.startOffset : 0;
        const b = node === range.endContainer ? range.endOffset : s.length;
        s = s.slice(a, b);
        if (!s) return;
      }
      if (ctx.nl && s.includes('\n')) {
        s.split('\n').forEach((part, i) => {
          if (i) into.appendChild(doc.createElement('br'));
          if (part) into.appendChild(doc.createTextNode(part));
        });
        return;
      }
      into.appendChild(doc.createTextNode(s));
    }

    function addImage(node, into) {
      const info = {};
      const src = resolveImage(node, base, info);
      if (!src) return;
      let rw = 0, rh = 0, nw = 0, nh = 0;
      if (!info.placeholder) {                                        // sizes of a placeholder would lie
        try { const r = node.getBoundingClientRect(); rw = Math.round(r.width); rh = Math.round(r.height); } catch { /* detached */ }
        nw = node.naturalWidth || 0; nh = node.naturalHeight || 0;
      }
      if (nw && nw <= 3 && nh <= 3) return;                           // tracking pixel
      if (rw > 3 && rh > 3 && /^data:image\/svg|\.svgz?([?#]|$)/i.test(src)) {   // vectors have no meaningful natural size
        const k = Math.max(1, 1600 / rw);
        nw = Math.round(rw * k); nh = Math.round(rh * k);
      }
      if (rw && rh && rw <= 3 && rh <= 3 && nw <= 3) return;
      const alt = (node.getAttribute('alt') || '').trim();
      if (rw && rw <= 36 && rh <= 36 && isEmojiAlt(alt)) {            // emoji rendered as <img>
        into.appendChild(doc.createTextNode(alt));
        return;
      }
      const img = doc.createElement('img');
      img.setAttribute('src', src);
      if (alt) img.setAttribute('alt', alt.slice(0, 400));
      const cls = typeof node.className === 'string' ? node.className : '';
      if (cls) img.setAttribute('class', cls);
      if (nw) { img.setAttribute('data-nw', nw); img.setAttribute('data-nh', nh); }
      if (rw) { img.setAttribute('data-rw', rw); img.setAttribute('data-rh', rh); }
      into.appendChild(img);
    }

    function addMediaFigure(into, { image, label, href, kind }) {
      const fig = doc.createElement('figure');
      fig.setAttribute('data-k', 'media');
      if (image) {
        const img = doc.createElement('img');
        img.setAttribute('src', image);
        fig.appendChild(img);
      }
      const cap = doc.createElement('figcaption');
      if (href) {
        const a = doc.createElement('a');
        a.setAttribute('href', href);
        a.textContent = label;
        cap.appendChild(a);
      } else cap.textContent = label;
      if (kind) cap.setAttribute('data-kind', kind);
      fig.appendChild(cap);
      into.appendChild(fig);
    }

    function addVideo(node, into) {
      let poster = toAbs(node.getAttribute('poster') || '', base);
      if (poster && !/^https?:/i.test(poster)) poster = '';
      if (poster) poster = upgradeImageUrl(poster);
      if (!poster) {
        try {
          if (node.videoWidth) {
            const c = document.createElement('canvas');
            const scale = Math.min(1, 1280 / node.videoWidth);
            c.width = Math.round(node.videoWidth * scale);
            c.height = Math.round(node.videoHeight * scale);
            c.getContext('2d').drawImage(node, 0, 0, c.width, c.height);
            poster = c.toDataURL('image/jpeg', 0.85);
          }
        } catch { poster = ''; }
      }
      let href = node.currentSrc || node.getAttribute('src') || '';
      if (!/^https?:/i.test(href)) href = pageUrl;
      const isGif = node.loop && node.muted && !node.controls;
      addMediaFigure(into, { image: poster, label: isGif ? 'GIF' : '▶ ' + F.t('video', 'Video'), href, kind: 'video' });
    }

    function addIframe(node, into) {
      const src = node.src || node.getAttribute('data-src') || '';
      const info = src && embedInfo(toAbs(src, base));
      if (!info) return;
      if (info.generic) {
        let r = { width: 0, height: 0 };
        try { r = node.getBoundingClientRect(); } catch { /* detached */ }
        if (r.width < 200 || r.height < 100) return;
      }
      addMediaFigure(into, {
        image: info.thumb || '',
        label: (info.generic ? '⧉ ' : '▶ ') + info.kind + (node.title ? ' · ' + node.title.slice(0, 80) : ''),
        href: info.url,
        kind: 'embed',
      });
    }

    function addCanvas(node, into) {
      try {
        if (node.width < 120 || node.height < 80) return;
        const url = node.toDataURL('image/png');
        if (!url || url.length < 200 || url.length > 4e6) return;
        const r = node.getBoundingClientRect();
        const img = doc.createElement('img');
        img.setAttribute('src', url);
        if (r.width) { img.setAttribute('data-rw', Math.round(r.width)); img.setAttribute('data-rh', Math.round(r.height)); }
        into.appendChild(img);
      } catch { /* tainted canvas */ }
    }

    const SVG_PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'visibility', 'display'];
    function addSvg(node, into) {
      try {
        const r = node.getBoundingClientRect();
        if (r.width < 72 || r.height < 48) return;                     // icon
        const srcEls = [node, ...node.querySelectorAll('*')];
        if (srcEls.length > 3500) return;
        for (const u of node.querySelectorAll('use')) {                 // sprite references can't travel
          const ref = u.getAttribute('href') || u.getAttribute('xlink:href') || '';
          if (!ref.startsWith('#') || !node.querySelector(ref.replace(/([^\w#-])/g, '\\$1'))) return;
        }
        const clone = node.cloneNode(true);
        const dstEls = [clone, ...clone.querySelectorAll('*')];
        for (let i = 0; i < srcEls.length; i++) {
          const cs = styleOf(srcEls[i]);
          if (!cs || !dstEls[i] || dstEls[i].namespaceURI !== SVG_NS) continue;
          let css = '';
          for (const p of SVG_PROPS) { const v = cs.getPropertyValue(p); if (v) css += `${p}:${v};`; }
          dstEls[i].setAttribute('style', css);
          dstEls[i].removeAttribute('class');
        }
        clone.querySelectorAll('script, style, foreignObject').forEach((n) => n.remove());
        clone.setAttribute('xmlns', SVG_NS);
        clone.setAttribute('width', Math.round(r.width));
        clone.setAttribute('height', Math.round(r.height));
        const xml = new XMLSerializer().serializeToString(clone);
        if (xml.length > 1.5e6) return;
        const img = doc.createElement('img');
        img.setAttribute('src', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml));
        img.setAttribute('data-rw', Math.round(r.width));
        img.setAttribute('data-rh', Math.round(r.height));
        const label = node.getAttribute('aria-label') || (node.querySelector('title') && node.querySelector('title').textContent) || '';
        if (label) img.setAttribute('alt', label.trim().slice(0, 200));
        into.appendChild(img);
      } catch { /* not worth failing the clip */ }
    }

    function importMath(math, display) {
      const m = doc.importNode(math, true);
      if (display) m.setAttribute('display', 'block');
      return m;
    }

    function mathFromString(str) {
      try {
        const d = new DOMParser().parseFromString(str, 'text/html');
        const m = d.querySelector('math');
        return m ? doc.importNode(m, true) : null;
      } catch { return null; }
    }

    function addTex(into, tex, display) {
      const code = doc.createElement('code');
      code.setAttribute('data-k', 'tex');
      code.textContent = tex.trim();
      if (display) {
        const p = doc.createElement('p');
        p.setAttribute('data-k', 'tex-block');
        p.appendChild(code);
        into.appendChild(p);
      } else into.appendChild(code);
    }

    /** Math renderers. Returns true when the node was handled. */
    function tryMath(node, tag, into) {
      const cl = node.classList;
      if (tag === 'script') {
        const type = node.getAttribute('type') || '';
        if (!/^math\/(tex|asciimath)/i.test(type)) return false;
        const prev = node.previousElementSibling;
        if (prev && (prev.hasAttribute('data-mathml') || /MathJax|mjx/i.test(prev.className + prev.localName))) return true; // already rendered
        addTex(into, node.textContent || '', /mode=display/i.test(type));
        return true;
      }
      const dm = node.getAttribute && node.getAttribute('data-mathml');
      if (dm && dm.includes('<math')) {
        const m = mathFromString(dm);
        if (m) { into.appendChild(m); return true; }
      }
      if (cl && cl.contains('katex')) {
        const m = node.querySelector('math');
        const display = !!(node.closest && node.closest('.katex-display'));
        if (m) { into.appendChild(importMath(m, display)); return true; }
        const ann = node.querySelector('annotation');
        if (ann) { addTex(into, ann.textContent || '', display); return true; }
        return false;
      }
      if (cl && cl.contains('mwe-math-element')) {
        const m = node.querySelector('math');
        if (m) { into.appendChild(importMath(m, m.getAttribute('display') === 'block')); return true; }
        return false;
      }
      if (tag === 'mjx-container') {
        const display = node.getAttribute('display') === 'true' || node.hasAttribute('display');
        const m = node.querySelector('mjx-assistive-mml math');
        if (m) { into.appendChild(importMath(m, display && node.getAttribute('display') !== 'false')); return true; }
        const svg = node.querySelector('svg');
        if (svg) { const before = into.childNodes.length; addSvg(svg, into); if (into.childNodes.length > before) return true; }
        const label = node.getAttribute('aria-label') || node.getAttribute('data-latex') || node.getAttribute('data-tex') || '';
        if (label) { addTex(into, label, false); }
        return true;
      }
      if (cl && (cl.contains('MathJax_Preview') || cl.contains('MJX_Assistive_MathML'))) return true;
      return false;
    }

    function codeLang(node) {
      const probe = [node, node.firstElementChild, node.parentElement, node.parentElement && node.parentElement.parentElement];
      for (const el of probe) {
        if (!el || !el.getAttribute) continue;
        const d = el.getAttribute('data-lang') || el.getAttribute('data-language') || el.getAttribute('lang');
        if (d && /^[\w+#.-]{1,20}$/.test(d) && !/^(zh|en|ja|ko)(-|$)/i.test(d)) return d.toLowerCase();
        const cls = typeof el.className === 'string' ? el.className : '';
        const m = cls.match(/(?:^|\s)(?:lang(?:uage)?-|highlight-source-|brush:\s*|hljs\s+)([\w+#-]{1,20})(?=\s|$)/i);
        if (m && !/^(none|plain|text|plaintext|hljs)$/i.test(m[1])) return m[1].toLowerCase();
      }
      return '';
    }

    function addCodeBlock(node, into) {
      let text = '';
      const walkPre = (n) => {
        if (n.nodeType === 3) { text += n.data; return; }
        if (n.nodeType !== 1) return;
        const t = n.localName;
        if (t === 'br') { text += '\n'; return; }
        if (SKIP.has(t) || t === 'svg') return;
        const c = styleOf(n);
        if (c && c.display === 'none') return;
        if (n !== node) {
          const cls = typeof n.className === 'string' ? n.className : '';
          const own = n.textContent || '';
          const numeric = own.trim() !== '' && /^[\s\d]*$/.test(own);
          if (numeric && (GUTTER_RE.test(cls) || (c && c.userSelect === 'none') || n.hasAttribute('data-line-number'))) return;
          if (GUTTER_RE.test(cls) && own.length < 48) return;
        }
        const block = n !== node && c && BLOCK_DISPLAY_RE.test(c.display) && !/^table-cell$/.test(c.display);
        if (block && text && !text.endsWith('\n')) text += '\n';
        for (const k of kidsOf(n)) walkPre(k);
        if (block && text && !text.endsWith('\n')) text += '\n';
      };
      walkPre(node);
      text = text.replace(/ /g, ' ').replace(/\r\n?/g, '\n').replace(/^\n+/, '').replace(/\s+$/, '');
      if (!text) return;
      const pre = doc.createElement('pre');
      const lang = codeLang(node);
      if (lang) pre.setAttribute('data-lang', lang);
      const code = doc.createElement('code');
      code.textContent = text;
      pre.appendChild(code);
      into.appendChild(pre);
    }

    function isSrOnly(cs) {
      if (cs.position !== 'absolute' && cs.position !== 'fixed') return false;
      if (cs.clipPath === 'inset(50%)' || cs.clipPath === 'inset(100%)') return true;
      const clip = cs.clip;
      if (clip && /^rect\(\s*(0(px)?|1px)[,\s]+(0(px)?|1px)[,\s]+(0(px)?|1px)[,\s]+(0(px)?|1px)\s*\)$/.test(clip)) return true;
      if (cs.overflow === 'hidden' && parseFloat(cs.width) <= 1 && parseFloat(cs.height) <= 1) return true;
      return false;
    }

    function walk(node, into, ctx) {
      if (node.nodeType === 3) { addText(node, into, ctx); return; }
      if (node.nodeType !== 1 || budget-- <= 0) return;
      if (range && !range.intersectsNode(node)) return;
      const tag = node.localName;
      if (tag === 'script') { tryMath(node, tag, into); return; }
      if (SKIP.has(tag)) return;
      if (opts.skip && opts.skip(node)) return;
      if (opts.replace) {
        const r = opts.replace(node, doc);
        if (r !== undefined) { if (r) into.appendChild(r); return; }
      }
      const ns = node.namespaceURI;
      if (ns === SVG_NS) { if (tag === 'svg' && !ctx.hidden) addSvg(node, into); return; }
      if (ns === MATH_NS) { if (tag === 'math') into.appendChild(importMath(node, node.getAttribute('display') === 'block')); return; }

      const cs = styleOf(node);
      const display = cs ? cs.display : '';
      if (display === 'none') return;
      const rendered = !!display;
      if (rendered) {
        if (node !== root && isSrOnly(cs)) return;
        if (opts.dropFixed && node !== root && (cs.position === 'fixed')) return;
      }
      if (node.getAttribute('aria-hidden') === 'true' && node !== root && !(node.classList && node.classList.contains('katex-html'))) {
        if ((node.textContent || '').length < 200 && !node.querySelector('img, picture, video, canvas, math')) return;
      }
      if (tryMath(node, tag, into)) return;

      const hidden = rendered ? (cs.visibility === 'hidden' || cs.visibility === 'collapse') : ctx.hidden;

      switch (tag) {
        case 'br': into.appendChild(doc.createElement('br')); return;
        case 'wbr': return;
        case 'hr': if (!hidden) into.appendChild(doc.createElement('hr')); return;
        case 'img': if (!hidden) addImage(node, into); return;
        case 'video': if (!hidden) addVideo(node, into); return;
        case 'audio': return;
        case 'canvas': if (!hidden) addCanvas(node, into); return;
        case 'iframe': if (!hidden) addIframe(node, into); return;
        case 'pre': if (!hidden) addCodeBlock(node, into); return;
        default:
      }

      const blockish = rendered ? BLOCK_DISPLAY_RE.test(display) : !INLINE_TAGS.has(tag);
      const nl = rendered ? nlMode(cs) : '';
      const keepsNl = !!nl;
      // A monospace block that preserves whitespace is a code block, whatever its tag.
      if (rendered && nl === 'pre' && blockish && tag !== 'p' && MONO_RE.test(cs.fontFamily || '')) {
        const t = node.textContent || '';
        if (t.includes('\n') || tag === 'code' || t.length > 60) { if (!hidden) addCodeBlock(node, into); return; }
      }

      // <font>, <big>, <acronym>, <tt> … become plain spans: Readability does not count them as phrasing content.
      const el = doc.createElement(LEGACY_INLINE.has(tag) ? (blockish ? 'div' : 'span') : KNOWN.has(tag) ? tag : blockish ? 'div' : 'span');
      for (const name of KEEP_ATTRS) {
        const v = node.getAttribute(name);
        if (v != null && v !== '') el.setAttribute(name, v.length > 300 ? v.slice(0, 300) : v);
      }
      if (tag === 'a') {
        const href = node.href && typeof node.href === 'string' ? node.href : toAbs(node.getAttribute('href') || '', base);
        if (href && /^(https?:|mailto:|tel:)/i.test(href) && href.split('#')[0] !== pageNoHash) el.setAttribute('href', href);
        else if (href && /^(https?:)/i.test(href) && !href.includes('#')) el.setAttribute('href', href);
      } else if (tag === 'ol' && node.getAttribute('type')) el.setAttribute('type', node.getAttribute('type'));
      else if (tag === 'li' && node.getAttribute('value')) el.setAttribute('value', node.getAttribute('value'));
      else if (node.getAttribute('role') === 'heading' && !/^h[1-6]$/.test(tag)) el.setAttribute('data-fh', node.getAttribute('aria-level') || '2');

      const next = { bold: ctx.bold, italic: ctx.italic, strike: ctx.strike, nl: ctx.nl, hidden };
      if (rendered) {
        if (display === 'contents') el.setAttribute('data-fd', 'c');
        else if (blockish !== !INLINE_TAGS.has(tag) || !KNOWN.has(tag)) el.setAttribute('data-fd', blockish ? 'b' : 'i');
        else if (!blockish && !INLINE_TAGS.has(tag)) el.setAttribute('data-fd', 'i');

        const leafish = !blockish || !Array.from(node.children).some((c) => { const s = styleOf(c); return s && BLOCK_DISPLAY_RE.test(s.display); });
        const weight = parseInt(cs.fontWeight, 10) || 400;
        const bold = weight >= 600;
        if (bold && !ctx.bold && !NATURALLY_BOLD.has(tag) && leafish) el.setAttribute('data-fb', '1');
        next.bold = bold;
        const italic = cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique');
        if (italic && !ctx.italic && !NATURALLY_ITALIC.has(tag) && leafish) el.setAttribute('data-fi', '1');
        next.italic = italic;
        const struck = (cs.textDecorationLine || '').includes('line-through');
        if (struck && !ctx.strike && !NATURALLY_STRUCK.has(tag) && leafish) el.setAttribute('data-fs', '1');
        next.strike = struck || ctx.strike;
        if (!blockish && tag !== 'sup' && tag !== 'sub') {
          if (cs.verticalAlign === 'super') el.setAttribute('data-fv', 'sup');
          else if (cs.verticalAlign === 'sub') el.setAttribute('data-fv', 'sub');
        }
        next.nl = keepsNl;
        if (blockish && track && track.length < 20000) { el.setAttribute('data-fx', track.length); track.push(node); }
      }

      for (const k of kidsOf(node)) walk(k, el, next);

      // CSS background used as a content image (hero photos, slides …)
      if (rendered && !hidden && !el.firstChild) {
        const bg = cs.backgroundImage;
        if (bg && bg.startsWith('url(')) {
          const m = bg.match(/^url\(["']?(.*?)["']?\)/);
          const url = m && toAbs(m[1], base);
          if (url && /^https?:/i.test(url) && !/\.svg(\?|$)/i.test(url)) {
            let r = { width: 0, height: 0 };
            try { r = node.getBoundingClientRect(); } catch { /* detached */ }
            if (r.width >= 200 && r.height >= 120) {
              const img = doc.createElement('img');
              img.setAttribute('src', upgradeImageUrl(url));
              img.setAttribute('data-rw', Math.round(r.width));
              img.setAttribute('data-rh', Math.round(r.height));
              img.setAttribute('data-bg', '1');
              const label = node.getAttribute('aria-label');
              if (label) img.setAttribute('alt', label);
              el.appendChild(img);
            }
          }
        }
      }

      if (!el.firstChild && !/^(td|th|col|colgroup)$/.test(tag)) return; // empty wrappers are noise
      into.appendChild(el);
    }

    const ctx0 = { bold: false, italic: false, strike: false, nl: false, hidden: false };
    // Start from the ancestors' effective state so a bold root isn't double-wrapped.
    const rcs = root.parentElement ? styleOf(root.parentElement) : null;
    if (rcs && rcs.display) {
      ctx0.bold = (parseInt(rcs.fontWeight, 10) || 400) >= 600;
      ctx0.italic = rcs.fontStyle === 'italic';
      ctx0.nl = !!nlMode(rcs);
    }
    walk(root, out, ctx0);
    return out;
  }

  F.t = F.t || ((key, fallback) => fallback);
  F.capture = capture;
  F.resolveImage = resolveImage;
  F.upgradeImageUrl = upgradeImageUrl;
  F.toAbs = toAbs;
})();
