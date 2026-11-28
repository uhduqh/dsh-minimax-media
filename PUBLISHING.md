# Publishing checklist

The plugin is ready to publish. Two things need your account: a GitHub repository (required for the community market) and, optionally, an npm package.

## 1. GitHub repository

The market catalog (`awesome-dsh-plugin`) requires:

- a public repository with this package at its root,
- `dsh.bundle` in `package.json` (already declared),
- the repository to be at least 1 day old when the listing PR is reviewed,
- the `dsh-plugin` topic on the repository,
- a `data/plugins/<owner>__dsh-minimax-media.yml` entry in a PR to `awesome-dsh-plugin/awesome-dsh-plugin`.

Create an empty public repository named `dsh-minimax-media` under your account (no README, no license), then:

```sh
cd dsh-minimax-media
git config user.name "<your name>"
git config user.email "<your email>"
git add .
git commit -m "Initial release 1.0.0"
git remote add origin https://github.com/<owner>/dsh-minimax-media.git
git push -u origin main
```

Add the `dsh-plugin` topic in the repository settings (or with `gh repo edit --add-topic dsh-plugin`).

## 2. npm package (optional, recommended)

The npm name `dsh-minimax-media` was unclaimed at the time of writing. Build scripts are not needed, so publishing is only metadata and a tarball.

```sh
npm login --registry https://registry.npmjs.org
npm publish --registry https://registry.npmjs.org
npm view dsh-minimax-media version --registry https://registry.npmjs.org
npm view dsh-minimax-media dist.tarball --registry https://registry.npmjs.org
```

The last two commands must show `1.0.0` and a downloadable tarball before reviewers check the entry. A brand-new npm name can briefly serve a `0.0.0-stage` placeholder as `latest`; wait until `latest` is `1.0.0`.

The package `repository` field must point at the GitHub repository for the market to link the two. Add it before publishing:

```json
"repository": { "type": "git", "url": "git+https://github.com/<owner>/dsh-minimax-media.git" },
"homepage": "https://github.com/<owner>/dsh-minimax-media#readme",
"bugs": { "url": "https://github.com/<owner>/dsh-minimax-media/issues" }
```

## 3. Market listing PR

Fork `awesome-dsh-plugin/awesome-dsh-plugin`, add one file `data/plugins/<owner>__dsh-minimax-media.yml`:

```yaml
url: https://github.com/<owner>/dsh-minimax-media
name: <owner>/dsh-minimax-media
category: vision
description:
  en: Generates images and videos with MiniMax models in chat, saving results to the workspace.
  zh: 在对话里用 MiniMax 模型生成图片和视频，并把结果保存到工作区。
icon: https://raw.githubusercontent.com/<owner>/dsh-minimax-media/main/assets/icon-180.png
```

Then open the PR. CI checks the manifest, the repository age, formatting, and the generated READMEs; a maintainer reads the code and the description. If the repository is younger than 1 day, the gate reports that and re-checks later on its own.

## 4. Preview before submitting

```sh
npm pack --dry-run
```

The tarball should contain `index.js`, `client.js`, `cordis.patch.yml`, `locale/`, `icon.svg`, `assets/icon-180.png`, `docs/`, `README.md`, `LICENSE`, and `package.json`. It must not contain `test/` or `.git`.
