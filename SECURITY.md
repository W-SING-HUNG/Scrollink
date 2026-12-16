# 安全与隐私问题 · Security policy

如问题涉及账户、聊天内容、项目文件或备份的意外暴露，**请勿在公开 Issue、PR、讨论或附件里贴详情**。本政策适用于 Scrollink 源码。第三方运营的站点涉及个人账户、删除或数据处理时，请另外联系该站点的运营者。

## 私下报告

1. 在发布本源码的 GitHub 仓库查看 **Security and quality → Advisories → Report a vulnerability**。若该仓库已启用[私密报告](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately)，请用该表单联系维护者。仅添加本文件不会自动启用此功能。
2. 入口不可见时，可向维护者询问「请提供安全问题的私密联系渠道」。若只能发公开 Issue，只发这句话；得到经确认的私密渠道后再讨论详情。
3. 私下说明版本或提交、操作系统与浏览器、使用模式（单文件示例、本机试用、独立站）、观察到的现象与影响。必要时用虚构数据说明。不要提交真实聊天、邮箱、验证码、口令、Cookie、密钥、数据库、项目文件、备份或原始日志。

## 版本与处理

- 请注明实际使用的版本。报告优先比对当前开发分支与最新发布版；升级或回退参见[部署手册](docs/deploy.md)。
- 使用虚构数据核实影响后，由维护者说明受影响的版本及升级路径。公开说明不包含个人信息或非公开环境配置。
- 维护者公开源码前应安排可用的私密联系渠道并明确接收人。使用 GitHub 私密报告时，仓库公开后按[官方说明](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository)启用，核对入口和通知后再发布版本公告。

## 使用边界

本机试用只供本机操作。请勿对外转发端口、公开测试收件箱或直接托管构建目录。独立站有单独的[上线检查](docs/release-gates.md)。项目文件可能含未遮挡的原图；分享前请检查导出的成片，不要分享工程。

## English

Please **do not post sensitive details in a public issue, pull request or discussion**. Use GitHub’s **Report a vulnerability** button if the repository has enabled it. If unavailable, ask only for a private contact channel, without disclosing details. Include the version, platform, mode and observed impact privately. Use fictional examples only. Never attach real conversations, credentials, cookies, verification codes, account databases, projects, backups or raw logs. For personal data held by a hosted instance, contact that operator directly.
