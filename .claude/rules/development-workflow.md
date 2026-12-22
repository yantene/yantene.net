# 開発フロー

```
Issue 作成 → ブランチ作成 → 実装・コミット → PR 作成 → レビュー → main マージ → staging 自動デプロイ → pnpm run release → production デプロイ
```

## マージ方式

Pull Request は squash merge で main にマージする。個々のコミットメッセージは
Conventional Commits 形式でなくてよいが、PR タイトルは必ず Conventional Commits に準拠させる
(squash 後のコミットメッセージになるため)。

squash の題に PR タイトルを使うのは、リポジトリの設定 (`squash_merge_commit_title: PR_TITLE`)
が決めている。既定の `COMMIT_OR_PR_TITLE` に戻すと、コミットが 1 本だけの PR では
**コミットの題がそのまま main に入る**。CI が見ているのは PR タイトルだけなので、規約から
外れた題が素通りする (#609 で起きた)。

## コミット・PR タイトル規則

[Conventional Commits](https://www.conventionalcommits.org/) に準拠。

```
<type>(<scope>): <subject>
```

使用できる type: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`

使用できる scope は次の 8 つだけ。**当てはまるものが無ければ scope を省く** (`fix: ...`)。
作品の名前やページの名前 (`works`、`about`) を scope にしない。許す一覧は
`.github/workflows/pull-request.yml` の `PATTERN` が持っていて、ここはその写し。

| scope      | 対象                    |
| ---------- | ----------------------- |
| `frontend` | `app/frontend/`         |
| `domain`   | `app/backend/domain/`   |
| `infra`    | `app/backend/infra/`    |
| `handlers` | `app/backend/handlers/` |
| `services` | `app/backend/services/` |
| `db`       | `migrations/`           |
| `deps`     | 本番の依存の更新        |
| `deps-dev` | 開発の依存の更新        |

`app/lib/` (i18n を含む) や `.claude/rules/`、`docs/` には対応する scope が無いので、省く。

コミット前に必ず以下を実行すること。

```bash
pnpm run lint:fix && pnpm run format:fix && pnpm run typecheck
```

## ブランチ命名規則

```
issue-{number}/{description}
```

例: `issue-3/fix-custom-domains`

Claude Code on the Web の場合は `claude/issue-{number}-{description}` 形式も許可。

## 課題管理 (GitHub Issues)

課題管理は **GitHub Issues** で行う。新規タスクは Issue として起票し、ブランチ・PR と紐付けて進める。

- Issue 起票・更新は `gh` CLI または GitHub Web UI を使う。
- 複数サブタスクを束ねたい場合は、本体 Issue にチェックボックスで列挙し、各サブタスクごとに
  別 Issue / 別 PR に切り出す。
- **ブランチは Issue 作成後に切ること。** ブランチ名に Issue 番号が必要なため、番号確定前に
  ブランチを切ると命名規則 (`issue-{number}/...`) に違反する。

## PR のライフサイクル管理

**PR を作成しただけで作業完了としない。** 作成後は以下を必ず満たしてからマージする。

1. **CI 全チェック pass** — 失敗したジョブは原因を調査・修正して再 push する。詳細は
   @.claude/rules/ci-cd.md の「PR で走るチェック」を参照。
2. **レビュー指摘の解消** — レビューコメントに対応し、スレッドを resolve してからマージする。

CI チェック待ちで不要な `sleep` を挟まないこと。`gh pr checks --watch` が自動でポーリングする。
ジョブの開始が遅い場合も、PR の close/reopen や再作成で解決しようとしないこと (キューに
不要なジョブが増えるだけで逆効果になる)。`gh run watch` / `gh pr checks --watch` で待つ。

## 書式だけのコミットは blame から外す

整形器を入れ替えたときのような、**中身を変えずに大量のファイルに触るコミット**は
`.git-blame-ignore-revs` に SHA を足す。足さないと `git blame` がその行を
「書式を直した人が書いた」ことにしてしまい、なぜその行があるのかを辿れなくなる。

手元でも効かせるには一度だけ次を実行する (GitHub 側は自動で読む)。

```bash
git config blame.ignoreRevsFile .git-blame-ignore-revs
```

squash merge のあとに、**main 側の SHA** を登録すること (ブランチ上のコミットの SHA は
squash で消えるため)。足すのは中身を変えていないと言い切れるコミットだけにする。

## Push 前のローカルレビュー

CI とレビューの往復を減らすため、push 前にローカルで検証・レビューを済ませる。

```bash
pnpm run check   # lint + format + typecheck をまとめて検証
```

加えて、変更差分に対して `/code-review` を実行し、critical な指摘があれば修正してから
commit / push する。

## 全ページ共通の描画経路を触ったときのスモーク

`app/frontend/root.tsx` / `lib/page-meta.ts` / `layouts/` / `entry.server.tsx` /
`workers/app.ts` など**全ページが通る共有経路**を変更したら、その機能のページだけでなく
**各ページ種別を必ず確認する**。過去、JSON-LD の実装が jsonLd を持たないページ
(トップ/一覧/タグ) をすべて 500 にした回帰があり、記事ページだけ確認していて見逃した。

- **自動 (CI)**: `page-meta.test.ts` が jsonLd 有無の両パスを検証する。
  共有描画経路を変えたら同種のテストを足す。
- **自動 (デプロイ後)**: PR のプレビュー、staging、production のどれも、出した直後に CI が
  スモークを流す。落ちたらそのジョブが赤くなる (デプロイは既に終わっている)。
- **手動**: 手元から叩くときは次のとおり。

```bash
SMOKE_BASE=https://staging.yantene.net \
  SMOKE_USER=<basic-user> SMOKE_PASS=<basic-pass> pnpm run smoke
```
