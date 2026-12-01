/* ClipCrab · welcome page – a live demo on a deliberately cluttered fake article. */
(() => {
  'use strict';
  const F = globalThis.__clipcrab;
  const zh = F.lang === 'zh';
  const $ = (s) => document.querySelector(s);

  document.documentElement.lang = zh ? 'zh-CN' : 'en';
  F.localize(document);
  document.title = 'ClipCrab · ' + F.t('w.title');
  if (!/Mac/.test(navigator.platform)) $('#k1').textContent = 'Alt';
  if (new URLSearchParams(location.search).get('blocked')) $('#blocked').hidden = false;

  const art = (label, a, b) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 560"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1200" height="560" fill="url(#g)"/><g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="3"><path d="M0 420 C 200 300, 380 480, 600 360 S 980 240, 1200 330"/><path d="M0 470 C 220 380, 420 520, 640 420 S 1000 320, 1200 400" stroke-opacity=".28"/></g><circle cx="930" cy="170" r="74" fill="#fff" fill-opacity=".9"/><text x="80" y="150" font-family="Georgia, 'Songti SC', serif" font-size="64" font-weight="700" fill="#fff">${label}</text></svg>`);

  const copy = zh ? {
    nav: ['首页', '专栏', '播客', '关于'], login: '登录 / 注册',
    ad: '广告 · 限时 3 折！点击领取你的专属优惠 →',
    cookie: '本网站使用 Cookie 来改善体验。<b>全部接受</b>',
    side: ['热门推荐', '10 个你不知道的效率技巧', '为什么你总是读不完收藏夹', '年度书单：编辑部的 20 本书', '订阅我们的周刊', '扫码下载 App'],
    kicker: '阅读 · 第 42 期', title: '把互联网读慢一点', author: '林见山', date: '2026-11-18',
    html: `
      <p>我们每天滑过几百个标题，真正读完的文章却屈指可数。问题很少出在文章本身，而出在它周围的一切：弹窗、侧栏、自动播放的视频，还有那条永远在提醒你“还有 3 篇相关推荐”的横幅。</p>
      <p>好的阅读环境只做一件事——<strong>让文字成为页面上唯一的主角</strong>。纸张做到了这一点已经五百年。</p>
      <figure><img src="${art('慢一点，读进去', '#e5482d', '#f6a86b')}" alt="插图：一条缓缓起伏的曲线" width="1200" height="560"><figcaption>图 1 · 注意力不是被抢走的，是被一点点磨掉的</figcaption></figure>
      <h2>把值得读的东西留下来</h2>
      <p>收藏夹是一座只进不出的仓库。链接会失效，排版会改版，付费墙会立起来。真正属于你的，是那份<em>保存下来的、可以离线翻阅的</em>副本。</p>
      <blockquote>我们不缺内容，缺的是一个能安静读完它的地方。</blockquote>
      <h2>三个小习惯</h2>
      <ul><li>读之前先存下来，而不是“稍后再看”；</li><li>把长文转成 PDF，放进平板或电纸书；</li><li>只留正文，删掉一切与理解无关的东西。</li></ul>
      <p>如果你喜欢动手，也可以用一行脚本批量整理：</p>
      <pre><code class="language-bash">for f in ~/Reading/*.pdf; do
  echo "归档：$f"
done</code></pre>
      <p>读慢一点，并不是读得更少，而是让每一篇都真正留下点什么。</p>`,
  } : {
    nav: ['Home', 'Columns', 'Podcast', 'About'], login: 'Sign in',
    ad: 'AD · 70% off today only! Claim your exclusive deal →',
    cookie: 'We use cookies to improve your experience. <b>Accept all</b>',
    side: ['Trending', '10 productivity tricks you never knew', 'Why your read-later list never shrinks', 'Books of the year: our 20 picks', 'Subscribe to the newsletter', 'Get the app'],
    kicker: 'Reading · Issue 42', title: 'Read the internet a little slower', author: 'Lin Jianshan', date: '2026-11-18',
    html: `
      <p>We scroll past hundreds of headlines a day and finish almost none of the articles behind them. The article is rarely the problem. Everything around it is: the pop-ups, the sidebar, the autoplaying video, the banner that insists there are three more stories you might like.</p>
      <p>A good reading environment does exactly one thing — <strong>it lets the words be the only thing on the page</strong>. Paper has managed that for five hundred years.</p>
      <figure><img src="${art('Slow down, take it in', '#e5482d', '#f6a86b')}" alt="Illustration: a slowly rolling curve" width="1200" height="560"><figcaption>Fig. 1 · Attention is not stolen, it is worn away</figcaption></figure>
      <h2>Keep what is worth reading</h2>
      <p>A bookmark folder is a warehouse nothing ever leaves. Links rot, layouts change, paywalls go up. What is truly yours is the copy you <em>saved and can open offline</em>.</p>
      <blockquote>We are not short of content. We are short of a quiet place to finish it.</blockquote>
      <h2>Three small habits</h2>
      <ul><li>Save before you read, instead of “later”.</li><li>Turn long pieces into PDFs for your tablet or e-reader.</li><li>Keep the text; drop everything that does not help you understand it.</li></ul>
      <p>If you like to tinker, one line of shell keeps the archive tidy:</p>
      <pre><code class="language-bash">for f in ~/Reading/*.pdf; do
  echo "archived: $f"
done</code></pre>
      <p>Reading slower does not mean reading less. It means every piece gets the chance to leave something behind.</p>`,
  };

  document.querySelectorAll('.demo-nav a').forEach((a, i) => { a.textContent = copy.nav[i]; });
  $('.demo-login').textContent = copy.login;
  $('#demo-ad1').textContent = copy.ad;
  $('#demo-cookie').innerHTML = copy.cookie;
  $('#demo-side').innerHTML = `<h4>${copy.side[0]}</h4><ul>${copy.side.slice(1, 4).map((s) => `<li><a>${s}</a></li>`).join('')}</ul><div class="demo-box">${copy.side[4]}</div><div class="demo-box alt">${copy.side[5]}</div>`;
  $('#demo-article').innerHTML = `
    <div class="demo-kicker">${copy.kicker}</div>
    <h1>${copy.title}</h1>
    <div class="demo-byline"><span rel="author">${copy.author}</span> · <time datetime="${copy.date}">${copy.date}</time></div>
    <div class="demo-share"><span>${F.t('w.share')}</span><span>${F.t('w.fav')}</span><span>${F.t('w.like')}</span></div>
    <div class="demo-body">${copy.html}</div>
    <div class="demo-related"><b>${copy.side[0]}</b> · ${copy.side[1]} · ${copy.side[2]}</div>`;

  const go = async (mode) => {
    if (F.clipper.state() === 'idle') {                       // bring the mock article on stage first
      const top = $('.demo').getBoundingClientRect().top + window.scrollY - 24;
      if (Math.abs(window.scrollY - top) > 40) { window.scrollTo({ top, behavior: 'smooth' }); await new Promise((r) => setTimeout(r, 520)); }
    }
    F.clipper.start(mode || 'full');
  };
  $('#try').addEventListener('click', () => go('full'));

  // The toolbar button / shortcut pressed while this tab is active.
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== 'clipcrab:self') return;
    chrome.tabs.getCurrent((tab) => { if (tab && tab.id === msg.tabId) go(msg.mode === 'pick' ? 'full' : msg.mode); });
  });
})();
