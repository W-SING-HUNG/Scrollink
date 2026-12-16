# 叠影 · 验证指南

[快速开始](getting-started.md) · [图像核对](portfolio.md) · [升级与回退](deploy.md) · [上线条件](release-gates.md)

验收围绕两个任务：访客能否把三屏聊天整理成两张回答；编辑者能否保留工程，换一次会话后继续编辑，并得到与预览一致的成片。

## 安装与验证

使用 Node.js 24.x（至少 24.15）。先核对可信来源提供的文件摘要，再将下载件解压到独立目录。

- [Scrollink-Accounts-1.7.0.zip](https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-Accounts-1.7.0.zip) 带包内清单。解压后、修改前可用 `npm run check:source` 核对，无需安装依赖。
- GitHub 自动生成的 **Source code (zip/tar.gz)** 和 Git 检出不带包内清单。从第二条开始，安装依赖后运行 `npm run verify`。

```sh
npm run check:source
npm run preview
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run verify
```

记录 Node.js 与 npm 版本、测试通过数、失败和跳过数。完整验证会构建站点，运行测试，在回环地址演练两名合成用户、三个独立客户端与四封内存邮件，生成单文件示例，并核对源码清单。需要正式附件时用 `npm run release` 替代最后一条。命令会先运行同一套验证。

## 验证常见任务

| 从哪里开始 | 实际操作与预期 | 定向测试 |
| --- | --- | --- |
| 首页与案例 | 用键盘切换印台，打开案例，放大到「读文字」后切换成片。手机窄屏下核对文案完整、焦点可见、返回位置正确 | [印台](../tests/public-press.test.mjs) · [交互](../tests/kinetic.test.mjs) |
| 单文件示例 | 在「周末摄影社」取消器材，保留天气和合照，使用分隔线。长图 780 × 685，两张分图各 870 × 1,160，A4 一页；按作品页命令对照正文像素 | [文件核对](portfolio.md) · [解析器](../tests/demo-core-files.mjs) |
| 本机登录 | 终端输入 M 查看注册验证码，登录后关停、重开，再重设密码。验证用途与页面一致，重启后能按原账户进入工作台 | [首启](../tests/trial-launch.test.mjs) · [表单](../views/account-ui.test.mjs) |
| 工作台和画布 | 从试用素材进入编辑，修改后返回，取消退出并撤销、重做。平移画布后再点选遮挡，检查普通帧和慢帧惯性 | [工作台](../tests/workspace-editor.test.mjs) · [触控](../tests/stage-gestures.test.mjs) |
| 保存与重开 | 创建两个同名副本；缩小窗口再保存已有大工程。重新打开裁过的项目，恢复原范围，原有遮挡应同时恢复 | [项目连续性](../tests/project-continuity.test.mjs) · [工程文件](../tests/project-envelope.test.mjs) |
| 整组预览 | 选择内置长文，用原样版式切换 3:4、9:16、方图、A4，核对各页有正文、页序正确，选图与导出结果一致 | [预览](../tests/export-atlas.test.mjs) · [编码](../tests/export-codecs.test.mjs) |
| 源码交付 | 在独立空目录解压再构建，核对 ZIP 内各项和预览。若更改一份已列文件后再执行包内核对，应终止并提示不一致 | [清单](../tests/distribution.test.mjs) · [打包](../tests/source-release.test.mjs) |

## 平台与生产部署

项目的持续集成配置包含 Linux、Windows 和 macOS。实际安装、相册、键盘、文件保存及系统分享需要在目标设备验证。运营独立账户站前，按[上线条件](release-gates.md)验证站点、真实邮箱、存储与恢复。
