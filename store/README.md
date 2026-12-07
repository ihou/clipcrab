# 上架 Chrome 应用商店

1.0.0 已于 2026-12-01 提交审核（项目 ID `kipmkdppihablekhneclkdidbfdlpaco`，通过后自动发布）。下面是当时的做法，更新版本时照做即可。

第一次提交当天被拒：说明里罗列了一长串支持的站点名（X、GitHub、知乎……），被判为「产品说明中有过多关键字」（垃圾内容和商店中的排名，参考 ID Yellow Argon）。删掉罗列、改成按内容类型描述后已重新提交。以后改商店文案（名称、简短说明、详细说明）时不要再列举站点或品牌名。

这个目录是上架要用到的全部素材，不会被打进安装包。第一次上架必须在开发者后台手动完成（商店的 API 不能创建新项目），按下面的顺序做，大约 15 分钟。

## 准备

1. 用一个 Google 账号打开 <https://chrome.google.com/webstore/devconsole>，注册开发者并支付一次性注册费。
2. 这个 Google 账号必须开启两步验证，否则不能发布。
3. 隐私政策已经发布在 <https://ihou.github.io/clipcrab/privacy.html>（源文件是 `../docs/privacy.html`）。

## 上传

4. 后台点「新建项目」，上传 `../dist/clipcrab-1.0.0.zip`。安装包有改动时先运行 `sh scripts/pack.sh` 重新生成。

## 商品详情

5. 默认语言是英语：把 `listing.en.md` 里的 Description 粘贴进去，类别选「工具」。主页网址填 `https://ihou.github.io/clipcrab/`，支持网址填 `https://github.com/ihou/clipcrab/issues`。
6. 上传商店图标 `../icons/icon128.png`，并把 `screenshots/en/` 下的 5 张截图按文件名顺序传到「全球通用的屏幕截图」。
7. 上传 `promo-small-440x280.png`（小宣传图）和 `promo-marquee-1400x560.png`（大横幅，可选）。
8. 把编辑语言切到「中文（中国）」，粘贴 `listing.zh-CN.md` 里的「详细说明」，把 `screenshots/zh-CN/` 下的 5 张截图传到「以当地语言显示的屏幕截图」。

## 隐私权规范

9. 按 `privacy-practices.md` 逐栏粘贴：单一用途、每个权限的理由、数据使用勾选「网站内容」并确认三条声明。后台只为必需权限提供理由栏，可选的站点访问权限写在 `declarativeNetRequestWithHostAccess` 那一栏里。
10. 隐私政策网址填 `https://ihou.github.io/clipcrab/privacy.html`。

## 分发

11. 选择公开，地区按需要勾选，然后点「提交审核」。

## 审核需要知道的

- 多数扩展几天内审完，最长可能几周。
- 这个扩展声明了可选的「所有网站」权限（只用于「修复无法显示的图片」），带这类权限的扩展审核通常更慢。如果想求快，可以去掉这个功能再提交：从 `manifest.json` 里删掉 `declarativeNetRequestWithHostAccess` 和 `optional_host_permissions`，其余功能不受影响，只是防盗链图片无法一键修复。
- 新开发者、新扩展本身也会让审核更久一些。

## 以后更新

改了代码后，把 `manifest.json` 里的 `version` 调高，运行 `sh scripts/pack.sh`，在后台对应项目的「文件包」页点「上传新的软件包」，再到「商品详情」页点「提请审核」。审核期间商店里继续提供已发布的旧版本。1.0.1 于 2026-12-06 这样提交。第一次上架完成后，也可以改用商店 API 自动上传。
