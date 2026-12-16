# 参与叠影 Scrollink

用内置示例复现问题，便于其他人按相同步骤核对结果。

> **示例：核对分张顺序**
> 在「周末摄影社」的「选段」里取消「器材」，保留「天气」和「合照」。选择「导出 → 分张」，下载并解压 ZIP，两张图片应分别对应「天气」和「合照」。

## 报告问题

- 记下版本、系统、浏览器、页面入口和操作步骤。说明在哪一步观察到了什么、原本期待什么。涉及图片尺寸时，注明张数、像素尺寸和文件类型即可。
- 示例以外的素材请自行虚构。公开报告中请移除私人截图、原始工程、账户库、验证码、配置、请求头和完整日志。`.scrollink` 文件即使已加密，仍包含原图。
- 账户、隐私或其他敏感问题按[私下报告说明](SECURITY.md)处理。普通界面或功能问题可在项目的 Issues 中提交，建议一个问题一条。

## 从源码复现

在未设置生产变量的独立工作目录中，使用 Node.js 24.x（至少 24.15）和随附的 npm。Windows PowerShell 如不能直接运行 npm，可用 `npm.cmd`。

先看示例：执行 `npm run preview`，打开 `preview/` 下生成的 HTML。此命令不安装依赖；示例只处理内置素材。

### 验证完整项目

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run verify
```

`verify` 依次检查本机依赖、构建页面、执行测试、通过本机回环 HTTP 演练账户流程、生成预览，并校验本机发行内容。遇到失败，按终端提示修复后重新运行。

账户演练使用 `127.0.0.1` 的临时端口、合成账户与内存收件箱，无需配置 SMTP。[启动本机工作台](docs/getting-started.md) · [真机、收件与上线验收](docs/release-gates.md)

| 改动 | 修改入口 | 复核重点 |
| --- | --- | --- |
| 官网与导航 | `product/web/`、`product/scripts/` | 访客与登录后入口、窄屏导航、旧链接、键盘焦点 |
| 账户和路由 | `views/`、`server/`、[接口说明](docs/api.md) | 注册、重新登录、退出和项目归属 |
| 编辑与导出 | `product/client/`、`contracts/` | 重开旧项目；逐张打开成片，对照选段、遮挡和尺寸 |
| 验证与发布 | `scripts/`、`.github/workflows/` | 干净检出、缺少依赖、校验失败时的退出状态 |

快速测试用 `npm test`，只演练账户流程用 `npm run smoke`。两条命令都会从当前源码重新构建。也可以在 `npm run build` 后直接执行 `node --test tests/navigation-flow.test.mjs` 检查导航。

## 新增或移除文件

发行包只收录审核过的源文件。新增、重命名或删除文件时：

1. 执行 `node scripts/release.mjs --inventory`，对照 [scripts/source-files.txt](scripts/source-files.txt) 检查差异。若新增源码没有出现，先确认其目录和类型是否在 [清单规则](scripts/archive.mjs) 中。
2. 逐项核对内容、许可和文件名，排除缓存、构建结果、密钥与本机数据。按输出顺序手动更新清单，保留已审核的条目。
3. 在 Git 仓库中，逐项暂存需要的文件后，运行 `node scripts/release.mjs --tracked`，核对 Git 跟踪的路径与发行清单，并用 `git diff --cached` 审阅内容。仅解压源码包时跳过此步。
4. 重跑 `npm run verify`。本机打包与版本管理见[发行说明](docs/releasing.md)。

## 提交变更

1. 先确认仓库的授权范围和贡献约定。只提交有权提供的源码或素材；未明确许可的内容请先取得维护者确认。新增第三方组件时核对来源与分发条件，更新[第三方清单](docs/third-party.md)和锁文件。
2. 用小范围改动解决一个明确问题，补上能在改动前失败的测试。修复交互时写出复现路径及前后差异，实际操作并核对结果。
3. 在独立工作目录运行 `npm run verify`。检查差异中未含运行数据、预览成品、构建目录或依赖目录。说明已测平台和未覆盖情形。
4. 在合并请求中附上逐步复核方法。涉及账户、项目格式或依赖的变更，说明旧数据兼容性和回退办法。审阅发现问题后，用同一路径复测并更新结果。

[平台自动检查](.github/workflows/verify.yml)覆盖 Linux 的最低和当前 24.x，以及 Windows、macOS 的当前 24.x。以对应提交的运行结果为准。
