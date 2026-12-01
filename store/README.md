# 上架 Chrome 应用商店

这个目录是上架要用到的全部素材，不会被打进安装包。第一次上架必须在开发者后台手动完成（商店的 API 不能创建新项目），按下面的顺序做，大约 15 分钟。

## 准备

1. 用一个 Google 账号打开 <https://chrome.google.com/webstore/devconsole>，注册开发者并支付一次性注册费。
2. 这个 Google 账号必须开启两步验证，否则不能发布。
3. 隐私政策已经发布在 <https://ihou.github.io/clipcrab/privacy.html>（源文件是 `../docs/privacy.html`）。

## 上传

4. 后台点「新建项目」，上传 `../dist/clipcrab-1.0.0.zip`。安装包有改动时先运行 `sh scripts/pack.sh` 重新生成。

## 商品详情

5. 语言选「中文（简体）」，把 `listing.zh-CN.md` 里的「详细说明」粘贴进去，类别按其中建议选择。主页网址填 `https://ihou.github.io/clipcrab/`，支持网址填 `https://github.com/ihou/clipcrab/issues`。
6. 上传 `screenshots/zh-CN/` 下的 5 张截图，按文件名顺序。
7. 上传 `promo-small-440x280.png`（小宣传图）和 `promo-marquee-1400x560.png`（大横幅，可选）。
8. 把语言切到英文，用 `listing.en.md` 和 `screenshots/en/` 再填一遍。

## 隐私权规范

9. 按 `privacy-practices.md` 逐栏粘贴：单一用途、每个权限的理由、远程代码选「否」、数据使用勾选「网站内容」并确认三条声明。
10. 隐私政策网址填 `https://ihou.github.io/clipcrab/privacy.html`。

## 分发

11. 选择公开，地区按需要勾选，然后点「提交审核」。

## 审核需要知道的

- 多数扩展几天内审完，最长可能几周。
- 这个扩展声明了可选的「所有网站」权限（只用于「修复无法显示的图片」），带这类权限的扩展审核通常更慢。如果想求快，可以去掉这个功能再提交：从 `manifest.json` 里删掉 `declarativeNetRequestWithHostAccess` 和 `optional_host_permissions`，其余功能不受影响，只是防盗链图片无法一键修复。
- 新开发者、新扩展本身也会让审核更久一些。

## 以后更新

改了代码后，把 `manifest.json` 里的 `version` 调高，运行 `sh scripts/pack.sh`，在后台对应项目里上传新包即可。第一次上架完成后，也可以改用商店 API 自动上传。
