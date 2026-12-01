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

  function inline(node) {
    let out = '';
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { out += esc(collapse(n.data)); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.localName;
      if (n.classList && n.classList.contains('note-ref')) continue;
      switch (tag) {
        case 'br': out += '  \n'; break;
        case 'strong': case 'b': { const t = inline(n).trim(); if (t) out += `**${t}**`; break; }
        case 'em': case 'i': case 'cite': { const t = inline(n).trim(); if (t) out += `*${t}*`; break; }
        case 's': { const t = inline(n).trim(); if (t) out += `~~${t}~~`; break; }
        case 'code': { const t = n.textContent; const tick = t.includes('`') ? '``' : '`'; out += n.getAttribute('data-k') === 'tex' ? `$${t}$` : `${tick}${t}${tick}`; break; }
        case 'a': {
          const t = inline(n).trim();
          const href = n.getAttribute('href') || '';
          out += href && !href.startsWith('#') ? `[${t || href}](${href.replace(/\)/g, '%29')})` : t;
          break;
        }
        case 'img': { const src = n.getAttribute('src') || ''; if (!src.startsWith('data:')) out += `![${esc(n.getAttribute('alt') || '')}](${src})`; break; }
        case 'sup': out += `<sup>${inline(n)}</sup>`; break;
        case 'sub': out += `<sub>${inline(n)}</sub>`; break;
        case 'kbd': out += `<kbd>${inline(n)}</kbd>`; break;
        case 'mark': out += `==${inline(n)}==`; break;
        case 'math': out += n.textContent.replace(/\s+/g, ' ').trim(); break;
        case 'rt': break;
        default: out += inline(n);
      }
    }
    return out;
  }

  const indent = (s, pad) => s.split('\n').map((l, i) => (i && l ? pad + l : l)).join('\n');

  function list(el, depth) {
    const ordered = el.localName === 'ol';
    let i = parseInt(el.getAttribute('start'), 10) || 1;
    let out = '';
    for (const li of el.children) {
      if (li.localName !== 'li') continue;
      const bullet = ordered ? `${i++}. ` : '- ';
      const hasBlocks = Array.from(li.children).some((c) => /^(p|ul|ol|pre|blockquote|figure|table|h[2-6]|div)$/.test(c.localName));
      const body = hasBlocks ? blocks(li, depth + 1).trim() : inline(li).trim();
      out += bullet + indent(body, ' '.repeat(bullet.length)) + '\n';
    }
    return out + '\n';
  }

  function table(el) {
    const rows = Array.from(el.querySelectorAll('tr')).filter((r) => r.closest('table') === el);
    if (!rows.length) return '';
    const cell = (c) => inline(c).replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim();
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
      if (/^h[1-6]$/.test(tag)) { out += '#'.repeat(+tag[1]) + ' ' + inline(n).trim() + '\n\n'; continue; }
      switch (tag) {
        case 'p': { const t = inline(n).trim(); if (t) out += (k === 'caption' ? `*${t}*` : t) + '\n\n'; break; }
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
          if (cap) { const t = inline(cap).trim(); if (t) out += `*${t}*\n\n`; }
          break;
        }
        case 'table': out += table(n); break;
        case 'hr': out += '---\n\n'; break;
        case 'dl': for (const c of n.children) out += (c.localName === 'dt' ? `**${inline(c).trim()}**` : ': ' + inline(c).trim()) + '\n\n'; break;
        case 'img': { const src = n.getAttribute('src') || ''; if (!src.startsWith('data:')) out += `![${esc(n.getAttribute('alt') || '')}](${src})\n\n`; break; }
        case 'math': out += '$$' + n.textContent.replace(/\s+/g, ' ').trim() + '$$\n\n'; break;
        case 'div': case 'section': case 'article':
          if (k === 'post-head') out += `**${inline(n).trim().replace(/\*\*/g, '')}**\n\n`;
          else if (k === 'card') out += blocks(n, depth).trim().split('\n').map((l) => (l ? '> ' + l : '>')).join('\n') + '\n\n';
          else out += blocks(n, depth);
          break;
        default: { const t = inline(n).trim(); if (t) out += t + '\n\n'; }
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
