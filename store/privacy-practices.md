# 「隐私权规范」页要填的内容

审核人员读英文，所以每一栏给的是可以直接粘贴的英文，后面附中文说明。每条都和代码的实际行为一一对应，请不要改成代码做不到的说法。

## 单一用途（Single purpose）

```
ClipCrab has one purpose: when the user clicks its toolbar button, it extracts the main article from the current web page and lays it out as clean, printable pages that the user can save as a PDF (through the browser's own print dialog) or export as Markdown/HTML. A local library of the user's saved clips is part of the same purpose.
```

中文：点击图标时提取当前网页正文，排版成可打印的页面，由用户保存为 PDF 或导出 Markdown/HTML；本地剪藏库属于同一用途。

## 权限理由（Permission justification）

### activeTab

```
The extension only acts when the user clicks the toolbar button, uses the keyboard shortcut or picks one of its context-menu items. activeTab gives temporary access to that one tab so the article on it can be read. No content script runs on any page before that.
```

### scripting

```
Used to inject the extension's own bundled scripts (article detection and the in-page overlay) into the active tab after the user invokes the extension. Only files shipped inside the package are injected; no remote code.
```

### storage

```
Stores two things. (1) The articles the user clips and the ones they keep in the library, in chrome.storage.local, on this device only. (2) The user's layout preferences (theme, font size, paper size, margins), in chrome.storage.local and also in chrome.storage.sync, so that Chrome's own sync can carry these few settings to the user's other browsers if they have sync turned on. No article content goes into sync, and the extension itself sends nothing to any server.
```

### unlimitedStorage

```
The local library keeps the full text and layout of every article the user saves. A few dozen long articles exceed the default 10 MB quota of chrome.storage.local, so the quota is lifted to keep saved clips from being lost. The data stays on the user's device.
```

### contextMenus

```
Adds four context-menu entries: "Clip this page", "Clip the selection", "Pick regions to clip" and "Open the library". They are alternative ways to start the same single feature.
```

### declarativeNetRequestWithHostAccess

```
Some image hosts refuse to serve images unless the request carries the Referer of the article they belong to, so images in a clipped article show as broken. When the user clicks "Fix blocked images", the extension adds one session-scoped rule that sets the Referer header to the article's own origin. The rule is limited to image requests, to requests made by the extension's own reader page, and to the single tab in question; it is removed when the tab closes. No request is blocked or redirected and no other header is touched.
```

### 主机权限（Host permission，`<all_urls>`，可选权限）

```
This is an optional permission and is never requested at install time. It is requested at runtime only if the user clicks "Fix blocked images" (see declarativeNetRequestWithHostAccess above), and Chrome shows its own prompt that the user can decline. It has to be broad because article images are served from arbitrary domains and CDNs that cannot be listed in advance. It is used solely for the Referer rule described above; the extension does not read or change any page with it. Normal clipping needs only activeTab.
```

中文：这是可选权限，安装时不会申请。只有用户点了「修复无法显示的图片」才会弹出 Chrome 自己的授权框，可以拒绝。之所以是全部网站，是因为文章图片可能托管在任意域名或 CDN 上，无法预先列举。

## 远程代码（Remote code）

选 **No, I am not using remote code**。所有脚本都在安装包里，没有 `eval`，没有从网络加载的脚本。

## 数据使用（Data usage）

按 Chrome 应用商店的用户数据政策，「剪藏用户访问的网页内容」即使只在本机处理，也算处理用户数据，需要如实披露。

勾选：

- **Website content（网站内容）**：扩展读取用户点击时所在页面的文字和图片地址，用于生成排版结果。

其余各项（个人身份信息、健康、财务、身份验证、个人通讯、位置、网络记录、用户活动）都不勾选。

三条声明全部勾选确认，它们都符合实际情况：

- 不向第三方出售或转移用户数据
- 不把用户数据用于与单一用途无关的目的
- 不把用户数据用于判断信用或放贷

## 隐私政策网址（Privacy policy URL）

必填。因为处理了网页内容，政策要求提供隐私政策，即使数据不离开本机。

填：`https://ihou.github.io/clipcrab/privacy.html`（中英文隐私政策，源文件是 `../docs/privacy.html`）。
