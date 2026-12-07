# ClipCrab

网页正文，一键成为漂亮的 PDF。 Clip any article into a clean, beautifully typeset PDF or Markdown.

[主页 · Homepage](https://ihou.github.io/clipcrab/) · [隐私政策 · Privacy policy](https://ihou.github.io/clipcrab/privacy.html)

![ClipCrab](store/promo-marquee-1400x560.png)

点一下工具栏图标，ClipCrab 会在页面上锁定正文、剥掉广告和侧栏，把内容排成一页页干净的版面，然后直接交给浏览器打印保存为 PDF。也可以导出 Markdown / HTML，或者留在本地剪藏库里。

## 安装

1. 下载本仓库（Code → Download ZIP）并解压，然后打开 `chrome://extensions`
2. 打开右上角的「开发者模式」
3. 点「加载已解压的扩展程序」，选择本目录
4. 把 ClipCrab 图标固定到工具栏

需要 Chrome 120 或更高版本。其他 Chromium 浏览器（Edge、Brave、Arc 等）使用同一套扩展接口，应当可用，但没有逐一测试。

## 使用

| 操作 | 方式 |
| --- | --- |
| 剪藏当前页 | 点工具栏图标，或 `Alt+Shift+S`（Mac 为 `⌥⇧S`） |
| 只剪藏一段 | 先选中文字，再点图标；或右键「用 ClipCrab 剪藏选中的内容」 |
| 手动指定区域 | 右键「手动框选要剪藏的区域」，或在排版页点框选按钮；`↑` `↓` 调整范围，`Enter` 完成 |
| 保存为 PDF | 排版页点「保存 PDF」，或 `⌘P` / `Ctrl+P` |
| 删掉不要的段落 | 鼠标移到段落左侧，出现的工具可以删除这一块、它以上或以下的全部；`⌘Z` 撤销 |
| 修改文字 | `E` 进入编辑模式，`Esc` 退出 |
| 切换版式 | `1`–`5`：书卷、清简、杂志、学术、夜读 |
| 调整字号 | `-` / `+` |
| 保存为 Markdown | 排版页点「保存 PDF」左边的「Markdown」，下载 `.md` 文件；`⇧⌘C` 复制到剪贴板 |
| 关闭 | `Esc` |

第一次保存时，系统打印窗口里把「目标打印机」选成「另存为 PDF」，Chrome 会记住这个选择。PDF 的文件名就是文章标题。

排版面板里还可以调整字体、行距、纸张（A4 / Letter / A5 / 不分页的长页）、边距、图片大小，以及是否带目录、页眉页码、文末链接列表。

## 支持的页面

任何文章类网页都会走通用识别（Mozilla Readability + 页面实际渲染样式）。下列站点另有专门适配，结构更准确：

- **X (Twitter)**：长文（Article）、单条帖子、作者自己的连续线程，含引用帖和文章卡片
- **问答与讨论**：知乎（专栏、回答、问题页）、Stack Overflow / Stack Exchange、Hacker News、GitHub（README、Issue、PR、Discussion）、Reddit、V2EX
- **中文内容平台**：微信公众号、掘金、CSDN、博客园、SegmentFault、简书、少数派、豆瓣、哔哩哔哩专栏、小红书、今日头条、36氪、语雀
- **英文与文档**：Wikipedia、Substack、arXiv、Notion、Telegraph，以及 Docusaurus、VitePress、MkDocs、GitBook、Sphinx、Mintlify 搭建的文档站

识别不准时，用「框选」手动指定要保留的区域即可。

## 隐私

- 不上传：正文识别、排版、剪藏库全部在本机完成，没有任何服务器；排版页只会像原网页一样从原站加载文章图片
- 排版偏好（版式、字号、纸张等）会随 Chrome 自带的同步功能保存，其中不含任何文章内容
- 平时只有 `activeTab` 权限，只在你点击图标的那一刻读取当前页面
- 「修复防盗链图片」需要临时申请访问站点的权限，会先征得同意；不点就不会申请

## 目录结构

```
manifest.json
_locales/              扩展名称与菜单的中英文文案
icons/                 图标：icon.svg（深色底，用于 128 / 48）、icon-toolbar*.svg（无底，用于工具栏 32 / 16）
src/
  background.js        工具栏点击、右键菜单、快捷键
  content/clipper.js   页面内的识别动画、框选、排版页容器
  core/
    adapters.js        各站点适配
    extract.js         通用正文识别与元信息
    capture.js         按页面实际渲染结果采集内容
    sanitize.js        白名单清洗
    store.js           设置与剪藏库（chrome.storage.local）
    i18n.js            界面文案（中 / 英）
    crab.js            小螃蟹：识别提示条、排版页顶栏、剪藏库空状态共用，带四种状态动画
  reader/              排版页：预览、编辑、打印、导出
  pages/               欢迎页、剪藏库
  vendor/readability.js
scripts/pack.sh        打包成可上传商店的 zip
store/                 上架 Chrome 应用商店的素材：截图、宣传图、文案、权限说明（不进安装包）
docs/                  主页与隐私政策（GitHub Pages）
```

## 已知限制

- 浏览器内置页面（`chrome://`）、应用商店和内置 PDF 查看器不允许扩展运行
- 需要登录或付费才能看到的内容，只能剪藏页面上已经显示出来的部分
- X 的长线程会自动向下滚动收集，帖子很多时需要等几秒

## 许可证

[MIT](LICENSE)。`src/vendor/readability.js` 来自 Mozilla 的 Readability.js，采用 Apache License 2.0。
