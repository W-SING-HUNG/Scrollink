# 在本机生成发行包

请从完整源码目录操作，保留以点开头的配置文件。Node.js 24.x（最低 24.15）和 npm 已足够，打包不依赖 Git、Python 或系统压缩工具。

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run release
```

命令先按 [verify 流程](../scripts/verify.mjs)构建、测试、演练本机 HTTP、生成离线示例、核对源码清单。验证通过后生成：

```text
release/1.7.0/
  Scrollink-Accounts-1.7.0.zip
  Scrollink-1.7.0-Preview.html
  SHA256SUMS.txt
```

这一步不创建提交、推送、发布、部署或发送邮件。目标目录已存在时拒绝覆盖，先将旧产物移出；新文件全部完成才会出现版本目录。只需检查时使用 `npm run verify`，不会创建发行目录。

## 复核内容

1. 比对外层 `SHA256SUMS.txt` 与实际 ZIP、HTML。Linux 在该版本目录运行 `sha256sum -c SHA256SUMS.txt`，macOS 运行 `shasum -a 256 -c SHA256SUMS.txt`；Windows 用 `Get-FileHash -Algorithm SHA256 -Path *.zip,*.html` 核对。校验和只用于一致性，不证明作者身份。公开时应另外保留可信版本记录。
2. 在独立空目录解压，进入 `Scrollink-Accounts`，修改前运行 `npm run check:source`，逐字节核对内层 `SHA256SUMS.txt` 所列的源码。这一步不需要安装依赖，不检查目录里无关的额外文件。Git 检出没有包内清单，可跳过这一步。运行 `npm run preview`；再按本文安装依赖，运行 `npm run verify`。在相同 Node.js 和压缩库版本下，可重新打包对照两个外层摘要。跨平台先比对内容清单和预览，压缩器版本可能影响 ZIP 字节。
3. 仅收录[清单](../scripts/source-files.txt)中的相对路径。新增或改名后，先运行 `node scripts/release.mjs --inventory` 查看候选，逐项复核后按字典序更新清单。新增目录或文件类型还需更新[类型规则](../scripts/archive.mjs)。不要把整棵工作目录提交或压缩。清单无法识别代码正文里手填的私密内容，公开前仍要人工核对。
4. 若使用 Git，在暂存本次改动后执行 `node scripts/release.mjs --tracked`，核对 Git 跟踪路径与清单一致，并检查暂存后是否又改了文件。仅此项需安装 Git；它不审查正文、历史提交或上层目录。不要在 `npm run release` 时同步编辑；若命令前后源码摘要变化，打包会停止。
5. 通过编辑器完成一个从打开虚构示例到下载成片、另存工程、重开和继续编辑的完整任务。内置测试和试用收件箱不代表第三方邮箱、真实手机或部署目标已通过。

## 素材与权利

- 工作台的四组示例都使用虚构内容。群聊、地图、票面、头像和火锅插画由本项目绘制。素材、生成源与内联图见[署名和素材](credits.md)。
- 摄影社案例 PNG 来自匿名和摘录后的输出，案例缩略图使用同一组素材。改动示例后复验接缝、遮挡、选段和成片。随包附可选绘图源，正常安装和构建使用已渲染的图片。
- [Scrollink Press](../product/scripts/press-type.py) 是项目自绘固定标题字形。系统字体、维护工具和所用软件包按各自条款使用；运行依赖详见[组件清单](third-party.md)。

## 公开源码前

项目采用 [MIT](../LICENSE)；署名、适用范围和第三方声明见[首页](../README.md)。仓库公开与网站上线是两件事。

- 确认源码、文档、示例、字形和标识各自的授权范围，并复核[素材清单](credits.md)及[第三方声明](third-party.md)。授权由相应权利人决定。保留 `private: true` 可防止误发到 npm；它不决定源码授权。[GitHub 许可说明](https://docs.github.com/zh/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository) · [npm 元数据说明](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#private)
- 项目许可生效或变化时，核对 `LICENSE`、`NOTICE`、中英文 README、`package.json` 和锁文件根项中的 SPDX 标识，更新清单并重新构建。变更授权后的源码 ZIP 及校验和应重新生成。
- 推荐从审核过的源码包在全新目录建仓，核对 Git 暂存清单；只保留拟公开内容，不复制 Git 元数据、日志、试用目录、数据库、配置实值、项目原件和备份。若有意把既有仓库改为公开，先按[可见性说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)核对全部历史、分支、标签、附件和 CI 日志。
- 确认拟发布提交的 [CI](../.github/workflows/verify.yml) 在目标平台实际运行通过，按[安全报告指引](../SECURITY.md)核实私下联系渠道。独立站另按[上线条件](release-gates.md)验收。
