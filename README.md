<h1 align="center">叠影 Scrollink</h1>

<p align="center"><strong>拼接长图，匿名分享。</strong></p>
<p align="center">在浏览器里对齐多屏截图，遮挡隐私，把完整记录或选中的问答导出为图片与 PDF。</p>
<p align="center">
  <a href="https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-1.7.0-Preview.html"><strong>下载免安装示例</strong></a>&nbsp;·&nbsp;
  <a href="https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-Accounts-1.7.0.zip"><strong>完整源码</strong></a><br>
  <a href="docs/getting-started.md">快速开始</a>&nbsp;·&nbsp;
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="docs/stitch-full.png"><img width="100%" src="docs/stitching-overview.png" alt="三张 780 × 1,688 的虚构聊天截图，经两处重叠对齐，拼成 780 × 3,564 的完整长图。"></a>
</p>
<p align="center">
  周末摄影社 · 三张原图 → 两道接缝 → 一张完整长图<br>
  A、B 是图外的接缝标记，完整长图为未遮挡的虚构示例。<br>
  <a href="product/client/assets/club-1.webp">原图 1</a> ·
  <a href="product/client/assets/club-2.webp">原图 2</a> ·
  <a href="product/client/assets/club-3.webp">原图 3</a> ·
  <a href="docs/stitch-full.png"><strong>查看 780 × 3,564 完整长图</strong></a>
</p>

## 从接缝到成片

「小雨照常」只回答了一半。先检查截图交接处有没有重复或漏字，再把头像换成统一代号，保留暴雨改期的条件和通知时间。下面是同一组虚构素材的两步实际操作。

<p align="center">
  <a href="docs/ui-seam-editor.png"><img width="100%" src="docs/ui-seam-editor.png" alt="工作台的接缝编辑：左侧是相邻两张原图及橙色裁切线，右侧显示拼接后接缝附近的内容。"></a>
</p>
<p align="center"><strong>1. 调整接缝。</strong> 工作台并排显示相邻原图和结果，可沿橙线调整裁切。</p>

<p align="center">
  <a href="docs/ui-example-export.png"><img width="100%" src="docs/ui-example-export.png" alt="免登录示例的导出界面：天气和合照已匿名，右侧显示分张 ZIP 已生成，包内有两张图。"></a>
</p>
<p align="center"><strong>2. 预览并出图。</strong> 免登录示例保留已匿名的「天气」与「合照」，各自导出为一张图。</p>

<p align="center">
  <a href="product/web/show-before.webp">遮挡前</a> → <a href="product/web/show-after.png"><strong>遮挡后</strong></a> ·
  <a href="docs/portfolio.md">查看这组案例怎么做</a>
</p>

<details>
<summary>查看三张导出样例</summary>

<p align="center">
  <a href="product/web/case-1.png"><img width="32%" src="product/web/case-1.png" alt="器材问答：只带手机能否参加。"></a>
  <a href="product/web/case-2.png"><img width="32%" src="product/web/case-2.png" alt="天气问答：小雨照常，暴雨改期。"></a>
  <a href="product/web/case-3.png"><img width="32%" src="product/web/case-3.png" alt="合照问答：发布前征得入镜者同意。"></a>
</p>

</details>

## 试一次拼接与出图

1. 在桌面浏览器打开下载好的 `Scrollink-1.7.0-Preview.html`，选择「试用一段聊天」。
2. 在「拼接」切换「三张原图」和「拼接结果」，点两道接缝核对重叠。切到「匿名」，查看同一组素材的遮挡效果。
3. 在「选段」取消「器材」，保留「天气」和「合照」；选择「导出 → 分张 → 下载 ZIP」，再点「保存 ZIP」。解压后应当只看到这两张问答图。

离线示例只使用内置素材和预设遮挡，无需安装或登录。下载[示例成片](https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-1.7.0-Examples.zip)也可以直接查看长图、分张和 PDF。

## 用自己的截图

下载[完整源码 `Scrollink-Accounts-1.7.0.zip`](https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-Accounts-1.7.0.zip)，解压并进入含 `package.json` 的目录。安装 [Node.js](https://nodejs.org/) 24.x（至少 24.15，含 npm）。Windows 可双击 `Start-Trial.cmd`；Windows、macOS、Linux 也可用终端启动：

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run trial
```

在 [本机首页](http://127.0.0.1:4391/) 选择「登录 → 注册测试账户」，用 `demo@example.invalid` 和 15–128 字符的独立测试密码注册。在启动窗口输入 **M** 并回车，回原浏览器填写收件箱里最新的注册验证码。进入工作台后新建项目或打开内置素材。首次安装需联网；测试邮件只出现在本机收件箱。详见[快速开始与排障](docs/getting-started.md)。

| 用途 | 使用方式 |
| --- | --- |
| 分享成片 | 选长图 PNG、分张 PNG/ZIP 或图片型 A4 PDF。发送前打开成片，复核接缝、头像、昵称、引文和图码。 |
| 下次继续 | 用「保存项目」加密保存。浏览器、站点、账户需与保存时相同；项目名、时间和大小可见。 |
| 换设备 | 下载加密的 `.scrollink` 工程，单独保管项目密码。它包含原图，文件名可见；对外分享请选择成片。 |

支持静态 PNG、JPEG、WebP。每组最多 24 张，每张至多 24 MiB、1,600 万像素，尺寸上限 4,096 × 16,384；窄屏和低内存设备的整组预算更小。图案相似的头像可能来自不同的人，请逐屏确认代号和遮挡。项目密码与登录密码独立，遗失后无法找回。

## 验证、开发与自托管

- **校验下载件**：仅上面的 `Scrollink-Accounts-1.7.0.zip` 带包内清单，解压后、修改前可运行 `npm run check:source`。GitHub 自动生成的 **Source code (zip/tar.gz)** 与 Git 检出不带清单；安装依赖后用 `npm run verify`。也可以从任一源码副本运行 `npm run preview`，无需安装项目依赖。
- **参与开发**：[更新记录](CHANGELOG.md) · [开发与文档索引](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [验证指南](docs/verification.md) · [私下报告安全问题](SECURITY.md)
- **运行独立站**：独立邮箱账户支持注册、验证、登录、找回和改密。单实例 SQLite 最多允许 50 个受邀邮箱；项目保存在浏览器，不会随登录同步。部署需配置 HTTPS、私有持久卷和邮件服务。[部署与恢复](docs/deploy.md) · [接口](docs/api.md) · [上线检查](docs/release-gates.md)

## 作者与许可

[翁成航 (Chenghang Weng)](https://github.com/W-SING-HUNG) · [NOTICE](NOTICE) · [素材与署名](docs/credits.md)

项目自有且有权授权的代码、文档、虚构示例、自绘图标、封面与标题字形使用 [MIT 许可](LICENSE)。[第三方组件](docs/third-party.md)保留各自条款。用户输入、项目商标使用权与官方背书不在许可范围内。
