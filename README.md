<h1 align="center">
  <img width="100%" src="docs/cover.svg" alt="叠影 Scrollink · 将多屏聊天拼接成长图，整理为匿名问答。">
</h1>

<p align="center"><strong>把多屏聊天整理成独立问答图。</strong></p>
<p align="center">
  <a href="docs/getting-started.md">快速开始</a> ·
  <a href="docs/portfolio.md">作品解读</a> ·
  <a href="docs/README.md">源码</a> ·
  <a href="README.en.md">English</a>
</p>

## 三屏群聊，三张回答

摄影社出发前，群里有人问：「下雨也去吗？」只截一句「小雨照常」，就漏掉了暴雨改期和通知时间。转发整段聊天，又会带出昵称、集合点和报名码。

叠影在浏览器里拼好截图，为重复头像换上同一代号。选好问答，检查遮挡，再导出长图、分张图片或 A4 PDF。

<p align="center">
  <a href="product/web/case-1.png"><img width="32%" src="product/web/case-1.png" alt="器材：只带手机能否参加"></a>
  <a href="product/web/case-2.png"><img width="32%" src="product/web/case-2.png" alt="天气：小雨照常，暴雨改期"></a>
  <a href="product/web/case-3.png"><img width="32%" src="product/web/case-3.png" alt="合照：发布前征得入镜者同意"></a>
</p>

<p align="center">虚构群聊导出图，点图放大。<br>
<a href="product/web/show-before.webp">原始截图</a> → <a href="product/web/show-after.png">遮挡后</a> → <a href="docs/portfolio.md">选段成片</a></p>

## 选择一种开始方式

### 直接体验

已有 **Scrollink-1.7.0-Preview.html** 时，直接用桌面浏览器打开。若拿到的是源码，可在根目录使用 [Node.js](https://nodejs.org/) 24.x（至少 24.15，含 npm）生成它：

```sh
npm run preview
```

打开 `preview/Scrollink-1.7.0-Preview.html`，选择 **试用一段聊天**。在「选段」里取消「器材」，保留「天气」与「合照」，再选择「导出 → 分张 → 下载 ZIP」，确认「保存 ZIP」。下载的 ZIP 应当只有上面第二、第三组问答。演示只使用内置素材和预设匿名位置。

### 用自己的截图

使用 Node.js 24.x（至少 24.15）。Windows 可双击 `Start-Trial.cmd`；也可以在项目目录运行：

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run trial
```

1. 在本机打开 [http://127.0.0.1:4391/](http://127.0.0.1:4391/)，选择「登录 → 注册测试账户」。
2. 填入 `demo@example.invalid`，另设 15–128 字符的测试密码。进入验证页后，在启动窗口输入 **M** 并回车，回到原页面输入最新的 6 位验证码。邮件只在本机模拟。
3. 在工作台新建项目，按阅读顺序选图；也可打开内置素材。逐处确认接缝，补充遮挡，选取需要的片段，逐屏检查后导出。
4. 想继续编辑，先**保存项目**，设置独立的项目密码。在启动窗口输入 **Q** 并回车停止。再次运行 `npm run trial` 后，用原测试账户登录。

首次安装需联网。预览与试用均无需配置真实邮箱或域名。遇到安装、启动或本机项目问题，先看[快速开始与排障](docs/getting-started.md)。

## 分享成片，保留工程

| 用途 | 文件或位置 | 说明 |
| --- | --- | --- |
| 分享 | 长图或单张 PNG、多张 ZIP、图片型 A4 PDF | 分享前打开成片，复核头像、昵称、引用、号码和图码。PDF 不含可搜索的文字层。 |
| 下次接着做 | 当前浏览器、站点和账户下的本机项目 | 原图和编辑内容加密，项目名、时间和大小可见。清除网站数据、换浏览器或换域名之前先下载工程备份。 |
| 换设备 | 加密的 `.scrollink` 工程 | 含未遮挡原图，文件名可见。请勿把工程当成片分享。 |

项目密码至少 8 个字符，与登录密码分开。请妥善保存，遗失后无法通过账户找回。再次编辑后需要重新保存。

支持静态 PNG、JPEG、WebP，每组至多 24 张，每张不超过 24 MiB、1,600 万像素及 4,096 × 16,384 像素。窄屏和低内存设备有更低的整组像素上限。图案相似的头像可能来自不同的人。导出前，请逐屏确认接缝与代号。

## 开发与自托管

- **参与开发**：[更新记录](CHANGELOG.md) · [架构和文档索引](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [安全与隐私报告](SECURITY.md)
- **验证和打包**：安装依赖后运行 `npm run verify`。收到配套源码 ZIP 时，修改前还可用 `npm run check:source` 核对包内清单。`npm run release` 验证后在本机生成源码 ZIP、单文件示例和校验和。[发行说明](docs/releasing.md) · [1.7.0 验收](docs/verification.md)
- **独立站**：[部署与恢复](docs/deploy.md) · [接口](docs/api.md) · [上线条件](docs/release-gates.md)。独立邮箱账户支持注册、验证、登录、找回和改密。单实例 SQLite 支持最多 50 个受邀邮箱。项目保留在浏览器本地。正式站另需 HTTPS、私有持久卷和发件服务。

## 作者与许可

[翁成航 (Chenghang Weng)](https://github.com/W-SING-HUNG) · [NOTICE](NOTICE) · [素材与署名](docs/credits.md)

项目自有且有权授权的代码、文档、虚构示例和自绘素材（含图标、封面与标题字形）采用 [MIT 许可](LICENSE)。[第三方组件](docs/third-party.md)按各自许可使用；用户输入不在本项目许可范围内。MIT 许可不授予项目商标使用权，也不表示官方背书。
