# 安全与隐私问题 · Security policy

如问题涉及账户、聊天内容、项目文件或备份的意外暴露，**请勿在公开 Issue、PR、讨论或附件里贴详情**。本政策适用于 Scrollink 源码。第三方运营的站点涉及个人账户、删除或数据处理时，请另外联系该站点的运营者。

## 私下报告

1. 使用本仓库的 [Report a vulnerability 私密表单](https://github.com/W-SING-HUNG/Scrollink/security/advisories/new)联系维护者。
2. 若你使用的派生仓库没有私密表单，请先向该维护者确认私下联系方式；公开 Issue 只询问联系方式，不附问题详情。
3. 私下说明版本或提交、操作系统与浏览器、使用模式（单文件示例、本机试用、独立站）、观察到的现象与影响。必要时用虚构数据说明。不要提交真实聊天、邮箱、验证码、口令、Cookie、密钥、数据库、项目文件、备份或原始日志。

## 版本与处理

- 请注明实际使用的版本。报告优先比对当前开发分支与最新发布版；升级或回退参见[部署手册](docs/deploy.md)。
- 使用虚构数据核实影响后，由维护者说明受影响的版本及升级路径。公开说明不包含个人信息或非公开环境配置。

## 使用边界

本机试用只供本机操作。请勿对外转发端口、公开测试收件箱或直接托管构建目录。独立站有单独的[上线检查](docs/release-gates.md)。项目文件可能含未遮挡的原图；分享前请检查导出的成片，不要分享工程。

## English

Please **do not post sensitive details in a public issue, pull request or discussion**. Use this repository’s [private report form](https://github.com/W-SING-HUNG/Scrollink/security/advisories/new). For a fork without private reporting, ask its maintainer for a private contact channel before sharing details. Include the version, platform, mode and observed impact privately. Use fictional examples only. Never attach real conversations, credentials, cookies, verification codes, account databases, projects, backups or raw logs. For personal data held by a hosted instance, contact that operator directly.
