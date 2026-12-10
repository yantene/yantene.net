# CI/CD 構成

## ワークフロー一覧

| ワークフロー            | トリガー                     | 内容                                                          |
| ----------------------- | ---------------------------- | ------------------------------------------------------------- |
| `pull-request.yml`      | PR open/edit/sync            | ブランチ名・PR タイトルのフォーマット検証                     |
| `lint.yml`              | PR to main / `workflow_call` | Oxfmt・Oxlint・TypeScript・cloudflare.config.ts 検証          |
| `test.yml`              | PR to main                   | Vitest 実行                                                   |
| `deploy-preview.yml`    | PR to main                   | staging の D1 に migration を適用 + Worker Preview + スモーク |
| `cleanup-preview.yml`   | PR closed                    | その PR の Worker Preview を消す                              |
| `preview.yml`           | push to `preview/**` / 手動  | ブランチから Worker Preview を立てる (勝手には消えない)       |
| `deploy-staging.yml`    | push to main                 | staging 自動デプロイ                                          |
| `deploy-production.yml` | GitHub Release published     | production の D1 に migration を適用 + production デプロイ    |

## PR で走るチェック

PR を main にマージする前に、以下のチェックがすべて pass していることを確認する。

| チェック名          | ワークフロー         | 内容                                           |
| ------------------- | -------------------- | ---------------------------------------------- |
| `format`            | `lint.yml`           | Oxfmt フォーマットチェック                     |
| `oxlint`            | `lint.yml`           | Oxlint 静的解析                                |
| `typecheck`         | `lint.yml`           | TypeScript 型チェック                          |
| `cloudflare-config` | `lint.yml`           | 全環境の `cf deploy --prebuilt --dry-run` 検証 |
| `migration-check`   | `lint.yml`           | マイグレーションとスキーマの整合性チェック     |
| `storybook`         | `lint.yml`           | Storybook ビルド                               |
| `check-title`       | `pull-request.yml`   | PR タイトルの Conventional Commits 準拠        |
| `check-branch`      | `pull-request.yml`   | ブランチ名の命名規則準拠                       |
| `test`              | `test.yml`           | Vitest テストスイート                          |
| `deploy`            | `deploy-preview.yml` | Worker Preview を立ててスモークを流す          |

> ⚠️ `deploy` が答えるのは「プレビューを立てられて、スモークが通ったか」だけ。PR へのコメント投稿は
> 失敗しても警告に落ちてジョブは緑のままになる (GitHub の一時的な不調でデプロイの判定が
> 汚れないようにするため)。投稿できていないときは、ジョブのログに warning が出る。

**マージ判断基準: 上記が全て pass であること。** 一部ジョブが失敗した状態でのマージは禁止。

> ⚠️ staging と production のデプロイは共有の `deploy.yml` を呼び、PR のプレビュー
> (`deploy-preview.yml`) は自前の手順で同じ順を踏む。どれも**その環境の D1 に
> migration を当ててからデプロイする**。staging も production も同じで、非対称は無い。
> 後方互換でない変更をリリースするときの注意は environments.md を参照。

> ⚠️ 現状 GitHub 側のブランチ保護ルール・Ruleset は未設定のため、上記は CI 上で走るだけで
> マージが機械的にブロックされるわけではない。当面は手動で全チェック pass を確認してから
> マージすること。恒久的な担保として、将来的に `main` へブランチ保護 / Ruleset
> (必須ステータスチェック・squash merge・レビュースレッド resolve 必須) を設定するのが望ましい。

## Composite Action

`actions/setup` は pnpm + Node.js + 依存関係インストールを行う。
型定義生成 (`cf workers types`) は `package.json` の `postinstall` フックで
`pnpm install` 時に走るため、各ジョブで明示的に呼ぶ必要はない。

## Secrets

- GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `STAGING_BASIC_AUTH_USER`, `STAGING_BASIC_AUTH_PASS` (プレビューに渡す分と、スモークが使う分)
- Cloudflare Workers (staging): `BASIC_AUTH_USER`, `BASIC_AUTH_PASS` (削除禁止)
