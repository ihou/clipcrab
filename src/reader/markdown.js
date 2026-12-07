/*
 * ClipCrab · Markdown export
 * The sanitizer guarantees a tiny vocabulary, so this converter can be small
 * and exact instead of heuristic.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});

  const esc = (s) => s.replace(/([\\`*_[\]])/g, '\\$1').replace(/^(\s*)([#>+-])(\s)/gm, '$1\\$2$3').replace(/^(\s*\d+)\.(\s)/gm, '$1\\.$2');
  const collapse = (s) => s.replace(/[ \t\r\n\f]+/g, ' ');

  // Edge characters that stay outside emphasis markers. CommonMark ignores a ** that sits between
  // punctuation and a letter ("**复述出来。**如果"), which Chinese text produces all the time.
  const EDGE = /[\s，。、；：？！…—–～·•｜／“”‘’「」『』（）《》〈〉【】,.;:?!"']/;

  /** Wraps inline Markdown in a marker, keeping edge spaces and punctuation outside it. */
  function wrap(raw, mark) {
    let a = 0, b = raw.length;
    while (a < b && EDGE.test(raw[a]) && !(raw[a] === '!' && raw[a + 1] === '[')) a++;   // never split an image's "!["
    while (b > a && EDGE.test(raw[b - 1]) && raw[b - 2] !== '\\') b--;
    if (a >= b) return raw;                                      // only spaces or punctuation: nothing worth marking
    return raw.slice(0, a) + mark + raw.slice(a, b) + mark + raw.slice(b);
  }

  /** Joins bold runs that ended up side by side (**a****b** → **ab**), leaving code spans alone. */
  const tidy = (s) => s.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 ? part : part.replace(/(^|[^*\\])\*\*\*\*(?!\*)/g, '$1'))).join('');

  /** @param ctx which emphasis is already open around this node, so it is not opened twice */
  function inline(node, ctx = {}) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += esc(collapse(n.data)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (n.classList && n.classList.contains('note-ref')) continue;
      switch (tag) {
        case 'br': out += '  \n'; break;
        case 'strong': case 'b': out += ctx.b ? inline(n, ctx) : wrap(inline(n, { ...ctx, b: true }), '**'); break;
        case 'em': case 'i': case 'cite': out += ctx.i ? inline(n, ctx) : wrap(inline(n, { ...ctx, i: true }), '*'); break;
        case 's': out += ctx.s ? inline(n, ctx) : wrap(inline(n, { ...ctx, s: true }), '~~'); break;
        case 'code': { const t = n.textContent; const tick = t.includes('`') ? '``' : '`'; out += n.getAttribute('data-k') === 'tex' ? `$${t}$` : `${tick}${t}${tick}`; break; }
        case 'a': {
          const t = inline(n, ctx).trim();
          const href = n.getAttribute('href') || '';
          out += href && !href.startsWith('#') ? `[${t || href}](${href.replace(/\)/g, '%29')})` : t;
          break;
        }
        case 'img': { const src = n.getAttribute('src') || ''; if (!src.startsWith('data:')) out += `![${esc(n.getAttribute('alt') || '')}](${src})`; break; }
        case 'sup': out += `<sup>${inline(n, ctx)}</sup>`; break;
        case 'sub': out += `<sub>${inline(n, ctx)}</sub>`; break;
        case 'kbd': out += `<kbd>${inline(n, ctx)}</kbd>`; break;
        case 'mark': out += wrap(inline(n, ctx), '=='); break;
        case 'math': out += n.textContent.replace(/\s+/g, ' ').trim(); break;
        case 'rt': break;
        default: out += inline(n, ctx);
      }
    }
    return out;
  }

  /** One block's inline content, ready to print. */
  const text = (node, ctx) => tidy(inline(node, ctx)).trim();

  const indent = (s, pad) => s.split('\n').map((l, i) => (i && l ? pad + l : l)).join('\n');

  function list(el, depth) {
    const ordered = el.localName === 'ol';
    let i = parseInt(el.getAttribute('start'), 10) || 1;
    let out = '';
    for (const li of el.children) {
      if (li.localName !== 'li') continue;
      const bullet = ordered ? `${i++}. ` : '- ';
      const hasBlocks = Array.from(li.children).some((c) => /^(p|ul|ol|pre|blockquote|figure|table|h[2-6]|div)$/.test(c.localName));
      const body = hasBlocks ? blocks(li, depth + 1).trim() : text(li);
      out += bullet + indent(body, ' '.repeat(bullet.length)) + '\n';
    }
    return out + '\n';
  }

  function table(el) {
    const rows = Array.from(el.querySelectorAll('tr')).filter((r) => r.closest('table') === el);
    if (!rows.length) return '';
    const cell = (c) => text(c).replace(/\n+/g, ' ').replace(/\|/g, '\\|');
    const data = rows.map((r) => Array.from(r.children).map(cell));
    const cols = Math.max(...data.map((r) => r.length));
    const line = (r) => '| ' + Array.from({ length: cols }, (_, i) => r[i] || '').join(' | ') + ' |';
    let out = line(data[0]) + '\n| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |\n';
    for (const r of data.slice(1)) out += line(r) + '\n';
    return out + '\n';
  }

  function blocks(root, depth = 0) {
    let out = '';
    for (const n of root.childNodes) {
      if (n.nodeType === 3) { const t = collapse(n.data).trim(); if (t) out += esc(t) + '\n\n'; continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      const k = n.getAttribute('data-k');
      // headings are bold already; a leading "1." needs no escaping there
      if (/^h[1-6]$/.test(tag)) { out += '#'.repeat(+tag[1]) + ' ' + text(n, { b: true }).replace(/^(\d+)\\\./, '$1.') + '\n\n'; continue; }
      switch (tag) {
        case 'p': { const t = k === 'caption' ? wrap(text(n, { i: true }), '*') : text(n); if (t) out += t + '\n\n'; break; }
        case 'blockquote': out += blocks(n, depth).trim().split('\n').map((l) => (l ? '> ' + l : '>')).join('\n') + '\n\n'; break;
        case 'pre': {
          const code = n.textContent.replace(/\n$/, '');
          const fence = code.includes('```') ? '````' : '```';
          out += `${fence}${n.getAttribute('data-lang') || ''}\n${code}\n${fence}\n\n`;
          break;
        }
        case 'ul': case 'ol': out += list(n, depth); break;
        case 'figure': {
          for (const img of n.querySelectorAll('img')) { const src = img.getAttribute('src') || ''; if (!src.startsWith('data:')) out += `![${esc(img.getAttribute('alt') || '')}](${src})\n\n`; }
          const cap = n.querySelector('figcaption');
          if (cap) { const t = text(cap, { i: true }); if (t) out += wrap(t, '*') + '\n\n'; }
          break;
        }
        case 'table': out += table(n); break;
        case 'hr': out += '---\n\n'; break;
        case 'dl': for (const c of n.children) out += (c.localName === 'dt' ? wrap(text(c, { b: true }), '**') : ': ' + text(c)) + '\n\n'; break;
        case 'img': { const src = n.getAttribute('src') || ''; if (!src.startsWith('data:')) out += `![${esc(n.getAttribute('alt') || '')}](${src})\n\n`; break; }
        case 'math': out += '$$' + n.textContent.replace(/\s+/g, ' ').trim() + '$$\n\n'; break;
        case 'div': case 'section': case 'article':
          if (k === 'post-head') out += wrap(text(n, { b: true }), '**') + '\n\n';
          else if (k === 'card') out += blocks(n, depth).trim().split('\n').map((l) => (l ? '> ' + l : '>')).join('\n') + '\n\n';
          else out += blocks(n, depth);
          break;
        default: { const t = text(n); if (t) out += t + '\n\n'; }
      }
    }
    return out;
  }

  /**
   * @param {Element} body  the #content element
   * @param {object}  meta  { title, byline, date, url, site }
   */
  F.toMarkdown = function toMarkdown(body, meta = {}) {
    let md = '';
    if (meta.title) md += `# ${meta.title.trim()}\n\n`;
    const bits = [meta.byline, meta.site, meta.date].filter(Boolean).map((s) => esc(String(s)));
    if (meta.url) bits.push(`[${F.t('doc.source')}](${meta.url})`);
    if (bits.length) md += `> ${bits.join(' · ')}\n\n`;
    md += blocks(body);
    return md.replace(/\n{3,}/g, '\n\n').trim() + '\n';
  };
})();
