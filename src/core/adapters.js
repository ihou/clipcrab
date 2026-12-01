/*
 * ClipCrab · adapters
 * ---------------------------------------------------------------------------
 * Readability is excellent on "a page with an article in it". It is hopeless
 * on apps: X, WeChat, Zhihu, docs frameworks … For those we know exactly where
 * the content lives, so we point capture() at it and skip the guessing.
 *
 * An adapter returns:
 *   { kind, title, byline, published, siteName, lead, leadInBody,
 *     parts: [live Element | inert Element], skip }
 * or null to fall through to the generic engine. Every adapter is allowed to
 * fail: a thrown error or a thin result simply hands over to Readability.
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.adapters) return;

  const $ = (sel, root = document) => { try { return root.querySelector(sel); } catch { return null; } };
  const $$ = (sel, root = document) => { try { return Array.from(root.querySelectorAll(sel)); } catch { return []; } };
  const clean = (s) => (s || '').replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[\s ]+/g, ' ').trim();
  const textOf = (sel, root) => { const el = typeof sel === 'string' ? $(sel, root) : sel; return el ? clean(el.textContent) : ''; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const inert = () => document.implementation.createHTMLDocument('');

  /** Biggest element (by text) among matches – for pages that render several candidates. */
  function richest(sel, root = document) {
    let best = null, bestLen = 0;
    for (const el of $$(sel, root)) {
      const len = (el.textContent || '').length + el.querySelectorAll('img').length * 40;
      if (len > bestLen) { best = el; bestLen = len; }
    }
    return best;
  }

  // ───────────────────────────── X / Twitter ─────────────────────────────

  const X_HOST = /(^|\.)(x|twitter)\.com$/i;
  const X_RESERVED = /^(i|home|explore|search|settings|notifications|messages|compose|hashtag|intent|share)$/i;

  function xStatusId(href) {
    const m = String(href || '').match(/\/(?:status|article)\/(\d{5,25})/);
    return m ? m[1] : '';
  }

  /** Snowflake ids carry their creation time – exact and locale-proof. */
  function xDate(id) {
    try {
      if (!id || id.length < 15) return '';
      const ms = Number((BigInt(id) >> 22n) + 1288834974657n);
      const d = new Date(ms);
      return ms > 1288834974657 && d.getFullYear() < 2100 ? d.toISOString() : '';
    } catch { return ''; }
  }

  function xAuthor(scope) {
    let handle = '', name = '';
    const un = $('[data-testid="User-Name"]', scope);                       // classic client
    if (un) {
      for (const a of $$('a[href^="/"]', un)) {
        const h = (a.getAttribute('href') || '').slice(1);
        if (/^\w{1,20}$/.test(h)) { handle = h; if (!name) name = clean(a.textContent).replace(/^@/, '') === h ? '' : clean(a.textContent); break; }
      }
      if (!name) name = clean((un.querySelector('span') || {}).textContent);
    } else {                                                                // 2026 client
      const av = $('img[alt^="@"]', scope);
      if (av) handle = av.alt.slice(1).trim();
      if (/^\w{1,20}$/.test(handle)) {
        for (const a of $$(`a[href="/${handle}" i]`, scope)) {
          const t = clean(a.textContent);
          if (t && !t.startsWith('@')) { name = t; break; }
        }
      } else handle = '';
    }
    return { handle, name };
  }

  function xPageAuthor() {
    const seg = location.pathname.split('/')[1] || '';
    const handle = /^\w{1,20}$/.test(seg) && !X_RESERVED.test(seg) ? seg : '';
    let name = '';
    const t = document.title || '';
    const m = t.match(/^(.+?)\s+on (?:X|Twitter)\s*[:：]/) || t.match(/^(?:X|Twitter)\s*上的\s*(.+?)\s*[:：]/) || t.match(/^(.+?)\s*\(@\w+\)/);
    if (m) name = clean(m[1]);
    return { handle, name };
  }

  const xByline = (a) => (a.name && a.handle ? `${a.name} (@${a.handle})` : a.name || (a.handle ? '@' + a.handle : ''));

  /** Long-form Articles, in both web clients. */
  function xArticle() {
    const body = $('.x-article-body')
      || $('[data-testid="twitterArticleRichTextView"]')
      || $('[data-testid="longformRichTextComponent"]')
      || $('[data-testid="twitterArticleReadView"] .public-DraftEditor-content');
    if (!body || clean(body.textContent).length < 80) return null;

    let box = body.parentElement, titleEl = null;
    for (let i = 0; i < 10 && box; i++, box = box.parentElement) {
      titleEl = $$('[data-testid="twitter-article-title"], h1', box).find((h) => !body.contains(h)) || null;
      if (titleEl) break;
    }
    const title = titleEl ? clean(titleEl.textContent) : '';

    let lead = '', leadEl = null;
    for (const img of $$('img', box || document)) {
      if (body.contains(img)) break;
      if (!(img.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if (/profile_images|emoji/.test(img.src) || (img.alt || '').startsWith('@')) continue;
      const r = img.getBoundingClientRect();
      if (r.width && r.width < 200) continue;
      lead = F.resolveImage(img);
      if (lead) { leadEl = img; break; }
    }

    let author = xAuthor(body.closest('article') || box || document);
    const page = xPageAuthor();
    if (!author.handle) author = { handle: page.handle, name: author.name || page.name };
    if (!author.name && page.name) author.name = page.name;

    return {
      kind: 'x-article',
      title,
      byline: xByline(author),
      published: xDate(xStatusId(location.pathname)),
      siteName: 'X',
      lead,
      leadInBody: true,
      parts: [body],
      regions: [leadEl, titleEl, body].filter(Boolean),       // what the lens frames: cover, headline and text
      skip: (el) => el.matches('[data-testid="caret"], [data-testid$="-follow"], [role="group"]'),
    };
  }

  const X_CLASSIC_PARTS = '[data-testid="tweetText"], [data-testid="tweetPhoto"], [data-testid="videoPlayer"], [data-testid="videoComponent"], [data-testid="card.wrapper"]';
  const X_MODERN_SKIP = '[role="group"], [aria-label="Verified account"], [data-slot="xds-menu-trigger"], time, [role="status"], [role="progressbar"]';

  /** All top-level posts currently in the DOM, in conversation order. */
  function xPosts() {
    const out = [];
    for (const el of $$('article')) {
      if (el.parentElement && el.parentElement.closest('article')) continue;         // quoted
      if (el.closest('[data-slot="embedded-tweet-frame"]')) continue;
      if (el.closest('aside, [data-testid="sidebarColumn"]')) continue;
      const author = xAuthor(el);
      const quoteSel = '[data-slot="embedded-tweet-frame"], div[role="link"][tabindex]';
      const scope = el.parentElement && el.parentElement.getAttribute('role') === 'link' ? el.parentElement : el;
      let id = '', loose = '';
      for (const a of $$('a[href*="/status/"]', scope)) {
        const q = a.closest(quoteSel);
        if (q && q !== scope && el.contains(q)) continue;
        const path = a.pathname || '';
        const m = path.match(/^\/(\w+)\/status\/(\d+)(\/.*)?$/);
        if (!m) continue;
        if (author.handle && m[1].toLowerCase() !== author.handle.toLowerCase()) continue;
        if (!m[3] || m[3] === '/') { id = m[2]; break; }
        if (!loose) loose = m[2];
      }
      id = id || loose;
      out.push({ el, id, handle: (author.handle || '').toLowerCase(), author, classic: el.matches('[data-testid="tweet"]') });
    }
    return out;
  }

  function xHead(doc, author) {
    const head = doc.createElement('div');
    head.setAttribute('data-k', 'post-head');
    const strong = doc.createElement('strong');
    strong.textContent = author.name || '@' + author.handle;
    head.appendChild(strong);
    if (author.name && author.handle) head.appendChild(doc.createTextNode(' @' + author.handle));
    return head;
  }

  /** A link preview / article card. */
  function xCard(a, doc) {
    const card = doc.createElement('div');
    card.setAttribute('data-k', 'card');
    const img = $('img', a);
    const src = img && F.resolveImage(img);
    if (src) { const im = doc.createElement('img'); im.setAttribute('src', src); card.appendChild(im); }
    const body = doc.createElement('div');
    body.setAttribute('data-k', 'card-body');
    const lines = [];
    const tw = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
    for (let n; (n = tw.nextNode());) { const t = clean(n.data); if (t && !lines.includes(t)) lines.push(t); }
    lines.slice(0, 4).forEach((t, i) => {
      const p = doc.createElement('p');
      if (i === (lines.length > 2 ? 1 : 0)) { const s = doc.createElement('strong'); s.textContent = t; p.appendChild(s); } else p.textContent = t;
      body.appendChild(p);
    });
    const href = a.href;
    if (/^https?:/.test(href)) {
      const p = doc.createElement('p');
      const link = doc.createElement('a');
      link.setAttribute('href', href);
      let label = href;
      try { const u = new URL(href); label = u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname.slice(0, 40) : ''); } catch { /* keep */ }
      link.textContent = label;
      p.appendChild(link);
      body.appendChild(p);
    }
    card.appendChild(body);
    return card;
  }

  function xRenderClassic(scope, doc, quoteEl) {
    const frag = doc.createElement('div');
    const done = [];
    for (const part of $$(X_CLASSIC_PARTS, scope)) {
      if (quoteEl && quoteEl.contains(part)) continue;
      if (done.some((d) => d.contains(part))) continue;
      done.push(part);
      if (part.matches('[data-testid="card.wrapper"]')) {
        const a = $('a[href]', part);
        if (a) { frag.appendChild(xCard(a, doc)); continue; }
      }
      frag.appendChild(F.capture(part, { doc, skip: (el) => el.matches('[data-testid="tweet-text-show-more-link"], [role="button"]') }));
    }
    return frag;
  }

  function xRenderModern(post, doc) {
    const handle = post.handle;
    const textBox = (el) => { const t = el.closest('[lang]'); return t && t !== post.el && post.el.contains(t); };
    return F.capture(post.el, {
      doc,
      skip: (el) => {
        if (el.matches(X_MODERN_SKIP)) return true;
        const tag = el.localName;
        if (tag === 'img') return (el.alt || '').startsWith('@') || /profile_images/.test(el.src || '');
        if (tag === 'a' && !textBox(el)) {
          const path = (el.pathname || '').toLowerCase();
          if (handle && path === '/' + handle) return true;                                   // name / handle / avatar
          if (/^\/\w+\/status\/\d+\/?$/.test(path) && !$('img', el) && clean(el.textContent).length < 48) return true; // time, views
          if (/\/(analytics|likes|retweets|quotes)$/.test(path)) return true;
          if (/^\/(compose|i\/jf|login|signup)\b/.test(path)) return true;
        }
        return false;
      },
      replace: (el, d) => {
        if (el.matches('[data-slot="embedded-tweet-frame"]')) {
          const inner = $('article', el) || el;
          const q = d.createElement('blockquote');
          q.setAttribute('data-k', 'quote');
          const qa = xAuthor(inner);
          if (qa.handle || qa.name) q.appendChild(xHead(d, qa));
          q.appendChild(xRenderModern({ el: inner, handle: (qa.handle || '').toLowerCase() }, d));
          return q;
        }
        if (el.localName === 'a' && !textBox(el) && $('img', el) && clean(el.textContent).length > 12 && !/\/photo\/\d/.test(el.pathname || '')) return xCard(el, d);
        return undefined;
      },
    });
  }

  function xRenderPost(post, doc) {
    const wrap = doc.createElement('div');
    wrap.setAttribute('data-k', 'post');
    if (!post.classic) { wrap.appendChild(xRenderModern(post, doc)); return wrap; }
    const quoteEl = $$('div[role="link"][tabindex]', post.el).find((q) => $('[data-testid="User-Name"]', q) || $('[data-testid="tweetText"]', q)) || null;
    wrap.appendChild(xRenderClassic(post.el, doc, quoteEl));
    if (quoteEl) {
      const q = doc.createElement('blockquote');
      q.setAttribute('data-k', 'quote');
      const qa = xAuthor(quoteEl);
      if (qa.handle || qa.name) q.appendChild(xHead(doc, qa));
      q.appendChild(xRenderClassic(quoteEl, doc, null));
      wrap.appendChild(q);
    }
    return wrap;
  }

  /** A post, or the author's whole thread around it (auto-expanding virtualised timelines). */
  async function xThread(env) {
    const focalId = xStatusId(location.pathname);
    let posts = xPosts();
    if (!posts.length) return null;
    const doc = inert();
    let fi = posts.findIndex((p) => p.id && p.id === focalId);
    if (fi < 0) fi = 0;
    const handle = posts[fi].handle;
    const author = posts[fi].author;
    const rendered = new Map();
    const order = [];
    const take = (p) => {
      const key = p.id || 'n' + order.length;
      if (rendered.has(key)) return;
      rendered.set(key, xRenderPost(p, doc));
      order.push(key);
    };

    let a = fi, b = fi;
    while (a > 0 && posts[a - 1].handle === handle && handle) a--;
    while (b < posts.length - 1 && posts[b + 1].handle === handle && handle) b++;
    for (let i = a; i <= b; i++) take(posts[i]);

    // The thread runs off the end of what is loaded → scroll to collect the rest.
    if (handle && order.length >= 2 && b === posts.length - 1 && !env.noScroll) {
      const startY = window.scrollY;
      let idle = 0;
      try {
        for (let step = 0; step < 40 && idle < 3 && order.length < 120; step++) {
          window.scrollBy(0, Math.round(window.innerHeight * 0.85));
          await sleep(420);
          posts = xPosts();
          const before = order.length;
          let anchor = -1;
          posts.forEach((p, i) => { if (rendered.has(p.id)) anchor = i; });
          if (anchor < 0) { idle++; continue; }
          let ended = false;
          for (let i = anchor + 1; i < posts.length; i++) {
            if (posts[i].handle !== handle) { ended = true; break; }
            take(posts[i]);
          }
          if (env.progress) env.progress(order.length);
          if (ended) break;
          idle = order.length === before ? idle + 1 : 0;
        }
      } finally { window.scrollTo(0, startY); }
    }

    order.sort((x, y) => { try { return BigInt(x) < BigInt(y) ? -1 : 1; } catch { return 0; } });
    const root = doc.createElement('div');
    order.forEach((key, i) => {
      if (i) root.appendChild(doc.createElement('hr'));
      root.appendChild(rendered.get(key));
    });

    const text = clean(root.textContent);
    if (!text && !root.querySelector('img')) return null;
    // Headline: the first post's own words; a post that is only a link card lends its card title.
    let title = '', firstLine = '';
    for (const key of order) {
      const c = rendered.get(key).cloneNode(true);
      const cardTitle = c.querySelector('[data-k="card-body"] strong');
      c.querySelectorAll('[data-k="card"], [data-k="quote"], [data-k="post-head"]').forEach((x) => x.remove());
      firstLine = clean((c.textContent || '').split(/\n/)[0]) || (cardTitle ? clean(cardTitle.textContent) : '');
      if (firstLine) break;
    }
    if (firstLine) {
      title = firstLine.replace(/https?:\/\/\S+/g, '').trim();
      const cut = title.search(/[。！？!?]\s|[。！？]$/);
      if (cut > 12 && cut < 70) title = title.slice(0, cut + 1);
      if (title.length > 64) title = title.slice(0, 62).replace(/\s+\S*$/, '') + '…';
    }
    if (!title) title = xByline(author) || 'X';
    return {
      kind: order.length > 1 ? 'x-thread' : 'x-post',
      title,
      byline: xByline(author.handle ? author : xPageAuthor()),
      published: xDate(order[0]) || xDate(focalId),
      siteName: 'X',
      parts: [root],
      regions: xPosts().filter((p) => p.id && rendered.has(p.id)).map((p) => p.el),
      count: order.length,
    };
  }

  const xAdapter = {
    name: 'x',
    match: () => X_HOST.test(location.hostname),
    async extract(env) {
      const article = xArticle();
      if (article) return article;
      if (/\/status\/\d+/.test(location.pathname)) return xThread(env);
      return null;
    },
  };

  // ───────────────────────────── Q&A sites ─────────────────────────────

  const stackAdapter = {
    name: 'stackexchange',
    match: () => !!$('#question-header') && !!$('#answers, #question'),
    extract() {
      const q = $('#question .js-post-body, .question .s-prose');
      if (!q) return null;
      const doc = inert();
      const root = doc.createElement('div');
      root.appendChild(F.capture(q, { doc }));
      // A post carries up to two signatures: "edited by" first, then the person who actually wrote it.
      const authorOf = (post) => {
        const sigs = $$('.post-signature', post);
        const own = sigs.find((s) => s.classList.contains('owner')) || sigs.find((s) => /^\s*(asked|answered|提问|回答)/i.test(($('.user-action-time', s) || {}).textContent || '')) || sigs[sigs.length - 1];
        return textOf('.user-details a', own || post) || textOf('[itemprop="author"] [itemprop="name"]', post);
      };
      const live = [q];
      const answers = $$('#answers .answer').slice(0, 10);
      answers.forEach((ans, i) => {
        const body = $('.js-post-body, .s-prose', ans);
        if (!body) return;
        const head = doc.createElement('h2');
        const votes = clean(($('.js-vote-count', ans) || {}).textContent);
        const accepted = ans.classList.contains('accepted-answer');
        const who = authorOf(ans);
        head.textContent = `${F.t('answer', 'Answer')} ${i + 1}` + (accepted ? ' ✓' : '') + (votes ? ` · ${votes} ▲` : '') + (who ? ` · ${who}` : '');
        root.appendChild(head);
        root.appendChild(F.capture(body, { doc }));
        live.push(body);
      });
      return {
        kind: 'qa',
        title: textOf('#question-header h1'),
        byline: authorOf($('#question') || $('.question') || document),
        published: ($('#question time[datetime], .question time[datetime]') || { getAttribute: () => '' }).getAttribute('datetime') || '',
        parts: [root],
        regions: live,
      };
    },
  };

  const zhihuAdapter = {
    name: 'zhihu',
    match: () => /(^|\.)zhihu\.com$/.test(location.hostname),
    async extract(env = {}) {
      // The name sits next to the author's one-line bio; <meta itemprop="name"> is the clean copy.
      const nameOf = (scope) => {
        const m = $('.AuthorInfo meta[itemprop="name"]', scope);
        return (m && clean(m.getAttribute('content'))) || textOf('.AuthorInfo-name .UserLink-link', scope) || textOf('.AuthorInfo-name', scope);
      };
      const dateOf = (scope) => {
        const m = $('meta[itemprop="dateCreated"], meta[itemprop="datePublished"]', scope);
        if (m && m.getAttribute('content')) return m.getAttribute('content');
        return (textOf('.ContentItem-time', scope).match(/\d{4}-\d{1,2}-\d{1,2}(\s+\d{1,2}:\d{2})?/) || [''])[0];
      };
      const skip = (el) => el.matches('.RichText-ADLinkCardContainer, .ContentItem-actions, .RichContent-actions, .Reward, .FollowButton, .RichContent-collapsedText, .ContentItem-more, .Catalog');

      if (location.hostname === 'zhuanlan.zhihu.com') {
        const body = $('.Post-RichTextContainer .RichText, .Post-RichText');
        if (!body) return null;
        const head = $('.Post-Header') || document;
        return { kind: 'article', title: textOf('.Post-Title'), byline: nameOf($('.Post-Author', head) || head), published: dateOf($('.Post-content') || document), siteName: '知乎专栏', parts: [body], skip };
      }

      const single = /\/answer\/\d+/.test(location.pathname);
      let items = $$('.ContentItem.AnswerItem');
      items = items.filter((x) => !items.some((o) => o !== x && o.contains(x)));
      if (single) items = items.slice(0, 1);
      else if (env.noScroll) items = items.slice(0, 10);
      else {
        items = items.slice(0, 10);
        let opened = 0;                                     // the list view shows excerpts: open the ones we keep
        for (const it of items) {
          const more = $('button.ContentItem-more, .RichContent.is-collapsed .ContentItem-rightButton', it);
          if (more) { try { more.click(); opened++; } catch { /* stays an excerpt */ } }
        }
        if (opened) await sleep(350);
      }
      const found = items.map((it) => ({ it, body: $('.RichContent-inner .RichText, .RichText.ztext', it) }))
        .filter((x) => x.body && clean(x.body.textContent).length + x.body.querySelectorAll('img').length > 0);
      if (!found.length) return null;

      const doc = inert();
      const root = doc.createElement('div');
      const detail = $('.QuestionHeader .QuestionRichText .RichText');
      if (detail && clean(detail.textContent).length > 8) {
        const q = doc.createElement('blockquote');
        q.appendChild(F.capture(detail, { doc, skip: (el) => el.localName === 'button' }));
        root.appendChild(q);
      }
      found.forEach(({ it, body }, i) => {
        if (!single) {
          const h = doc.createElement('h2');
          const who = nameOf(it);
          const vote = $('.VoteButton--up, button[aria-label^="赞同"]', it);
          const up = vote ? (vote.getAttribute('aria-label') || '').replace(/[^\d.万kK]/g, '') : '';
          h.textContent = `${F.t('answer', 'Answer')} ${i + 1}` + (who ? ` · ${who}` : '') + (up ? ` · ${up} ▲` : '');
          root.appendChild(h);
        }
        root.appendChild(F.capture(body, { doc, skip }));
      });
      return {
        kind: 'qa',
        count: found.length,
        title: textOf('.QuestionHeader-title'),
        byline: single ? nameOf(found[0].it) : null,
        published: single ? dateOf(found[0].it) : null,
        siteName: '知乎',
        parts: [root],
        regions: found.map((x) => x.body),
      };
    },
  };

  // ───────────────────────────── social ─────────────────────────────

  const redditAdapter = {
    name: 'reddit',
    match: () => /(^|\.)reddit\.com$/.test(location.hostname) && !!$('shreddit-post'),
    extract() {
      const post = $('shreddit-post');
      const parts = $$('[slot="text-body"], [slot="post-media-container"]', post);
      if (!parts.length) return null;
      return {
        kind: 'post',
        title: post.getAttribute('post-title') || textOf('h1', post),
        byline: post.getAttribute('author') ? 'u/' + post.getAttribute('author') : '',
        published: post.getAttribute('created-timestamp') || '',
        siteName: post.getAttribute('subreddit-prefixed-name') || 'Reddit',
        parts,
      };
    },
  };

  const xhsAdapter = {
    name: 'xiaohongshu',
    match: () => /(^|\.)xiaohongshu\.com$/.test(location.hostname) && !!$('#detail-desc, #detail-title'),
    extract() {
      const doc = inert();
      const root = doc.createElement('div');
      const seen = new Set();
      for (const img of $$('.note-slider .swiper-slide:not(.swiper-slide-duplicate) img, .media-container .swiper-slide:not(.swiper-slide-duplicate) img, .note-slider-img')) {
        const src = F.resolveImage(img);
        const key = src && F.imageKey(src);
        if (!src || seen.has(key)) continue;
        seen.add(key);
        const im = doc.createElement('img');
        im.setAttribute('src', src);
        root.appendChild(im);
      }
      const desc = $('#detail-desc');
      if (desc) root.appendChild(F.capture(desc, { doc }));
      return { kind: 'post', title: textOf('#detail-title') || clean((desc || {}).textContent || '').slice(0, 40), byline: textOf('.author-wrapper .username, .author .username, .author .name'), siteName: '小红书', parts: [root] };
    },
  };

  // ───────────────────────────── code hosts ─────────────────────────────

  const githubAdapter = {
    name: 'github',
    match: () => location.hostname === 'github.com',
    extract() {
      const seg = location.pathname.split('/').filter(Boolean);
      const repo = seg.length >= 2 ? `${seg[0]}/${seg[1]}` : '';
      // Issues, pull requests, discussions: the whole conversation.
      if (/^(issues|pull|discussions)$/.test(seg[2] || '') && seg[3]) {
        let bodies = $$('main .markdown-body, [data-testid="issue-viewer-container"] .markdown-body')
          .filter((x) => !x.closest('form, details-dialog, .js-previewable-comment-form, a, [class*="referencedCommit"], [class*="commitMessage"]'));
        bodies = bodies.filter((x) => !bodies.some((o) => o !== x && o.contains(x)));       // the React UI nests two .markdown-body
        if (!bodies.length) return null;
        const BOX = '[data-testid="issue-body"], .react-issue-comment, [data-testid="comment-viewer-outer-box"], .timeline-comment, .js-comment, .discussion-timeline-item';
        const whoOf = (box, body) => {
          for (const a of $$('a[href]', box)) {
            if (body.contains(a)) continue;
            const t = clean(a.textContent);
            let path = '';
            try { path = new URL(a.href).pathname; } catch { path = ''; }
            if (t && !/\s/.test(t) && /^\/(apps\/)?[\w.-]+$/.test(path)) return t;
          }
          return '';
        };
        const whenOf = (box, body) => { const rt = $$('relative-time[datetime], time[datetime]', box).find((x) => !body.contains(x)); return rt ? rt.getAttribute('datetime') : ''; };
        const doc = inert();
        const root = doc.createElement('div');
        let author = '', opened = '';
        bodies.forEach((x, i) => {
          const box = x.closest(BOX) || x.parentElement;
          const who = whoOf(box, x), when = whenOf(box, x);
          if (!i) { author = who; opened = when; }
          else {
            const head = doc.createElement('div');
            head.setAttribute('data-k', 'post-head');
            const st = doc.createElement('strong');
            st.textContent = who || F.t('comment', 'Comment');
            head.appendChild(st);
            if (when && !isNaN(Date.parse(when))) head.appendChild(doc.createTextNode(' · ' + new Date(when).toISOString().slice(0, 10)));
            root.appendChild(doc.createElement('hr'));
            root.appendChild(head);
          }
          root.appendChild(F.capture(x, { doc }));
        });
        const title = textOf('[data-testid="issue-title"], .js-issue-title, bdi.markdown-title, h1 .markdown-title') || clean(document.title.replace(/·.*$/, ''));
        return { kind: 'thread', count: bodies.length, title: `${title} · ${repo}#${seg[3]}`, byline: author || textOf('a.author, [data-testid="issue-body-header-author"]'), published: opened, siteName: 'GitHub', parts: [root], regions: bodies.slice(0, 30) };
      }
      const body = $('article.markdown-body, .markdown-body.entry-content, #readme .markdown-body');
      if (!body) return null;
      const h1 = textOf('h1', body);
      return { kind: 'doc', title: seg.length <= 2 || seg[2] === 'tree' ? (h1 && h1.toLowerCase() !== (seg[1] || '').toLowerCase() ? `${repo} · ${h1}` : repo) : (seg.slice(4).join('/') || repo), byline: seg[0] || '', siteName: 'GitHub', parts: [body] };
    },
  };

  const hnAdapter = {
    name: 'hackernews',
    match: () => location.hostname === 'news.ycombinator.com' && location.pathname === '/item',
    extract() {
      const doc = inert();
      const root = doc.createElement('div');
      const live = [];
      const link = $('.fatitem .titleline > a');
      if (link && /^https?:/.test(link.href) && link.hostname !== location.hostname) {
        const p = doc.createElement('p');
        const a = doc.createElement('a');
        a.setAttribute('href', link.href);
        a.textContent = link.href;
        p.appendChild(a);
        root.appendChild(p);
      }
      const text = $('.fatitem .toptext, .fatitem .commtext');
      if (text) { root.appendChild(F.capture(text, { doc })); live.push(text); }
      const rows = $$('tr.athing.comtr').slice(0, 300);
      for (const row of rows) {
        const body = $('.commtext', row);
        if (!body) continue;
        const ind = $('td.ind', row);
        const depth = (ind && parseInt(ind.getAttribute('indent'), 10)) || 0;
        const head = doc.createElement('div');
        head.setAttribute('data-k', 'post-head');
        const who = doc.createElement('strong');
        who.textContent = textOf('.hnuser, .comhead a[href^="user?id="]', row) || '—';
        if (depth) head.appendChild(doc.createTextNode('↳ '.repeat(Math.min(depth, 6))));
        head.appendChild(who);
        const age = $('.age', row);
        const when = age ? (age.getAttribute('title') || '').slice(0, 10) : '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(when)) head.appendChild(doc.createTextNode(' · ' + when));
        if (!depth) root.appendChild(doc.createElement('hr'));
        root.appendChild(head);
        root.appendChild(F.capture(body, { doc, skip: (el) => el.matches('.reply') }));
        live.push(body);
      }
      if (!root.firstChild) return null;
      const age = $('.fatitem .age');
      return {
        kind: 'thread',
        count: live.length,
        title: textOf('.fatitem .titleline > a') || clean(document.title.replace(/\s*\|\s*Hacker News$/, '')),
        byline: textOf('.fatitem .hnuser, .fatitem .subtext a[href^="user?id="]'),
        published: age ? (age.getAttribute('title') || '').split(' ')[0] : '',
        siteName: 'Hacker News',
        parts: [root],
        regions: live.slice(0, 40),
      };
    },
  };

  // ───────────────────────────── declarative table ─────────────────────────────
  // host / probe → where the body, title, author and date live.

  const SIMPLE = [
    { name: 'wechat', host: /(^|\.)mp\.weixin\.qq\.com$/, root: '#js_content', title: '#activity-name', byline: '#js_name', date: '#publish_time', site: '微信公众号', skip: '.js_uneditable, mp-common-profile, .wx_profile_card, .js_wx_tap_highlight.wx_tap_link, #js_pc_qr_code' },
    { name: 'juejin', host: /(^|\.)juejin\.cn$/, root: '#article-root, .article-viewer.markdown-body, .article-content .markdown-body', title: '.article-title', byline: '.author-info-box .author-name .name, .author-name .name', date: '.meta-box time', site: '稀土掘金' },
    { name: 'csdn', host: /blog\.csdn\.net$/, root: '#content_views', title: '#articleContentId, .title-article', byline: '.follow-nickName, .profile-intro-name-boxTop .name', date: '.bar-content .time', site: 'CSDN', skip: '.hljs-button, .pre-numbering, .hide-preCode-box, .opt-box, .toolbar, .look-more-preCode' },
    { name: 'cnblogs', host: /(^|\.)cnblogs\.com$/, root: '#cnblogs_post_body', title: '#cb_post_title_url, .postTitle', byline: '#Header1_HeaderTitle, #author_profile_detail a', date: '#post-date', site: '博客园', skip: '.cnblogs_code_toolbar, .cnblogs_code_collapse' },
    { name: 'segmentfault', host: /(^|\.)segmentfault\.com$/, root: 'article.article-content, .article.fmt', title: 'h1 a, h1', site: 'SegmentFault' },
    { name: 'jianshu', host: /(^|\.)jianshu\.com$/, root: 'article', title: 'h1', site: '简书' },
    { name: 'sspai', host: /(^|\.)sspai\.com$/, root: '.article-body .article__main__wrapper, .article-body .content, .article__main__content', title: '.article-header .title, #article-title', byline: '.article-author .nickname, .author-box .nickname', site: '少数派', skip: '.comment__list, .emoji__reaction__list, [class*="emoji__reaction"], [class*="comment__brief"], .ss__portrait' },
    { name: 'douban', host: /(^|\.)douban\.com$/, root: '#link-report .note, .review-content, .note-container .note, #link-report', title: 'h1', byline: '.note-author, .main-hd a span, header.main-hd a', site: '豆瓣' },
    { name: 'bilibili', host: /(^|\.)bilibili\.com$/, path: /^\/(read|opus)\//, root: '#read-article-holder, .opus-module-content, .article-content', title: '.opus-module-title__text, .title-container .title, h1.title', byline: '.opus-module-author__name, .up-name', site: '哔哩哔哩' },
    { name: 'v2ex', host: /(^|\.)v2ex\.com$/, rootAll: '#Main .topic_content, #Main .subtle .topic_content', title: '#Main .header h1', byline: '#Main .header small a', site: 'V2EX' },
    { name: 'yuque', host: /(^|\.)yuque\.com$/, root: '.ne-viewer-body, .lake-content, .yuque-doc-content', title: '#article-title, .doc-title', site: '语雀' },
    { name: 'toutiao', host: /(^|\.)toutiao\.com$/, root: 'article.syl-article-base, .article-content article', title: '.article-content h1', byline: '.article-meta .name a', site: '今日头条' },
    { name: '36kr', host: /(^|\.)36kr\.com$/, root: '.articleDetailContent, .article-content', title: 'h1.article-title, h1', byline: '.article-title-icon a.title-icon-item', site: '36氪' },
    { name: 'weibo-article', host: /(^|\.)weibo\.com$/, path: /^\/ttarticle\//, root: '.WB_editor_iframe_new, .WB_editor_iframe', title: '.title', byline: '.author-info .W_autocut, .authorinfo .W_autocut', site: '微博' },
    { name: 'wikipedia', host: /\.(wikipedia|wikibooks|wikiquote|wikivoyage|wiktionary|wikiversity)\.org$/, root: '#mw-content-text .mw-parser-output', title: '.mw-page-title-main, #firstHeading', byline: false, date: false, site: 'Wikipedia', skip: '.sidebar, .infobox-navbar, .mbox-small, .rellink, .dablink, .mw-indicators, .mw-editsection,.navbox, .vertical-navbox, .navbox-styles, .metadata, .ambox, #toc, .toc, .noprint, .mw-jump-link, .sistersitebox, .portalbox, .authority-control, .mw-empty-elt, .hatnote, .shortdescription, .side-box, .refbegin + .navbox, .mw-cite-backlink, .reference-accessdate + .noprint, .infobox .navbar, .mw-collapsible-toggle, .printfooter, .catlinks' },
    { name: 'substack', probe: '.available-content .body.markup', root: '.available-content .body.markup', title: 'h1.post-title', subtitle: 'h3.subtitle', byline: '.byline-wrapper a[href*="@"], .post-header .profile-hover-card-target a', skip: '.subscription-widget-wrap, .subscribe-widget, .button-wrapper, .image-link-expand, .captioned-button-wrap, .poll-embed' },
    { name: 'notion', probe: '.notion-page-content', root: '.notion-page-content', title: '.notion-frame h1, [data-content-editable-leaf] h1, .notion-page-block h1', site: 'Notion' },
    { name: 'docusaurus', probe: '.theme-doc-markdown', root: '.theme-doc-markdown', title: '.theme-doc-markdown h1', skip: '.theme-doc-toc-mobile, .theme-code-block [class*="buttonGroup"]' },
    { name: 'vitepress', probe: '.vp-doc', root: '.vp-doc', title: '.vp-doc h1', skip: '.vp-code-group .tabs, button.copy, span.lang' },
    { name: 'mkdocs', probe: 'article.md-content__inner', root: 'article.md-content__inner', title: 'article.md-content__inner h1', skip: '.md-content__button, .md-source-file, .md-feedback' },
    { name: 'arxiv', host: /(^|\.)arxiv\.org$/, path: /^\/abs\//, root: 'blockquote.abstract', title: 'h1.title', bylineAll: '.authors a', site: 'arXiv', skip: '.descriptor' },
    { name: 'gitbook', probe: 'meta[name="generator"][content*="gitbook" i]', root: 'main', title: 'main h1', skip: 'main nav, main header a[href*="edit"], main footer' },
    { name: 'sphinx', probe: '.rst-content [itemprop="articleBody"], div.body[role="main"]', root: '.rst-content [itemprop="articleBody"], div.body[role="main"]', title: 'h1', skip: '.headerlink, .rst-footer-buttons' },
    { name: 'mintlify', probe: '#content-area .mdx-content, #content-area .prose', root: '#content-area .mdx-content, #content-area .prose', title: '#content-area h1, #page-title', skip: '[data-component-part="code-block-header"]' },
    { name: 'telegraph', host: /(^|\.)telegra\.ph$/, root: 'article#_tl_editor, article.tl_article_content', title: 'header.tl_article_header h1', byline: 'address a[rel="author"]', skip: 'address' },
  ];

  /** Heading text without the furniture sites hang on it ("[edit]", permalink marks, copy buttons). */
  function headline(sel) {
    const el = $(sel);
    if (!el) return '';
    const FURNITURE = '.mw-editsection, .header-anchor, .headerlink, .anchor, .descriptor, button, [aria-hidden="true"]';
    if (!el.querySelector(FURNITURE)) return clean(el.textContent);
    const c = el.cloneNode(true);
    c.querySelectorAll(FURNITURE).forEach((x) => x.remove());
    return clean(c.textContent);
  }

  function simpleAdapter(def) {
    return {
      name: def.name,
      match: () => (def.host ? def.host.test(location.hostname) && (!def.path || def.path.test(location.pathname)) : !!$(def.probe)),
      extract() {
        const parts = def.rootAll ? $$(def.rootAll) : [richest(def.root)].filter(Boolean);
        if (!parts.length) return null;
        const res = {
          soft: !def.rootAll,
          kind: 'article',
          title: def.title ? headline(def.title) : '',
          byline: def.byline === false ? null : def.byline ? textOf(def.byline) : '',          // null → "there is none": don't fall back to <meta>
          published: def.date === false ? null : def.date ? textOf(def.date) : '',
          siteName: def.site || '',
          parts,
        };
        if (def.bylineAll) {
          const names = $$(def.bylineAll).map((a) => clean(a.textContent)).filter(Boolean);
          if (names.length) res.byline = names.slice(0, 6).join(', ') + (names.length > 6 ? ' et al.' : '');
        }
        if (def.subtitle) res.subtitle = textOf(def.subtitle);
        if (def.skip) res.skip = (el) => el.matches(def.skip);
        return res;
      },
    };
  }

  F.adapters = [xAdapter, stackAdapter, zhihuAdapter, redditAdapter, xhsAdapter, githubAdapter, hnAdapter, ...SIMPLE.map(simpleAdapter)];
})();
