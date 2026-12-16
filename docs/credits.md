# 署名与素材 · Credits

**叠影 Scrollink** · [翁成航 (Chenghang Weng) · @W-SING-HUNG](https://github.com/W-SING-HUNG) · [署名文件](../NOTICE)

示例内容和人物均为虚构。下表记录交付文件的来源和验证办法。有权授权的项目代码、文档、虚构示例和项目自绘素材按 [MIT](../LICENSE) 提供。第三方组件适用各自的[许可声明](third-party.md)。不包括用户输入，不授予商标使用权。

| 交付内容 | 来源 | 维护入口 |
| --- | --- | --- |
| 成都干饭小队 | 三张聊天截图与一张对照长图；头像、气泡、地址卡、地图为项目绘图。锅具配图取自新的[项目插画](hotpot.svg) | [示例绘图](../product/scripts/sample-art.cjs) · [配图校对](../product/scripts/hotpot-card.py) |
| 沿河散步指南与露天放映票 | 四张长文插图和一张样票；河景、街区、票面及示意码由程序绘制 | [示例绘图](../product/scripts/sample-art.cjs)；示意码不用于核销 |
| 周末摄影社 | 三张群聊图，含自绘头像、引文和道具图 | [摄影社绘图](../product/scripts/sample-club.cjs) |
| 拼接展示 | [拼接全图](stitch-full.png)由正式版拼接内核从三张摄影社原图生成；[概览](stitching-overview.png)在图外标出两道接缝 | [拼接内核](../product/client/stitch.js) · [摄影社样例](portfolio.md) |
| 界面截图 | [接缝编辑](ui-seam-editor.png)与[分张导出](ui-example-export.png)均为 1.7.0 的实际界面，使用摄影社的虚构素材 | [接缝编辑器](../product/client/seams.js) · [免登录示例](../product/client/demo-desk.js) |
| 成片与对照 | [原始首屏](../product/web/show-before.webp)与摄影社第一屏相同；匿名后对照、三张案例 PNG 和缩略图由该组合成 | [器材](../product/web/case-1.png) · [天气](../product/web/case-2.png) · [合照](../product/web/case-3.png) · [成片核对](portfolio.md) |
| 品牌与文档 | [标记](../product/client/assets/mark.svg)、[印台图形](../product/web/hero-art.html)、[封面](cover.svg)、[流程图](sequence.svg)与 [Scrollink Press](../product/scripts/press-type.py) 自绘标题字形 | [封面生成](../product/scripts/repository-cover.py)；标识的使用不表示官方运营或背书 |
| 第三方代码和字体 | [运行依赖](../package-lock.json)与[第三方声明](third-party.md)分别记录；正文使用设备字体栈。示例绘图排字使用环境中的 Noto Sans CJK SC 和 DejaVu Sans | 源码包只含本项目自绘标题字形，不附 Noto、DejaVu 或其他系统字体文件 |
| 使用者输入 | 用户选入的原图、项目及个人信息归相应权利人；本仓库作品、示例和许可仅涉及交付清单，不涵盖用户输入 | 核对[数据与部署范围](release-gates.md) |

[素材清单](media-inventory.json)列出原生图片、标题字体和内联图的来源，随发行包校验。内置成品无需在安装时重绘。要查看构图源和合成数据参考，可在源码根目录运行：

```sh
node product/scripts/sample-art.cjs ../scrollink-sample-vectors
```

使用尚不存在的输出目录。工具生成 12 张 SVG 与几何记录，不修改发行版图片。渲染会受本机排字和绘图软件影响；正式 WebP、PNG 与嵌入资源按配套校验和核对。配图的独立像素校对使用 Inkscape 1.4、Pillow 13.0 及其 WebP 支持：

```sh
python3 product/scripts/hotpot-card.py --check
```
