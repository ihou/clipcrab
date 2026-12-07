/*
 * ClipCrab · strings (zh / en). Shared by the content script and every page.
 *   F.t('key')            → string
 *   F.t('key', { n: 3 })  → with {n} filled in
 *   F.t('key', 'default') → default when the key is unknown
 */
(() => {
  'use strict';
  const F = (globalThis.__clipcrab = globalThis.__clipcrab || {});
  if (F.i18nReady) return;

  const zh = {
    // extraction
    video: '视频', answer: '回答', comment: '评论',
    // in-page HUD
    'hud.scanning': '正在识别正文…',
    'hud.thread': '正在展开线程 · 已收集 {n} 条',
    'hud.error': '这个页面暂时无法剪藏，刷新后再试一次',
    'hud.empty': '没有找到可剪藏的内容', 'hud.loading': '等待页面加载…', 'hud.notReady': '页面还没有加载完，稍等一下再试',
    'kind.x-article': 'X 长文', 'kind.x-thread': 'X 线程 · {n} 条', 'kind.x-post': 'X 帖子', 'kind.qa': '问答',
    'kind.article': '文章', 'kind.selection': '选中内容', 'kind.picked': '框选内容', 'kind.doc': '文档',
    'kind.thread': '讨论', 'kind.post': '帖子', 'kind.fallback': '页面内容',
    'unit.words': '{n} 字', 'unit.images': '{n} 图', 'unit.min': '{n} 分钟', 'unit.pages': '约 {n} 页', 'unit.longPage': '连续长页',
    // picker
    'pick.hint': '点击要保留的区域，可以多选',
    'pick.keys': '↑ ↓ 调整范围　Enter 完成　Esc 取消',
    'pick.done': '完成', 'pick.cancel': '取消', 'pick.empty': '先点选至少一个区域',
    // reader · bar
    'tip.undo': '撤销', 'tip.edit': '编辑文字', 'tip.pick': '重新框选区域', 'tip.more': '更多', 'tip.md': '下载 .md 文件 · {k} 复制为 Markdown', 'tip.style': '排版面板', 'tip.close': '关闭',
    'tip.t.del': '删除这一块', 'tip.t.above': '删除此处以上的全部', 'tip.t.below': '删除此处以下的全部',
    'save': '保存 PDF', 'save.images': '载入图片 {a}/{b}', 'save.preparing': '正在排版…', 'save.done': '已交给打印',
    'chip.selection': '仅选中内容 · 改为全文', 'chip.picked': '框选内容 · 改为自动识别',
    // reader · menu
    'm.copyMd': '复制为 Markdown', 'm.saveMd': '下载 Markdown', 'm.saveHtml': '下载 HTML', 'm.copyText': '复制纯文本',
    'm.openTab': '在新标签页打开', 'm.library': '剪藏库', 'm.source': '打开原文', 'm.keys': '快捷键', 'm.fixImg': '修复无法显示的图片',
    // reader · panel
    'p.theme': '版式', 'p.type': '文字', 'p.page': '纸张', 'p.content': '内容',
    'theme.paper': '书卷', 'theme.clean': '清简', 'theme.magazine': '杂志', 'theme.academic': '学术', 'theme.night': '夜读',
    'p.fontAuto': '默认', 'p.fontSerif': '宋体', 'p.fontSans': '黑体', 'p.fontKai': '楷体',
    'p.size': '字号', 'p.leading': '行距', 'p.long': '长页',
    'p.mNarrow': '窄边距', 'p.mNormal': '适中', 'p.mWide': '宽边距',
    'p.imgFull': '大图', 'p.imgMedium': '中图', 'p.imgSmall': '小图', 'p.imgNone': '无图',
    'p.meta': '来源信息', 'p.toc': '目录', 'p.pageNo': '页眉与页码', 'p.notes': '链接地址列在文末', 'p.justify': '两端对齐', 'p.keepBg': 'PDF 保留纸张底色',
    'p.reset': '恢复默认',
    // reader · document
    'doc.toc': '目录', 'doc.notes': '链接', 'doc.source': '原文', 'doc.clipped': '剪藏于 {d}', 'doc.untitled': '未命名',
    // reader · feedback
    'toast.removed': '已删除 {n} 块内容', 'toast.undo': '撤销', 'toast.copied': '已复制到剪贴板', 'toast.saved': '已下载 {f}',
    'toast.editOn': '编辑模式：直接修改文字，按 Esc 退出', 'toast.editOff': '已退出编辑',
    'toast.weak': '这个页面没有明显的正文，已保留主要内容。可以点「框选」手动指定。', 'toast.pick': '框选',
    'toast.hint': '把鼠标移到任意段落左侧，就能删掉不需要的内容', 'toast.ok': '知道了',
    'toast.broken': '{n} 张图片受防盗链限制无法显示', 'toast.fix': '一键修复', 'toast.fixed': '图片已恢复', 'toast.fixFail': '这些图片仍然无法加载，可能已被原站删除', 'toast.inLibrary': '已存入剪藏库',
    'toast.missing': '这份剪藏已过期，请回到原网页重新剪藏',
    // print guide
    'g.title': '最后一步', 'g.body': '接下来会打开系统打印窗口。把「目标打印机」选成「另存为 PDF」再点保存——Chrome 会记住这个选择，以后一键就好。',
    'g.dest': '目标打印机', 'g.destValue': '另存为 PDF', 'g.pages': '页面', 'g.all': '全部', 'g.save': '保存', 'g.go': '好，继续',
    // keys
    'k.title': '快捷键', 'k.close': '关闭',
    'k.save': '保存为 PDF', 'k.undo': '撤销删除', 'k.del': '删除鼠标所指的块', 'k.theme': '切换版式', 'k.size': '调整字号', 'k.edit': '编辑文字', 'k.copy': '复制 Markdown', 'k.close2': '关闭 ClipCrab',
    // welcome / library
    'w.title': '网页正文，一键成为漂亮的 PDF', 'lib.title': '剪藏库', 'lib.empty': '还没有剪藏。打开任意文章，点一下工具栏里的 ClipCrab。',
    'lib.search': '搜索标题、站点、作者…', 'lib.open': '打开', 'lib.delete': '删除', 'lib.count': '{n} 篇', 'lib.none': '没找到匹配的剪藏，换个关键词试试。',
    'w.lede': '点一下，ClipCrab 自动认出正文，剥掉广告、侧栏和弹窗，排成一页页干净的版面。存成 PDF、Markdown，或者留在本地剪藏库里。',
    'w.try': '就在这个页面试一下', 'w.or': '或者按',
    'w.step1': '打开任意文章，点工具栏里的 ClipCrab 图标', 'w.step2': '看它锁定正文——不满意就删块、框选或换版式', 'w.step3': '按 ⌘P / Ctrl+P，保存为 PDF',
    'w.f1t': '认得出正文', 'w.f1': 'X 长文与线程、公众号、知乎、掘金、Stack Overflow、GitHub、各类博客与文档站——专门适配，其余交给通用引擎。',
    'w.f2t': '所见即所得', 'w.f2': 'PDF 长什么样，屏幕上就是什么样。五套版式、字号行距、纸张边距，改动实时呈现。',
    'w.f3t': '不想要的，一下删掉', 'w.f3': '鼠标移到段落左侧就能删块，也可以删掉“此处以上 / 以下的全部”。删错了按 ⌘Z。',
    'w.f4t': '自己框选', 'w.f4': '识别得不对？手动点选页面上的任意区域，多选、扩大缩小范围都行。',
    'w.f5t': '不止 PDF', 'w.f5': '复制或下载 Markdown，导出独立 HTML，或者存进本地剪藏库随时再读。',
    'w.f6t': '只在你的电脑上', 'w.f6': '没有账号，没有服务器，不上传任何内容。只有你点击时才读取当前页面。',
    'w.pin': '小提示：点浏览器工具栏的拼图图标，把 ClipCrab 固定在工具栏上。',
    'w.blockedTitle': '这个页面无法剪藏', 'w.blockedBody': '浏览器不允许扩展在内置页面、应用商店和 PDF 查看器里运行。换一个普通网页就可以——也可以先在下面试试。',
    'w.share': '分享', 'w.fav': '收藏', 'w.like': '赞 1.2k',
  };

  const en = {
    video: 'Video', answer: 'Answer', comment: 'Comment',
    'hud.scanning': 'Finding the article…',
    'hud.thread': 'Unrolling thread · {n} post{s}',
    'hud.error': 'Couldn’t clip this page. Reload it and try again.',
    'hud.empty': 'Nothing to clip here', 'hud.loading': 'Waiting for the page to load…', 'hud.notReady': 'This page is still loading. Try again in a moment.',
    'kind.x-article': 'X Article', 'kind.x-thread': 'X thread · {n} post{s}', 'kind.x-post': 'X post', 'kind.qa': 'Q&A',
    'kind.article': 'Article', 'kind.selection': 'Selection', 'kind.picked': 'Picked regions', 'kind.doc': 'Document',
    'kind.thread': 'Discussion', 'kind.post': 'Post', 'kind.fallback': 'Page content',
    'unit.words': '{n} word{s}', 'unit.images': '{n} image{s}', 'unit.min': '{n} min', 'unit.pages': '~{n} page{s}', 'unit.longPage': 'One long page',
    'pick.hint': 'Click the parts you want to keep',
    'pick.keys': '↑ ↓ resize　Enter done　Esc cancel',
    'pick.done': 'Done', 'pick.cancel': 'Cancel', 'pick.empty': 'Pick at least one region first',
    'tip.undo': 'Undo', 'tip.edit': 'Edit text', 'tip.pick': 'Pick regions again', 'tip.more': 'More', 'tip.md': 'Download a .md file · {k} copies Markdown', 'tip.style': 'Style panel', 'tip.close': 'Close',
    'tip.t.del': 'Remove this block', 'tip.t.above': 'Remove everything above', 'tip.t.below': 'Remove everything below',
    'save': 'Save PDF', 'save.images': 'Loading images {a}/{b}', 'save.preparing': 'Typesetting…', 'save.done': 'Sent to print',
    'chip.selection': 'Selection only · use full article', 'chip.picked': 'Picked regions · detect automatically',
    'm.copyMd': 'Copy as Markdown', 'm.saveMd': 'Download Markdown', 'm.saveHtml': 'Download HTML', 'm.copyText': 'Copy plain text',
    'm.openTab': 'Open in a new tab', 'm.library': 'Library', 'm.source': 'Open original', 'm.keys': 'Keyboard shortcuts', 'm.fixImg': 'Fix blocked images',
    'p.theme': 'Theme', 'p.type': 'Type', 'p.page': 'Page', 'p.content': 'Content',
    'theme.paper': 'Paper', 'theme.clean': 'Clean', 'theme.magazine': 'Magazine', 'theme.academic': 'Academic', 'theme.night': 'Night',
    'p.fontAuto': 'Auto', 'p.fontSerif': 'Serif', 'p.fontSans': 'Sans', 'p.fontKai': 'Kai',
    'p.size': 'Size', 'p.leading': 'Leading', 'p.long': 'Long',
    'p.mNarrow': 'Narrow', 'p.mNormal': 'Normal', 'p.mWide': 'Wide',
    'p.imgFull': 'Large', 'p.imgMedium': 'Medium', 'p.imgSmall': 'Small', 'p.imgNone': 'None',
    'p.meta': 'Source details', 'p.toc': 'Table of contents', 'p.pageNo': 'Header & page numbers', 'p.notes': 'List link URLs at the end', 'p.justify': 'Justify text', 'p.keepBg': 'Keep paper colour in PDF',
    'p.reset': 'Reset to defaults',
    'doc.toc': 'Contents', 'doc.notes': 'Links', 'doc.source': 'Source', 'doc.clipped': 'Clipped {d}', 'doc.untitled': 'Untitled',
    'toast.removed': 'Removed {n} block{s}', 'toast.undo': 'Undo', 'toast.copied': 'Copied to clipboard', 'toast.saved': 'Downloaded {f}',
    'toast.editOn': 'Editing: change the text directly, Esc to finish', 'toast.editOff': 'Editing finished',
    'toast.weak': 'No obvious article on this page, so the main content was kept. Use Pick to choose regions yourself.', 'toast.pick': 'Pick',
    'toast.hint': 'Hover the left edge of any paragraph to remove what you don’t need', 'toast.ok': 'Got it',
    'toast.broken': '{n} image{s} blocked by hotlink protection', 'toast.fix': 'Fix', 'toast.fixed': 'Images restored', 'toast.fixFail': 'These images still fail to load. They may be gone from the site', 'toast.inLibrary': 'Saved to library',
    'toast.missing': 'This clip has expired. Go back to the page and clip it again.',
    'g.title': 'One last step', 'g.body': 'The system print dialog opens next. Set “Destination” to “Save as PDF”, then Save. Chrome remembers the choice, so next time it is a single click.',
    'g.dest': 'Destination', 'g.destValue': 'Save as PDF', 'g.pages': 'Pages', 'g.all': 'All', 'g.save': 'Save', 'g.go': 'Continue',
    'k.title': 'Keyboard shortcuts', 'k.close': 'Close',
    'k.save': 'Save as PDF', 'k.undo': 'Undo removal', 'k.del': 'Remove the block under the pointer', 'k.theme': 'Switch theme', 'k.size': 'Change font size', 'k.edit': 'Edit text', 'k.copy': 'Copy Markdown', 'k.close2': 'Close ClipCrab',
    'w.title': 'Any article, one click, a beautiful PDF', 'lib.title': 'Library', 'lib.empty': 'Nothing clipped yet. Open any article and click ClipCrab in the toolbar.',
    'lib.search': 'Search title, site, author…', 'lib.open': 'Open', 'lib.delete': 'Delete', 'lib.count': '{n} clip{s}', 'lib.none': 'Nothing matches. Try another word.',
    'w.lede': 'One click and ClipCrab finds the article, strips the ads, sidebars and pop-ups, and sets it on clean pages. Save it as a PDF or Markdown, or keep it in your local library.',
    'w.try': 'Try it right here', 'w.or': 'or press',
    'w.step1': 'Open any article and click the ClipCrab icon in the toolbar', 'w.step2': 'Watch it lock onto the text — remove blocks, pick regions or restyle if you like', 'w.step3': 'Press ⌘P / Ctrl+P and save the PDF',
    'w.f1t': 'It knows what the article is', 'w.f1': 'X articles and threads, Stack Overflow, GitHub, Wikipedia, Substack, docs sites and blogs get dedicated handling; a general engine takes care of the rest.',
    'w.f2t': 'What you see is the PDF', 'w.f2': 'The page on screen is the page you get. Five themes, type size, leading, paper and margins — every change is live.',
    'w.f3t': 'Remove anything in one move', 'w.f3': 'Hover the left edge of a paragraph to remove it, or drop everything above or below a point. ⌘Z brings it back.',
    'w.f4t': 'Pick it yourself', 'w.f4': 'Detection got it wrong? Click any regions of the page by hand — multi-select, grow or shrink the range.',
    'w.f5t': 'More than PDF', 'w.f5': 'Copy or download Markdown, export standalone HTML, or keep clips in a local library to read again.',
    'w.f6t': 'Stays on your computer', 'w.f6': 'No account, no server, nothing uploaded. ClipCrab only reads the current page when you click it.',
    'w.pin': 'Tip: click the puzzle icon in the browser toolbar and pin ClipCrab.',
    'w.blockedTitle': 'This page can’t be clipped', 'w.blockedBody': 'Browsers don’t let extensions run on built-in pages, the Web Store or the PDF viewer. Any ordinary web page works — or try the demo below.',
    'w.share': 'Share', 'w.fav': 'Save', 'w.like': '1.2k likes',
  };

  let ui = '';
  try { ui = chrome.i18n.getUILanguage(); } catch { ui = ''; }
  ui = ui || navigator.language || 'en';
  const lang = /^zh/i.test(ui) ? 'zh' : 'en';
  const dict = lang === 'zh' ? zh : en;

  function t(key, arg) {
    let s = dict[key];
    if (s == null) s = en[key];
    if (s == null) return typeof arg === 'string' ? arg : key;
    // {s} is the English plural ending: empty when {n} is exactly one
    if (arg && typeof arg === 'object') s = s.replace(/\{(\w+)\}/g, (m, k) => (arg[k] != null ? arg[k] : k === 's' ? (String(arg.n) === '1' ? '' : 's') : m));
    return s;
  }

  /** Fill [data-i18n] / [data-i18n-ph] inside a root. */
  function localize(root) {
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.getAttribute('data-i18n'));
    for (const el of root.querySelectorAll('[data-i18n-ph]')) el.setAttribute('placeholder', t(el.getAttribute('data-i18n-ph')));
  }

  const fmtNum = (n) => { try { return new Intl.NumberFormat(lang === 'zh' ? 'zh-CN' : 'en-US').format(n); } catch { return String(n); } };

  F.lang = lang;
  F.t = t;
  F.localize = localize;
  F.fmtNum = fmtNum;
  F.i18nReady = true;
})();
