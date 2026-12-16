# 叠影开发地图

按任务找入口：[网站导航](navigation.md) · [本机上手](getting-started.md) · [贡献](../CONTRIBUTING.md) · [接口](api.md) · [生成发行包](releasing.md) · [部署](deploy.md)。

## 从网址找到负责的代码

| 入口 | 职责 | 维护位置 |
| --- | --- | --- |
| `/` | 产品说明。访客从示例开始，已登录者进入工作台。 | [首页](../product/web/home.html) 和 [页面生成器](../product/scripts/site-home.mjs) |
| `/examples`、`/help`、`/privacy` | 看成片、查步骤、了解账户和数据。与首页共用一套导航，不重复维护移动菜单。 | [公共外壳](../product/web/navigation.mjs)、[栏目](../product/web/portal.mjs)、[内容](../product/web/copy.mjs) |
| `/demo` | 免登录编辑内置场景，携带本次选择生成文件，不接收个人图片。 | [示例生成器](../product/scripts/demo-page.mjs)、[场景状态](../product/client/demo-scene.js) |
| `/login` 等 | 单独处理邮箱账户、验证、找回和退出；不在官网代收信息。 | [账户流程](../server/account-routes.mjs)、[账户界面](../views/account.mjs) |
| `/app` | 校验身份后显示工作台，继续项目或创建新内容。 | [服务分发](../server/app.mjs)、[会话](../server/sessions.mjs)、[工作台首页](../product/client/workbench.js)、[编辑流程](../product/client/app.js) |

旧书签只由[固定跳转表](../product/web/legacy.mjs)接入，不构成另一套导航。服务端先按身份和运行方式选择构建结果，**构建件数量不是页面数量**。单文件示例由[离线装配器](../preview/sampler.mjs)仅选出公开页面和虚构示例；它不是账户站点。

## 从一组图片到文件

1. [读取图片头与预算](../product/client/imports.js)，再解码。将同一纵列上相邻图片交给[拼接](../product/client/stitch.js)和[接缝编辑](../product/client/seams.js)。[核心状态](../product/client/core.js)保留原图坐标与遮挡关系。
2. [坐标与相机](../product/client/stage-geometry.js)不依赖 DOM；[画布控件](../product/client/stage-surface.js)负责界面与接缝标尺；[视口绘制](../product/client/stage-painter.js)负责当前可见像素、匿名图层、标注草稿与缓存；[交互控制器](../product/client/stage.js)负责手势、键盘、异常恢复和销毁。改缩放算法先看几何，改控件先看表层。
3. [图案匹配](../product/client/privacy.js)和[重复昵称](../product/client/nickname.js)给出候选。人核对并补充后，由[选段](../product/client/excerpt.js)计算保留范围，[检查](../product/client/share-review.js)查看成片内容。
4. [渲染](../product/client/export-render.js)和[编码](../product/client/export-binary.js)生成成片。需要可编辑版本时，走[工程编解码](../product/client/project-codec.js)与[本机存储](../product/client/project-store.js)，不经成片导出接口。
5. [项目合同](../contracts/project-v1.mjs)只是离线验证未来接口的约定。没有启用网络同步。账户备份也不含浏览器中的项目，见[数据边界](architecture.md)。

## 从改动到复核

- 更新官网、账户或工作台，先做一次实际操作，再按[贡献指南](../CONTRIBUTING.md)验证。无需登录即可用 `npm run preview` 生成官网示例。账户和个人截图流程必须启动工作台。
- 同一套 [Node 验证器](../scripts/verify.mjs)用于本机与[持续集成](../.github/workflows/verify.yml)。完整发行步骤见[本机打包](releasing.md)，上线条件见[独立站验收](release-gates.md)。
- 使用[验证指南](verification.md)复核安装、编辑与导出。面向使用者的版本说明见[更新记录](../CHANGELOG.md)。
