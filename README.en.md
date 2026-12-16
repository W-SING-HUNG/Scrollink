<h1 align="center">Scrollink · 叠影</h1>

<p align="center"><strong>Stitch screenshots. Share what matters.</strong></p>
<p align="center">Line up screenshots in your browser, mask private details, and export the full conversation or selected answers as images and PDF.</p>
<p align="center">
  <a href="https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-1.7.0-Preview.html"><strong>Offline demo</strong></a>&nbsp;·&nbsp;
  <a href="https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-Accounts-1.7.0.zip"><strong>Source ZIP</strong></a><br>
  <a href="docs/getting-started.md">Quick start (Chinese)</a>&nbsp;·&nbsp;
  <a href="README.md">简体中文</a>
</p>

<p align="center">
  <a href="docs/stitch-full.png"><img width="100%" src="docs/stitching-overview.png" alt="Three fictional chat screenshots, each 780 × 1,688 pixels, overlap at two seams and form a single 780 × 3,564 image."></a>
</p>
<p align="center">
  Photo club chat: three screenshots → two seams → one continuous image<br>
  A and B mark the seams outside the image. The full-size fictional example is unmasked.<br>
  <a href="product/client/assets/club-1.webp">Screenshot 1</a> ·
  <a href="product/client/assets/club-2.webp">Screenshot 2</a> ·
  <a href="product/client/assets/club-3.webp">Screenshot 3</a> ·
  <a href="docs/stitch-full.png"><strong>View the full 780 × 3,564 image</strong></a>
</p>

## From aligned screenshots to shareable answers

“Light rain is fine” is only half an answer. Check each join for repeated or missing lines, give repeated avatars consistent labels, and keep the plan for heavy rain and when the group will send an update. Both screenshots below use the same fictional chat.

<p align="center">
  <a href="docs/ui-seam-editor.png"><img width="100%" src="docs/ui-seam-editor.png" alt="Seam editor showing two adjacent screenshots with orange crop lines and a close-up of the stitched result."></a>
</p>
<p align="center"><strong>1. Adjust a seam.</strong> Check the originals next to the result and move the orange crop lines if needed.</p>

<p align="center">
  <a href="docs/ui-example-export.png"><img width="100%" src="docs/ui-example-export.png" alt="The guest demo’s export screen shows the masked weather and group photo answers, ready to download as a ZIP with two images."></a>
</p>
<p align="center"><strong>2. Preview and export.</strong> In the guest demo, the weather and group photo answers are masked and ready to download as two separate images.</p>

<p align="center">
  <a href="product/web/show-before.webp">Before masking</a> → <a href="product/web/show-after.png"><strong>After masking</strong></a> ·
  <a href="docs/portfolio.md">How the example was made (Chinese)</a>
</p>

<details>
<summary>See three example exports</summary>

<p align="center">
  <a href="product/web/case-1.png"><img width="32%" src="product/web/case-1.png" alt="Equipment: can I bring only a phone?"></a>
  <a href="product/web/case-2.png"><img width="32%" src="product/web/case-2.png" alt="Weather: the walk goes ahead in light rain, but moves to another day in heavy rain."></a>
  <a href="product/web/case-3.png"><img width="32%" src="product/web/case-3.png" alt="Group photos: ask before sharing images of others."></a>
</p>

</details>

## Try stitching and exporting

The interface is in Simplified Chinese.

1. Open the downloaded `Scrollink-1.7.0-Preview.html` in a desktop browser and select **试用一段聊天** (try a chat).
2. In **拼接** (stitch), switch between **三张原图** (three screenshots) and **拼接结果** (stitched image). Select each seam to check the overlap. In **匿名** (redact), see the masks on the same example.
3. In **选段** (excerpts), remove **器材** (equipment) and keep **天气** (weather) and **合照** (group photos). Select **导出 → 分张 → 下载 ZIP**, then confirm **保存 ZIP**. The ZIP contains the last two answers, in that order.

The standalone demo uses preset masks on fictional screenshots. It needs no installation or account and does not accept personal files. For a sample of each output type, download the [example exports](https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-1.7.0-Examples.zip).

## Edit your own screenshots

Download and extract [`Scrollink-Accounts-1.7.0.zip`](https://github.com/W-SING-HUNG/Scrollink/releases/download/v1.7.0/Scrollink-Accounts-1.7.0.zip). Install [Node.js](https://nodejs.org/) 24.x (24.15 or later, with npm). On Windows, double-click `Start-Trial.cmd`. On Windows, macOS, or Linux, you can also run these commands from the folder containing `package.json`:

```sh
npm ci --include=optional --ignore-scripts --no-fund --no-audit
npm run trial
```

Visit the [local trial](http://127.0.0.1:4391/) and choose **登录 → 注册测试账户** (log in → register a test account). Register with `demo@example.invalid` and a separate test password of 15–128 characters. In the launch terminal, type **M** and press Enter. Enter the latest registration code in the original browser window. Start a project with your own screenshots or open a sample in the workbench. The first install needs internet access; test messages stay in the local terminal inbox. See the [setup and troubleshooting guide (Chinese)](docs/getting-started.md).

| Goal | What to use |
| --- | --- |
| Share a result | Export a long PNG, separate PNG files or a ZIP, or an image-only A4 PDF. Check seams, masks, quoted names, and codes before sharing. |
| Continue later | Save an encrypted project in the same browser, site, and account. Project names, dates, and sizes remain visible. |
| Move to another device | Download an encrypted `.scrollink` project and keep its passphrase. The file includes the original screenshots and its name remains visible. Share the reviewed export instead. |

Import static PNG, JPEG, or WebP files. Each group can contain up to 24 images; each image can be up to 24 MiB, 16 megapixels, and 4,096 × 16,384 pixels. Narrow or low-memory devices have a lower group limit. Similar avatars do not necessarily belong to the same person. Review the labels and masks before sharing. Your login password cannot recover a lost project passphrase.

## Verify, contribute, or self-host

- **Verify the download**: only `Scrollink-Accounts-1.7.0.zip` includes an inner file manifest. Run `npm run check:source` after extracting it and before editing. GitHub’s automatically generated **Source code (zip/tar.gz)** and Git checkouts have no inner manifest. For those, install dependencies and run `npm run verify`. To make the demo from either source, run `npm run preview` without installing dependencies.
- **Contribute**: [Changelog](CHANGELOG.md) · [Developer docs](docs/README.md) · [Contribution guide](CONTRIBUTING.md) · [Verification](docs/verification.md) · [Report a sensitive issue](SECURITY.md)
- **Self-host**: the independent email account service supports registration, verification, sign-in, recovery, and password changes. One SQLite instance supports a list of up to 50 invited email addresses. Projects remain in the browser and do not sync across devices. Configure HTTPS, a private persistent volume, and mail delivery. See [deployment and recovery](docs/deploy.md), the [API](docs/api.md), and [deployment checks](docs/release-gates.md).

## Author and license

[翁成航 (Chenghang Weng)](https://github.com/W-SING-HUNG) · [NOTICE](NOTICE) · [Credits](docs/credits.md)

The project’s own code, documentation, fictional examples, and original artwork, including the icon, cover, and title lettering, use the [MIT License](LICENSE) where the project can grant those rights. [Third-party components](docs/third-party.md) retain their licenses. The license does not cover user inputs, grant trademark rights, or imply endorsement.
