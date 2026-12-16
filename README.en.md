<h1 align="center">
  <img width="100%" src="docs/cover.svg" alt="Scrollink · 叠影 · Stitch screenshots, mask identities and share selected excerpts.">
</h1>

<p align="center"><strong>Turn long chats into Q&A cards.</strong></p>
<p align="center">
  <a href="README.md">简体中文</a> ·
  <a href="docs/portfolio.md">Demo (ZH)</a> ·
  <a href="docs/README.md">Docs (ZH)</a>
</p>

## One conversation, three answers

A photography club is planning a walk. “Light rain is fine” is only half an answer: the group will reschedule in heavy rain. Keep the details that matter without forwarding the group members’ names, meeting point or sign-up code.

Scrollink joins overlapping screenshots in your browser. Replace matching avatars with consistent labels, select the questions and answers, review each redaction, then export. The interface is in Simplified Chinese.

<p align="center">
  <a href="product/web/case-1.png"><img width="32%" src="product/web/case-1.png" alt="Equipment: can I bring a phone?"></a>
  <a href="product/web/case-2.png"><img width="32%" src="product/web/case-2.png" alt="Weather: what happens if it rains?"></a>
  <a href="product/web/case-3.png"><img width="32%" src="product/web/case-3.png" alt="Consent: can I post the group photo?"></a>
</p>

<p align="center">Real exports from a fictional chat. Open any image to view it at full size.<br>
<a href="product/web/show-before.webp">Original</a> → <a href="product/web/show-after.png">Masked</a> → <a href="docs/portfolio.md">Excerpts</a></p>

## Try the example

Open **Scrollink-1.7.0-Preview.html** in a desktop browser. If you only have the source, generate that file under `preview/` using Node.js 24.x (24.15 or later). This step does not need dependencies.

```sh
npm run preview
```

Select **试用一段聊天** (try a chat). In **选段** (excerpts), remove **器材** (equipment) and keep **天气** (weather) and **合照** (group photos). Select **导出** (export) and **分张** (separate pages). Choose **下载 ZIP** (download ZIP) and confirm **保存 ZIP** (save ZIP). The ZIP should contain only the last two answers, in that order. The standalone demo has preset sample masks, no account service and no personal file import.

## Edit your own screenshots locally

From the source directory, using the same Node version and bundled npm:

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run trial
```

1. Keep the terminal open. Visit [the local trial](http://127.0.0.1:4391/) and select **登录 → 注册测试账户**. Use `demo@example.invalid` and a unique test password of 15–128 characters.
2. Request a verification code. Type **M** and press Enter in the terminal to see the local inbox. Enter the latest six digits in the original browser window. No real email is sent.
3. Choose **新建项目** (new project) and import static PNG, JPEG or WebP screenshots in reading order. Check seams and redactions before exporting to PNG or an image-only A4 PDF. A single page downloads as PNG; multiple pages download together as a ZIP.
4. To come back later, choose **保存项目** (save project) and set a separate passphrase of at least eight characters. Save updates explicitly. Type **Q** and press Enter to stop the trial.

Local projects are partitioned by browser, site and account. Back up projects as encrypted `.scrollink` files before changing machines, clearing site storage or switching between hosts. Projects include the unmasked originals. File names are visible; passwords cannot be recovered by resetting the account login. Only share reviewed exports.

## Develop and verify

- If using the provided source ZIP, run `npm run check:source` before editing. It compares the listed source bytes with the inner checksum file; this is not an authenticity check. Git clones omit that generated file.
- After installing dependencies, `npm run verify` builds the site, runs tests and local HTTP checks, generates the demo and validates the source inventory. `npm run release` also packages local copies. Neither command uploads a release.
- [Contribute](CONTRIBUTING.md) · [Report sensitive issues privately](SECURITY.md) · [Verification](docs/verification.md) · [Release process](docs/releasing.md)
- A self-hosted instance needs HTTPS, persistent storage and a mail service. It uses its own email accounts and one SQLite instance with an invitation list of up to 50 addresses. It does not sync projects to a server. Do not expose the trial inbox or serve the build directory as a production site. See [deployment](docs/deploy.md).

## Author and license

[翁成航 (Chenghang Weng)](https://github.com/W-SING-HUNG) · [Attribution](NOTICE) · [Credits](docs/credits.md) · [Third-party notices](docs/third-party.md)

The project’s own code, documentation, fictional samples and original artwork, including its icon, cover and display lettering, are provided under the [MIT License](LICENSE) to the extent the rights holder may license them. Third-party components retain their own licenses. User inputs are excluded. No trademark rights or endorsement are granted.
