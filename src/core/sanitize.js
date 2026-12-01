/*
 * ClipCrab · sanitize
 * ---------------------------------------------------------------------------
 * Turns a captured tree (see capture.js) or any untrusted HTML fragment into
 * a small, strict, print-friendly vocabulary:
 *
 *   p  h2-h6  blockquote  pre>code  ul/ol>li  dl  table  figure>img+figcaption  hr
 *   a  strong  em  s  u  mark  sub  sup  code  kbd  ruby  br  math
 *
 * Everything else is unwrapped or dropped. No class, no style, no script, no
 * event handler survives. The same pass normalises structure (div soup becomes
 * paragraphs, loose inline runs get wrapped, <br><br> becomes a paragraph
 * break, image-only paragraphs become figures) so that the reader's CSS only
 * ever has to deal with clean, predictable markup.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.sanitize) return;

  const MATH_NS = 'http://www.w3.org/1998/Math/MathML';

  const DROP = new Set([
    'script', 'style', 'noscript', 'template', 'link', 'meta', 'head', 'title', 'base', 'iframe',
    'object', 'embed', 'applet', 'param', 'source', 'track', 'map', 'area', 'input', 'button',
    'select', 'option', 'optgroup', 'textarea', 'datalist', 'output', 'progress', 'meter', 'dialog',
    'frame', 'frameset', 'canvas', 'svg', 'video', 'audio', 'nav', 'wbr', 'rp',
  ]);
  const RENAME = { b: 'strong', i: 'em', strike: 's', del: 's', tt: 'code', acronym: 'abbr', dfn: 'em', big: 'span', font: 'span', center: 'div', dir: 'ul', menu: 'ul', samp: 'code', var: 'em', ins: 'u', q: 'span', bdi: 'span', bdo: 'span', label: 'span', legend: 'strong', address: 'div' };
  const INLINE_KEEP = new Set(['a', 'strong', 'em', 'u', 's', 'mark', 'sub', 'sup', 'small', 'abbr', 'cite', 'code', 'kbd', 'time', 'ruby', 'rt']);
  const BLOCK_KEEP = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col', 'figure', 'figcaption']);
  const CONTAINER = new Set(['div', 'p', 'section', 'article', 'main', 'header', 'footer', 'aside', 'form', 'fieldset', 'details', 'body', 'hgroup', 'search', 'html']);
  const BLOCK_NODE = new Set(['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'dl', 'table', 'figure', 'hr', 'li', 'dt', 'dd']);
  // Structural hooks adapters may use. Elements carrying one are never unwrapped.
  const K_ALLOWED = new Set(['media', 'tex', 'tex-block', 'post', 'post-head', 'quote', 'card', 'card-body', 'gallery', 'caption', 'meta', 'answer', 'answer-head', 'lead', 'sep']);
  const K_INLINE = new Set(['tex']);

  const MATH_TAGS = new Set(['math', 'mrow', 'mi', 'mn', 'mo', 'ms', 'mtext', 'mspace', 'msup', 'msub', 'msubsup', 'mfrac', 'msqrt', 'mroot', 'munder', 'mover', 'munderover', 'mtable', 'mtr', 'mtd', 'mlabeledtr', 'mstyle', 'mpadded', 'mphantom', 'menclose', 'mfenced', 'mmultiscripts', 'mprescripts', 'none', 'semantics', 'merror', 'maction']);
  const MATH_ATTRS = new Set(['display', 'mathvariant', 'stretchy', 'fence', 'separator', 'lspace', 'rspace', 'linethickness', 'columnalign', 'rowalign', 'columnspacing', 'rowspacing', 'accent', 'accentunder', 'movablelimits', 'largeop', 'symmetric', 'displaystyle', 'scriptlevel', 'minsize', 'maxsize', 'width', 'height', 'depth', 'open', 'close', 'separators', 'notation', 'form', 'columnlines', 'rowlines', 'frame', 'mathsize']);

  const ZW_RE = /[​‌⁠﻿]/g;
  const FILE_CAPTION_RE = /^[\w\-. ()\[\]@+~]{1,120}\.(webp|png|jpe?g|gif|svg|avif|bmp|heic|tiff?)$/i;

  const isEl = (n, tag) => n && n.nodeType === 1 && (!tag || n.localName === tag);
  const isBlankNode = (n) => (n.nodeType === 3 ? !n.data.replace(/ /g, ' ').trim() : n.nodeType === 1 && n.localName === 'br');
  const isBlockNode = (n) => n.nodeType === 1 && BLOCK_NODE.has(n.localName) && !(n.hasAttribute('data-k') && K_INLINE.has(n.getAttribute('data-k')));
  const isBigImg = (n) => isEl(n, 'img') && n.getAttribute('data-size') !== 'inline';
  const hasContent = (el) => !!(el.textContent || '').replace(/[\s ]/g, '') || !!el.querySelector('img, math, hr');
  const intAttr = (v, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= min && n <= max ? String(n) : ''; };

  function safeHref(href) {
    if (!href) return '';
    href = String(href).trim();
    return /^(https?:\/\/|mailto:|tel:)/i.test(href) && href.length < 2500 ? href : '';
  }

  function imageKey(src) {
    if (!src) return '';
    if (src.startsWith('data:')) return src.slice(0, 96) + src.length;
    try {
      const u = new URL(src);
      if (u.hostname === 'pbs.twimg.com') return u.hostname + u.pathname.replace(/\.\w+$/, '');
      return u.hostname + u.pathname;
    } catch { return src; }
  }

  function sanitize(src, opts = {}) {
    const doc = document.implementation.createHTMLDocument('');
    const root = doc.createElement('div');
    const mk = (tag) => doc.createElement(tag);

    function addText(out, data) {
      let s = data.replace(ZW_RE, '').replace(/[ \t\r\n\f]+/g, ' ');
      if (!s) return;
      const last = out.lastChild;
      if (last && last.nodeType === 3) {
        if (s[0] === ' ' && last.data.endsWith(' ')) s = s.slice(1);
        last.data += s;
      } else out.appendChild(doc.createTextNode(s));
    }

    function cleanMath(n) {
      const tag = n.localName;
      if (tag === 'annotation' || tag === 'annotation-xml') return null;
      if (!MATH_TAGS.has(tag)) return null;
      const el = doc.createElementNS(MATH_NS, tag);
      for (const a of Array.from(n.attributes)) if (MATH_ATTRS.has(a.name)) el.setAttribute(a.name, a.value.slice(0, 60));
      for (const c of Array.from(n.childNodes)) {
        if (c.nodeType === 3) el.appendChild(doc.createTextNode(c.data));
        else if (c.nodeType === 1) { const k = cleanMath(c); if (k) el.appendChild(k); }
      }
      return el;
    }

    function cleanImg(n) {
      const src = (n.getAttribute('src') || '').trim();
      if (!/^(https?:\/\/|data:image\/)/i.test(src)) return null;
      const img = mk('img');
      img.setAttribute('src', src);
      const alt = (n.getAttribute('alt') || '').replace(/\s+/g, ' ').trim();
      if (alt && !/^(image|img|photo|picture|图片|图像|照片)$/i.test(alt) && !FILE_CAPTION_RE.test(alt)) img.setAttribute('alt', alt.slice(0, 400));
      else img.setAttribute('alt', '');
      const num = (name) => parseInt(n.getAttribute(name), 10) || 0;
      const size = n.getAttribute('data-size');
      if (size === 'inline' || size === 'fit') {                         // already sanitised once
        img.setAttribute('data-size', size);
        if (num('width')) { img.setAttribute('width', num('width')); if (num('height')) img.setAttribute('height', num('height')); }
        return img;
      }
      const nw = num('data-nw') || (n.hasAttribute('data-rw') ? 0 : num('width')), nh = num('data-nh') || (n.hasAttribute('data-rw') ? 0 : num('height'));
      const rw = num('data-rw'), rh = num('data-rh');
      const inline = rw ? rw <= 72 && rh <= 72 : nw > 0 && nw <= 40 && nh <= 40;
      if (inline) {
        img.setAttribute('data-size', 'inline');
        img.setAttribute('width', rw || nw);
        img.setAttribute('height', rh || nh);
      } else if (rw && rh && rw < 440 && !n.hasAttribute('data-bg')) {  // deliberately small on the page: keep it small
        img.setAttribute('data-size', 'fit');
        img.setAttribute('width', rw);
        img.setAttribute('height', rh);
      } else if (nw && nh) {
        img.setAttribute('width', nw);
        img.setAttribute('height', nh);
      } else if (rw && rh) {
        img.setAttribute('width', rw);
        img.setAttribute('height', rh);
      }
      return img;
    }

    const figureOf = (img) => { const f = mk('figure'); f.appendChild(img); return f; };

    /** Split an inline run into paragraphs / figures. */
    function paragraphs(run) {
      const out = [];
      let cur = [];
      const flush = () => {
        while (cur.length && isBlankNode(cur[0])) cur.shift();
        while (cur.length && isBlankNode(cur[cur.length - 1])) cur.pop();
        if (cur.length) {
          const p = mk('p');
          p.append(...cur);
          if (p.firstChild.nodeType === 3) p.firstChild.data = p.firstChild.data.replace(/^[\s ]+/, '');
          if (p.lastChild.nodeType === 3) p.lastChild.data = p.lastChild.data.replace(/[\s ]+$/, '');
          if (hasContent(p)) out.push(p);
        }
        cur = [];
      };
      let brs = 0;
      for (const n of run) {
        if (isEl(n, 'br')) {
          if (++brs >= 2) { flush(); } else cur.push(n);
          continue;
        }
        if (n.nodeType === 3 && !n.data.trim()) { cur.push(n); continue; }
        brs = 0;
        if (isBigImg(n)) { flush(); out.push(figureOf(n)); continue; }
        cur.push(n);
      }
      flush();
      return out;
    }

    function trimInline(c) {
      while (c.firstChild && isBlankNode(c.firstChild)) c.firstChild.remove();
      while (c.lastChild && isBlankNode(c.lastChild)) c.lastChild.remove();
      if (c.firstChild && c.firstChild.nodeType === 3) c.firstChild.data = c.firstChild.data.replace(/^[\s ]+/, '');
      if (c.lastChild && c.lastChild.nodeType === 3) c.lastChild.data = c.lastChild.data.replace(/[\s ]+$/, '');
    }

    /** Make a container hold either only inline content, or only blocks. */
    function finishFlow(c, loose) {
      const kids = Array.from(c.childNodes);
      if (!loose && !kids.some(isBlockNode) && !kids.some(isBigImg)) { trimInline(c); return; }
      const res = [];
      let run = [];
      const flush = () => { if (run.length) { res.push(...paragraphs(run)); run = []; } };
      for (const k of kids) {
        if (!isBlockNode(k)) { run.push(k); continue; }
        flush();
        if (k.localName === 'div' && !k.hasAttribute('data-k')) res.push(...Array.from(k.childNodes));
        else res.push(k);
      }
      flush();
      c.replaceChildren(...res);
    }

    /** Replace block children by their inline content (used for headings, links …). */
    function flattenInline(el) {
      let guard = 0;
      let blk;
      while ((blk = Array.from(el.querySelectorAll('*')).find((n) => isBlockNode(n) || n.localName === 'figcaption')) && guard++ < 500) {
        const frag = doc.createDocumentFragment();
        frag.append(' ', ...Array.from(blk.childNodes), ' ');
        blk.replaceWith(frag);
      }
      el.normalize();
      for (const t of Array.from(el.childNodes)) if (t.nodeType === 3) t.data = t.data.replace(/\s{2,}/g, ' ');
      trimInline(el);
    }

    const unwrap = (el) => { el.replaceWith(...Array.from(el.childNodes)); };

    function cleanList(el) {
      let lastLi = null;
      for (const c of Array.from(el.childNodes)) {
        if (isEl(c, 'li')) {
          if (!hasContent(c)) c.remove(); else lastLi = c;
        } else if (isEl(c, 'ul') || isEl(c, 'ol')) {
          if (lastLi) lastLi.appendChild(c);
          else { const li = mk('li'); c.replaceWith(li); li.appendChild(c); lastLi = li; }
        } else if (c.nodeType === 1 || (c.nodeType === 3 && c.data.trim())) {
          const li = mk('li');
          c.replaceWith(li);
          if (isEl(c, 'div') || isEl(c, 'p')) li.append(...Array.from(c.childNodes)); else li.appendChild(c);
          if (!hasContent(li)) li.remove(); else lastLi = li;
        } else c.remove();
      }
      return el.firstElementChild ? el : null;
    }

    function cleanTable(t) {
      // Enforce a parser-proof skeleton.
      const fix = (parent, allowed) => {
        for (const c of Array.from(parent.childNodes)) if (!(c.nodeType === 1 && allowed.has(c.localName))) c.remove();
      };
      fix(t, new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'tr']));
      for (const sec of Array.from(t.children)) {
        if (/^(thead|tbody|tfoot)$/.test(sec.localName)) fix(sec, new Set(['tr']));
        else if (sec.localName === 'colgroup') fix(sec, new Set(['col']));
      }
      const rows = Array.from(t.querySelectorAll('tr')).filter((r) => r.closest('table') === t);
      let maxCols = 0;
      for (const r of rows) {
        fix(r, new Set(['td', 'th']));
        const cells = Array.from(r.children);
        if (!cells.some(hasContent)) { r.remove(); continue; }
        let cols = 0;
        for (const c of cells) cols += parseInt(c.getAttribute('colspan'), 10) || 1;
        maxCols = Math.max(maxCols, cols);
      }
      for (const sec of Array.from(t.children)) if (/^(thead|tbody|tfoot)$/.test(sec.localName) && !sec.firstElementChild) sec.remove();
      const live = Array.from(t.querySelectorAll('tr')).filter((r) => r.closest('table') === t);
      if (!live.length) return null;
      // Layout tables – one column, one header-less row, or tables nested in cells – are not data: dissolve them.
      const layout = maxCols <= 1 || (live.length === 1 && !t.querySelector('th')) || !!t.querySelector('table');
      if (layout) {
        const div = mk('div');
        const cap = t.querySelector(':scope > caption');
        if (cap && hasContent(cap)) { const p = mk('p'); p.setAttribute('data-k', 'caption'); p.append(...Array.from(cap.childNodes)); div.appendChild(p); }
        for (const r of live) for (const c of Array.from(r.children)) { const d = mk('div'); d.append(...Array.from(c.childNodes)); finishFlow(d, true); div.appendChild(d); }
        finishFlow(div, true);
        return div;
      }
      return t;
    }

    function cleanFigure(el) {
      if (el.getAttribute('data-k') === 'media') {
        const img = el.querySelector('img');
        const cap = el.querySelector('figcaption');
        el.replaceChildren(...[img, cap].filter(Boolean));
        if (img) img.removeAttribute('data-size');
        return el.firstChild ? el : null;
      }
      const imgs = Array.from(el.querySelectorAll('img')).filter((im) => im.getAttribute('data-size') !== 'inline');
      let cap = el.querySelector('figcaption');
      const heavy = el.querySelector('pre, table, blockquote, ul, ol, h1, h2, h3, h4, h5, h6, figure');
      if (!imgs.length || heavy) {
        const div = mk('div');
        for (const c of Array.from(el.childNodes)) {
          if (isEl(c, 'figcaption')) {
            if (hasContent(c)) { const p = mk('p'); p.setAttribute('data-k', 'caption'); p.append(...Array.from(c.childNodes)); div.appendChild(p); }
          } else div.appendChild(c);
        }
        finishFlow(div, true);
        return div.firstChild ? div : null;
      }
      if (cap) { cap.remove(); flattenInline(cap); }
      imgs.forEach((im) => im.remove());
      const rest = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if ((!cap || !hasContent(cap)) && rest && rest.length <= 400) { cap = mk('figcaption'); cap.textContent = rest; }
      el.replaceChildren(...imgs);
      if (cap && hasContent(cap)) el.appendChild(cap);
      if (imgs.length > 1) el.setAttribute('data-k', 'gallery');
      return el;
    }

    /** Post-processing for one freshly built element. Returns the node to keep (or null). */
    function finish(el, tag) {
      switch (tag) {
        case 'a': {
          if (!el.getAttribute('href')) return el.childNodes.length ? [...el.childNodes] : null;
          el.querySelectorAll('a').forEach(unwrap);
          const kids = Array.from(el.childNodes).filter((n) => !isBlankNode(n));
          if (!kids.length) return null;
          if (kids.every((n) => isEl(n, 'img'))) return kids;              // image links: keep the image
          if (kids.some(isBlockNode)) return [...el.childNodes];            // block links: drop the link, keep content
          return hasContent(el) ? el : null;
        }
        case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
          const imgs = Array.from(el.querySelectorAll('img')).filter(isBigImg);
          flattenInline(el);
          // permalink furniture: "Heading #", "Heading ¶", a zero-width space left by an anchor
          for (const a of Array.from(el.querySelectorAll('a'))) if (/^[#¶§\s​-‍﻿]*$/.test(a.textContent) && !a.querySelector('img')) a.remove();
          for (let last = el.lastChild; last && last.nodeType === 3; last = el.lastChild) {
            const trimmed = last.data.replace(/[​-‍﻿]/g, '').replace(/\s+[#¶§]\s*$/, '').replace(/\s+$/, '');
            if (trimmed) { last.data = trimmed; break; }
            last.remove();
          }
          if (!(el.textContent || '').trim()) return imgs.length ? imgs : null;
          imgs.forEach((im) => im.remove());
          return imgs.length ? [...imgs, el] : el;
        }
        case 'div': {
          if (el.getAttribute('data-k') === 'card') {                      // fixed shape: [img] + body
            const img = el.querySelector('img');
            const body = el.querySelector('[data-k="card-body"]');
            if (img) { img.removeAttribute('data-size'); img.removeAttribute('width'); img.removeAttribute('height'); }
            el.replaceChildren(...[img, body].filter(Boolean));
            return body ? el : null;
          }
          finishFlow(el, true);
          return el.firstChild ? el : null;
        }
        case 'blockquote': finishFlow(el, true); return el.firstChild ? el : null;
        case 'li': case 'td': case 'th': case 'dd': finishFlow(el, false); return el;
        case 'dt': case 'caption': flattenInline(el); return hasContent(el) ? el : null;
        case 'figcaption': finishFlow(el, false); return el;
        case 'ul': case 'ol': return cleanList(el);
        case 'dl': for (const c of Array.from(el.childNodes)) if (!(c.nodeType === 1 && /^(dt|dd)$/.test(c.localName))) c.remove(); return el.firstChild ? el : null;
        case 'table': return cleanTable(el);
        case 'figure': return cleanFigure(el);
        case 'thead': case 'tbody': case 'tfoot': case 'tr': case 'colgroup': case 'col': return el;
        case 'ruby': return hasContent(el) ? el : null;
        default:
          return hasContent(el) ? el : null;                                // inline: drop when empty
      }
    }

    function element(n, out) {
      if (n.namespaceURI === MATH_NS) { if (n.localName === 'math') { const m = cleanMath(n); if (m) out.appendChild(m); } return; }
      let tag = n.localName;
      if (DROP.has(tag)) return;
      tag = RENAME[tag] || tag;
      switch (tag) {
        case 'br': out.appendChild(mk('br')); return;
        case 'hr': out.appendChild(mk('hr')); return;
        case 'img': { const im = cleanImg(n); if (im) out.appendChild(im); return; }
        case 'picture': build(n, out); return;
        case 'pre': {
          const text = (n.textContent || '').replace(/ /g, ' ').replace(/^\n+/, '').replace(/\s+$/, '');
          if (!text) return;
          const pre = mk('pre');
          const lang = n.getAttribute('data-lang');
          if (lang && /^[\w+#.-]{1,20}$/.test(lang)) pre.setAttribute('data-lang', lang);
          const code = mk('code');
          code.textContent = text;
          pre.appendChild(code);
          out.appendChild(pre);
          return;
        }
        case 'summary': tag = 'div'; n.setAttribute('data-fb', '1'); break;
        default:
      }
      const fh = n.getAttribute('data-fh');
      if (fh) tag = 'h' + (intAttr(fh, 1, 6) || '2');
      const k = n.getAttribute('data-k');
      const fd = n.getAttribute('data-fd');
      const keepK = k && K_ALLOWED.has(k);

      let el = null;
      let holder = null;                                    // optional block wrapper for display:block inlines
      if (keepK) el = mk(BLOCK_KEEP.has(tag) || INLINE_KEEP.has(tag) ? tag : K_INLINE.has(k) ? 'span' : tag === 'p' ? 'p' : 'div');
      else if (BLOCK_KEEP.has(tag)) el = mk(tag);
      else if (INLINE_KEEP.has(tag)) { el = mk(tag); if (fd === 'b') holder = mk('div'); }
      else if (CONTAINER.has(tag)) el = fd === 'i' || fd === 'c' ? null : mk('div');
      else el = fd === 'b' ? mk('div') : null;

      if (el) {
        if (keepK) el.setAttribute('data-k', k);
        if (tag === 'a') { const h = safeHref(n.getAttribute('href')); if (h) el.setAttribute('href', h); }
        else if (tag === 'td' || tag === 'th') {
          const cs = intAttr(n.getAttribute('colspan'), 2, 60), rs = intAttr(n.getAttribute('rowspan'), 2, 200);
          if (cs) el.setAttribute('colspan', cs);
          if (rs) el.setAttribute('rowspan', rs);
        } else if (tag === 'ol') {
          const st = intAttr(n.getAttribute('start'), -9999, 99999);
          if (st && st !== '1') el.setAttribute('start', st);
          if (n.hasAttribute('reversed')) el.setAttribute('reversed', '');
          if (/^[1aAiI]$/.test(n.getAttribute('type') || '')) el.setAttribute('type', n.getAttribute('type'));
        } else if (tag === 'li') { const v = intAttr(n.getAttribute('value'), -9999, 99999); if (v) el.setAttribute('value', v); }
        else if (tag === 'time') { const d = n.getAttribute('datetime'); if (d) el.setAttribute('datetime', d.slice(0, 40)); }
        else if (tag === 'abbr') { const t = n.getAttribute('title'); if (t) el.setAttribute('title', t.slice(0, 200)); }
        else if (tag === 'figcaption') { const kd = n.getAttribute('data-kind'); if (kd && /^[a-z]{1,12}$/.test(kd)) el.setAttribute('data-kind', kd); }
        const dir = n.getAttribute('dir');
        if (dir === 'rtl' && (BLOCK_KEEP.has(tag) || CONTAINER.has(tag))) el.setAttribute('dir', 'rtl');
      }

      // CSS-only formatting, made real.
      let inner = el || out;
      const wraps = [];
      if (n.hasAttribute('data-fb') && !/^(strong|h[1-6]|th|dt)$/.test(tag)) wraps.push('strong');
      if (n.hasAttribute('data-fi') && tag !== 'em' && tag !== 'cite') wraps.push('em');
      if (n.hasAttribute('data-fs') && tag !== 's') wraps.push('s');
      const fv = n.getAttribute('data-fv');
      if (fv === 'sup' || fv === 'sub') wraps.push(fv);
      const wrapEls = wraps.map((w) => { const we = mk(w); inner.appendChild(we); inner = we; return we; });

      build(n, inner);

      for (let i = wrapEls.length - 1; i >= 0; i--) if (!hasContent(wrapEls[i])) wrapEls[i].remove();
      if (!el) return;
      const done = finish(el, el.localName);
      if (!done) return;
      const nodes = Array.isArray(done) ? done : [done];
      if (holder) { holder.append(...nodes); finishFlow(holder, true); if (holder.firstChild) out.appendChild(holder); }
      else out.append(...nodes);
    }

    function build(srcParent, out) {
      for (const n of Array.from(srcParent.childNodes)) {
        if (n.nodeType === 3) addText(out, n.data);
        else if (n.nodeType === 1) element(n, out);
      }
    }

    function postClean() {
      // 0. blocks trapped inside inline formatting (<b><h3>…</h3></b>): the parser would tear those apart
      const BLOCKS = 'h1, h2, h3, h4, h5, h6, p, div, ul, ol, dl, table, pre, blockquote, figure, hr';
      const INLINE = /^(strong|em|u|s|mark|small|sub|sup|cite|abbr|code|kbd|a|time)$/;
      for (const blk of Array.from(root.querySelectorAll(BLOCKS))) {
        for (let p = blk.parentElement, n = 0; p && p !== root && INLINE.test(p.localName) && n < 12; n++) {
          if (p.localName === 'code' && p.parentElement && p.parentElement.localName === 'pre') break;
          const up = p.parentElement;
          p.replaceWith(...Array.from(p.childNodes));
          p = up;
        }
      }
      for (const para of Array.from(root.querySelectorAll('p'))) {
        if (!root.contains(para) || !para.querySelector(BLOCKS)) continue;
        const div = mk('div');
        div.append(...Array.from(para.childNodes));
        finishFlow(div, true);
        para.replaceWith(...Array.from(div.childNodes));
      }

      // 1. stray structural tags (would be mangled by the HTML parser later)
      for (const el of Array.from(root.querySelectorAll('li, dt, dd, td, th, tr, thead, tbody, tfoot, caption, figcaption, colgroup, col'))) {
        const p = el.parentElement;
        const t = el.localName;
        const ok = t === 'li' ? /^(ul|ol)$/.test(p.localName)
          : t === 'dt' || t === 'dd' ? p.localName === 'dl'
          : t === 'td' || t === 'th' ? p.localName === 'tr'
          : t === 'tr' ? /^(table|thead|tbody|tfoot)$/.test(p.localName)
          : t === 'figcaption' ? p.localName === 'figure'
          : t === 'col' ? /^(colgroup|table)$/.test(p.localName)
          : p.localName === 'table';
        if (ok) continue;
        if (t === 'col' || t === 'colgroup') { el.remove(); continue; }
        const div = mk('div');
        if (t === 'figcaption' || t === 'caption') { const cp = mk('p'); cp.setAttribute('data-k', 'caption'); cp.append(...Array.from(el.childNodes)); div.appendChild(cp); }
        else div.append(...Array.from(el.childNodes));
        finishFlow(div, true);
        el.replaceWith(...Array.from(div.childNodes));
      }

      // 2. heading levels: the page title is the only h1
      if (root.querySelector('h1')) {
        for (let lv = 5; lv >= 1; lv--) {
          for (const h of Array.from(root.querySelectorAll('h' + lv))) {
            const nh = mk('h' + (lv + 1));
            nh.append(...Array.from(h.childNodes));
            h.replaceWith(nh);
          }
        }
      }

      // 3. the first heading often repeats the title
      if (opts.title) {
        const norm = (s) => (s || '').replace(/[\s ]+/g, ' ').trim().toLowerCase();
        const t = norm(opts.title);
        const blocks = Array.from(root.children).slice(0, 4);
        for (const b of blocks.slice(0, 2)) {                 // a picture of the headline (old-school sites) is not content
          const im = b.localName === 'figure' && b.querySelectorAll('img').length === 1 ? b.querySelector('img') : null;
          if (im && norm(im.getAttribute('alt')) === t && !b.querySelector('figcaption')) { b.remove(); break; }
        }
        for (const b of blocks) {
          if (!/^h[2-6]$/.test(b.localName)) continue;
          const h = norm(b.textContent);
          if (h && (h === t || (h.length > 8 && (t.startsWith(h) || h.startsWith(t))))) {
            const above = [];
            for (let p = b.previousElementSibling; p; p = p.previousElementSibling) above.push(p);
            if (above.length && above.every((p) => p.localName === 'p' && !p.querySelector('img')) && above.reduce((n, p) => n + p.textContent.length, 0) < 140) above.forEach((p) => p.remove());
            b.remove();
            break;
          }
        }
      }

      // 3b. the byline / "29 minutes ago" lines that pages print under the headline are already in our header
      {
        const flat = (s) => (s || '').replace(/[\s ]+/g, ' ').trim().toLowerCase();
        const by = flat(opts.byline);
        const AGO = /^(\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\s+ago|\d+\s*(秒|分钟|小时|天)前|just now|刚刚)$/i;
        for (const b of Array.from(root.children).slice(0, 6)) {
          if (b.localName !== 'p') continue;
          const tx = flat(b.textContent);
          if (tx.length > 140) break;
          if (b.querySelector('img')) continue;
          if ((by && (tx === by || tx === 'by ' + by || tx === '作者：' + by || tx === '作者:' + by)) || AGO.test(tx)) b.remove();
        }
      }

      // 3c. code blocks: "js" / "Copy" labels belong to the block's chrome, not to the text
      {
        const LANG = /^(js|javascript|jsx|ts|typescript|tsx|css|scss|sass|less|html|xml|svg|json|json5|yaml|yml|toml|ini|bash|sh|shell|zsh|console|terminal|powershell|cmd|python|py|java|kotlin|swift|go|golang|rust|c|c\+\+|cpp|c#|csharp|php|ruby|rb|sql|graphql|vue|template|svelte|dart|lua|r|perl|scala|diff|text|plaintext|plain text|markdown|md|dockerfile|docker|nginx|makefile|http|objective-c|objc|matlab|code)$/i;
        const COPY = /^(copy|copy code|copy to clipboard|copied!?|复制|复制代码|拷贝|已复制)$/i;
        const label = (n) => (n && n.localName === 'p' && !n.querySelector('img') ? (n.textContent || '').replace(/\s+/g, ' ').trim() : null);
        for (const pre of Array.from(root.querySelectorAll('pre'))) {
          for (let k = 0; k < 2; k++) {
            const prev = pre.previousElementSibling;
            const tx = label(prev);
            if (tx == null) break;
            if (COPY.test(tx)) { prev.remove(); continue; }
            if (LANG.test(tx)) {
              const lang = tx.toLowerCase().replace(/\s+/g, '');
              if (!pre.getAttribute('data-lang') && /^[\w+#.-]{1,20}$/.test(lang) && lang !== 'code') pre.setAttribute('data-lang', lang);
              prev.remove();
              continue;
            }
            break;
          }
          const after = label(pre.nextElementSibling);
          if (after != null && COPY.test(after)) pre.nextElementSibling.remove();
        }
      }

      // 4. duplicate neighbours (CSS background + <img> twins, repeated lazy placeholders)
      let prevKey = '';
      for (const img of Array.from(root.querySelectorAll('img'))) {
        const key = imageKey(img.getAttribute('src'));
        if (key && key === prevKey) {
          const fig = img.closest('figure');
          if (fig && fig.querySelectorAll('img').length === 1) fig.remove(); else img.remove();
          continue;
        }
        prevKey = key;
      }
      for (const g of Array.from(root.querySelectorAll('figure[data-k="gallery"]'))) if (g.querySelectorAll('img').length < 2) g.removeAttribute('data-k');

      // 5. "fig01-chart.webp" style leftovers next to the image they name
      for (const p of Array.from(root.querySelectorAll('p'))) {
        if (p.childElementCount > 1) continue;
        const text = (p.textContent || '').trim();
        if (!FILE_CAPTION_RE.test(text)) continue;
        const prev = p.previousElementSibling, next = p.nextElementSibling;
        if ((prev && prev.localName === 'figure') || (next && next.localName === 'figure')) p.remove();
      }

      // 6. empties
      for (const el of Array.from(root.querySelectorAll('p, li, blockquote, figure, h2, h3, h4, h5, h6, ul, ol, dl, div, strong, em, a, span'))) {
        if (root.contains(el) && !hasContent(el)) el.remove();
      }
      for (const p of Array.from(root.querySelectorAll('p'))) {
        trimInline(p);
        // leftovers of stripped UI: a lonely "·" or "|"
        if (!p.querySelector('img, math') && /^[\s\u00a0·•|｜/\\\-–—.,:;、。]*$/.test(p.textContent || '')) p.remove();
      }

      // 7. rules: none at the edges, never two in a row
      for (const hr of Array.from(root.querySelectorAll('hr'))) {
        const prev = hr.previousElementSibling;
        if (!prev || prev.localName === 'hr' || !hr.nextElementSibling) hr.remove();
      }
    }

    build(src, root);
    finishFlow(root, true);
    postClean();
    return root;
  }

  /** CJK-aware length + reading time. */
  function textStats(text) {
    text = text || '';
    const cjk = (text.match(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g) || []).length;
    const words = (text.replace(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g, ' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    const minutes = Math.max(1, Math.round(cjk / 450 + words / 240));
    return { cjk, words, count: cjk + words, minutes };
  }

  F.sanitize = sanitize;
  F.textStats = textStats;

  /**
   * A short plain-text preview of an article. textContent alone glues the last word of one paragraph to the
   * first word of the next ("early.This"), so blocks are joined with a space, except between two CJK characters.
   */
  const BLOCKISH = /^(p|div|li|ul|ol|h[1-6]|blockquote|pre|figure|figcaption|table|tr|td|th|section|article|hr|br|dt|dd|details|summary)$/;
  const CJKCH = /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/;
  function excerptOf(root, max = 220) {
    let raw = '';
    const walk = (node) => {
      for (const c of node.childNodes) {
        if (raw.length > max * 3) return;
        if (c.nodeType === 3) raw += c.nodeValue;
        else if (c.nodeType === 1) { const b = BLOCKISH.test(c.localName); if (b) raw += '\u0001'; walk(c); if (b) raw += '\u0001'; }
      }
    };
    if (root) walk(root);
    let out = '';
    for (const part of raw.split('\u0001')) {
      const s = part.replace(/[\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim();
      if (!s) continue;
      out += (out && !(CJKCH.test(out[out.length - 1]) && CJKCH.test(s[0])) ? ' ' : '') + s;
    }
    return out.slice(0, max);
  }
  F.excerptOf = excerptOf;
  F.imageKey = imageKey;
})();
