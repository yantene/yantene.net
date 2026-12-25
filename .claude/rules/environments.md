# 環境構成

| 環境        | トリガー          | URL                         | DB                          |
| ----------- | ----------------- | --------------------------- | --------------------------- |
| development | ローカル          | localhost                   | yantene-development (local) |
| staging     | PR / push to main | https://staging.yantene.net | yantene-staging             |
| production  | GitHub Release    | https://yantene.net         | yantene-production          |

staging は workers.dev (`yantene-staging.yantene.workers.dev`) からも引ける。PR ごとの
プレビューが URL を workers.dev 上に作るため、両方を有効にしている。

production は workers.dev を開かない (`workersDev: false`)。同じ内容が 2 つの URL で引けると、検索エンジンから
見て重複コンテンツになるため。

環境は Vite の mode で選ぶ。**mode の名前がそのまま環境の名前になる** (cf の流儀)。

```bash
pnpm exec vp build --mode staging
pnpm exec vp build --mode production
```

| コマンド                    | mode          |
| --------------------------- | ------------- |
| `pnpm dev`                  | `development` |
| `--mode` を付けないビルド   | `production`  |
| `cf d1 ...` などの API 操作 | 無し          |

⚠️ **mode を付けないビルドは production の設定を掴む。** `pnpm run build` も、ビルド無しの
`cf deploy` もそうなる。手元で development の設定をビルドしたいときは `--mode development`
を付ける (`pnpm run preview` がそうしている)。知らない mode (`prod` など) は
`cloudflare.config.ts` が落とす。

⚠️ **`cf` は `--local` を付けない限りリモートに当たる。** wrangler とは既定が逆で、
`cf d1 raw` も `cf d1 migrations apply` も、付け忘れると本物の DB を触る。手元に当てる
ものは `package.json` の `db:dev:*` を通すこと。

**手元では Workers AI を既定で外してある。** 手元で動く版が無く、置くと `pnpm dev` が起動のたびに
リモートへ繋ぎに行き、ログインを求めるため。外れている間、同期は通るが記事のベクトルだけは
作られず、結果の `embeddings.failed` に載る (関連記事は前の並びのまま)。関連記事を触るときだけ繋ぐ。

```bash
pnpm exec cf auth login   # 済んでいなければ
REMOTE_AI=1 pnpm dev
```

## ステージング環境の BASIC 認証

ステージング環境には必ず BASIC 認証をかけること。これは絶対的なルールである。

- ミドルウェア: `middleware/basic-auth.ts` (conditionalBasicAuth)。`app/backend/index.ts` で
  全ルートに適用
- **かける環境は `cloudflare.config.ts` が決める** (`RESOURCES` の `basicAuth`)。Worker には
  変数 `BASIC_AUTH` (`required` / `off`) として渡る。**PR のプレビューは、この表に関係なく
  常にかける** (プレビューの URL は既定で公開されるため)
- **secret の有無では決めない。** かけると決めた環境に `BASIC_AUTH_USER` / `BASIC_AUTH_PASS` が
  無ければ、素通しにせず全リクエストを 500 にする。`BASIC_AUTH` が読めないときも同じ。
  「あれば有効、無ければ素通し」だと、secret を入れ忘れた環境が黙って公開される
- 資格情報は Cloudflare の Secrets として設定する (`cf workers secrets update` または
  Cloudflare ダッシュボード)
- staging の設定から外すと `app/cloudflare-config.test.ts` が落ちる
- 認証方式を変更・追加する際にも、この BASIC 認証ミドルウェアを削除してはならない

⚠️ **手元の `pnpm run preview:staging` も staging の設定なので、資格情報が要る。**
`.dev.vars` に `BASIC_AUTH_USER` / `BASIC_AUTH_PASS` を置く (値は何でもよい)。無いと
全リクエストが 500 になる。

## PR のプレビュー (Worker Previews)

PR ごとに、staging の Worker の下へ **Worker Preview** を 1 つ立てる (`pr-<番号>`)。
URL は `https://pr-<番号>-yantene-staging.yantene.workers.dev` で、push し直しても変わらない。
**PR を閉じると消える** (`cleanup-preview.yml`)。設計判断は
[ADR 0054](../../docs/adr/0054-preview-pull-requests-with-worker-previews.md) を参照。

| もの                   | プレビューでは                                                  |
| ---------------------- | --------------------------------------------------------------- |
| D1 / R2 / KV           | **staging のものを共有する** (同じ id・名前に繋ぐため)          |
| secret                 | **引き継がない。** 渡すのは BASIC 認証の 2 つだけ               |
| ドメイン               | 持たない。`staging.yantene.net` が出すものは動かない            |
| push での同期 (queue)  | 走らない (プレビューは queue の consumer になれない)            |
| `POST /api/v1/refresh` | 500 (`REFRESH_SECRET` を渡していない)                           |
| migration              | **staging の D1 に当たる** (プレビューを立てる前に CI が当てる) |

- **プレビューからの書き込みは staging に載る。** リアクション、閲覧数、ログインのトークン。
  migration を含む PR は、マージする前に staging のスキーマを動かす
- BASIC 認証の値は GitHub の Secrets (`STAGING_BASIC_AUTH_USER` / `STAGING_BASIC_AUTH_PASS`) に
  置いてあり、CI がプレビューを立てるたびにファイルで渡す。**staging の Worker の secret を
  替えたら、こちらも合わせること** (合わせなくてもプレビューは動くが、staging とプレビューで
  合言葉が食い違う)
- 立てた直後に CI がスモークを流す。落ちたら `deploy` が赤くなる
- **mode は staging だけ。** ほかの mode でプレビュー用にビルドすると設定が throw する
  (production の D1 に繋がったプレビューを作らせないため)

手元から立てる・消す。

```bash
pnpm run build:preview
pnpm exec cf previews deploy --prebuilt --mode staging --preview-name <名前> --secrets-file <JSON>
pnpm exec cf previews delete <名前> --worker yantene-staging
```

`--secrets-file` は `{"BASIC_AUTH_USER":"…","BASIC_AUTH_PASS":"…"}` の形。**渡し忘れると
全リクエストが 500 になる** (公開はされない)。

⚠️ **`preview/<名前>` のブランチや画面から立てたプレビュー (`preview.yml`) は勝手に消えない。**
用が済んだら上の `delete` で消す。

⚠️ **`pnpm run build:preview` は `CLOUDFLARE_PREVIEW_BUILD` という変数に頼っている。**
`@cloudflare/vite-plugin` が読む変数で、公式の手順には出てこない。`cf previews deploy` に
ビルドを任せるのが表の手段だが、React Router では `--mode` を渡せない (下の
「cloudflare.config.ts の注意点」と同じ理由)。効かなくなれば `scripts/build-preview.sh` の
検査と CI の `cloudflare-config` が落ちる。

## 環境を新しく作るときの手作業

**デプロイだけでは動かない。** バインディング (D1 / R2 / KV) は `cloudflare.config.ts` が持つが、
実体・secret・R2 の中身はリポジトリの外にあるため、環境ごとに人が用意する必要がある。
以下は production を例にした手順で、作り直すときも同じことが要る。

### 1. secret を設定する

```bash
read -rs VALUE   # update は値を引数で受ける。履歴に残さないよう変数に読む
pnpm exec cf workers secrets update REFRESH_SECRET --worker yantene-production \
  --type secret_text --text "$VALUE"   # 同期エンドポイントの保護
```

対象は `--worker` に Worker の名前で渡す (`yantene-staging` / `yantene-production`)。いま
入っている名前は `cf workers secrets list --worker <名前>` で引ける。

まとめて入れるなら `cf workers secrets bulk-edit --worker <名前> --file <JSON>` がある
(`{"secrets": {"<名前>": {"type": "secret_text", "text": "<値>"}}}`)。値をファイルに置くことに
なるので、入れたら消すこと。

⚠️ **secret を書き込む 2 つのコマンドは `--dry-run` でしか確かめていない** (cf 1.0.0)。
読むほう (`list`) と、デプロイで値が残ることは実物で確かめてある。

⚠️ **使う secret は `cloudflare.config.ts` に `bindings.secret()` で宣言する。** 宣言の無い
名前は、手元の `.dev.vars` に書いてあっても Worker に渡らない。デプロイ済みの値は、
デプロイし直しても残る (staging で確かめた)。

`REFRESH_SECRET` が無いと `POST /api/v1/refresh` を叩けず、**記事が 1 件も入らないまま
公開される**。

コンテンツリポジトリ (Cloudflare Artifacts) の読み取りに要る secret
([ADR 0034](../../docs/adr/0034-artifacts-as-content-source-of-truth.md))。

```bash
read -rs VALUE
pnpm exec cf workers secrets update ARTIFACTS_ACCOUNT_ID --worker yantene-production \
  --type secret_text --text "$VALUE"
read -rs VALUE   # 値ごとに読み直す
pnpm exec cf workers secrets update ARTIFACTS_API_TOKEN --worker yantene-production \
  --type secret_text --text "$VALUE"
```

`ARTIFACTS_API_TOKEN` は**ダッシュボードの API Tokens で作る**。権限は
**Account / Artifacts / Read** の 1 つだけにすること。書き込みの権限は要らないし、
持たせると Worker が漏れたときにコンテンツリポジトリを消せる。cf の OAuth トークンを流用しないこと
(スコープが広すぎる)。

権限はアカウント単位なので、**1 本を全環境で使い回してよい**。読み取り専用で、読める中身は
公開されているサイトそのものなので、環境ごとに分ける実益が無い。

⚠️ **最新バージョンが配信中でないと secret を編集できない** (`code: 10215`)。配信して
いないバージョンを staging の Worker に上げたあと (`cf workers versions create`) は、
secret の追加・削除がこれで弾かれる。main のデプロイが走った直後の窓で叩くか、
ダッシュボードから触ること。PR のプレビューは Worker Preview で、staging の Worker に
バージョンを足さない作りだが、**それでこの制約に掛からなくなるかは確かめていない**。

手元 (development) には要らない。手元は作業ツリーを読む
([ADR 0047](../../docs/adr/0047-read-the-working-tree-in-development.md))。手元から Artifacts を
読みたいときだけ、`cloudflare.config.ts` の `CONTENT_SOURCE` を `artifacts` に替え、secret 2 つの
宣言に付いている「development 以外」の条件を外して、`.dev.vars` に値を置く。

### 1'. Artifacts のリポジトリを用意する

`CONTENT_SOURCE` が `artifacts` を指す環境で要る。namespace と repo の名前は
`cloudflare.config.ts` の変数 (`ARTIFACTS_NAMESPACE` / `ARTIFACTS_REPO`) が指している。

namespace は 1 度だけ作る。

```bash
pnpm exec cf artifacts namespaces create --namespace yantene   # --dry-run でしか確かめていない
```

**リポジトリは環境ごとに 1 つ**で、名前は D1 や R2 と
同じ `yantene-<環境>` にする (push の購読が 1 リポジトリに 1 つしか張れないため。ADR 0035)。

```bash
pnpm exec cf artifacts namespaces repos create yantene --name yantene-production --default-branch main
pnpm exec cf artifacts namespaces tokens create yantene --repo yantene-production \
  --scope write --ttl 31536000   # TTL は秒。最長 1 年
```

repo の remote は `https://<account-id>.artifacts.cloudflare.net/git/yantene/yantene-production.git`。
**書き手の push はここへ。** トークンは URL に埋めず、ヘッダで渡す。

```bash
git -c http.extraHeader="Authorization: Bearer <token>" push <remote> main
```

毎回 `-c` を打ちたくなければ、git 標準の credential helper に食わせる (Artifacts は
Basic 認証も受けるので、`?expires=` を落とした値をパスワード欄に入れる)。

⚠️ **先に `credential.useHttpPath` を立てること。** トークンは**リポジトリ単位**の
スコープで、staging のトークンで production には push できない。既定では credential は
ホスト単位で引かれるので、2 本を続けて入れると**後から入れたほうが前のを上書きし、
片方の push が 403 で落ちる**。

```bash
git config credential.helper libsecret   # 平文で置きたくないので keyring に入れる
git config credential.useHttpPath true   # リポジトリごとに別のトークンを持たせる

printf 'protocol=https\nhost=%s.artifacts.cloudflare.net\npath=git/yantene/%s.git\nusername=x\npassword=%s\n\n' \
  "<account-id>" "<repo>" "${TOKEN%%\?expires=*}" | git credential approve
```

入れたら `git ls-remote <remote>` が `-c http.extraHeader` 無しで通ることを、
**環境ごとに**確かめる。片方だけ通るなら上書きしている。

⚠️ **トークンは必ず期限が切れる (最長 1 年)。** 切れたら `tokens create` で取り直す。

### 1''. push で同期が走るようにする

push を Queue に流し、Worker の `queue()` が受けて同期する (ADR 0035)。Queue は環境ごとに
2 つ。名前は `cloudflare.config.ts` の `triggers.queue` が指している。

```bash
pnpm exec cf queues create --queue-name yantene-production-content-events
pnpm exec cf queues create --queue-name yantene-production-content-events-dlq
```

`-dlq` のほうは、再試行を 3 回使い切ったメッセージの行き先。ここが無いと落ちた push が
黙って消え、**push しても同期されていないことに誰も気づけない**。同じ Worker が受けて
`error` で記録に残すだけで、同期はやり直さない (次の push が最新の姿に揃えるため)。
気づく手立てはこの記録なので、見るのは Workers Logs か
`cf observability tail --worker <名前>`。

⚠️ **Queue は deploy より先に作ること。** 無いと `cf deploy` が consumer を
解決できずに失敗する。

購読は `cf queues subscriptions create` で張る。**リポジトリを指すフラグは無い** (`--source-type`
の選択肢に `artifacts.repo` が無い) ので、`--body` に JSON をまるごと渡す。`queue_id` は
`cf queues list` で引く。

```bash
pnpm exec cf queues subscriptions create --body '{
  "name": "yantene-production-content-pushes",
  "source": { "type": "artifacts.repo", "namespace": "yantene", "repo_name": "yantene-production" },
  "events": ["pushed"],
  "destination": { "type": "queues.queue", "queue_id": "<queue-id>" }
}'
```

いま張ってある購読は `cf queues subscriptions list` で見られる。作るほうは `--dry-run` でしか
確かめていない (送る中身が、以前 REST で通したものと同じになることまで)。

**イベント名は `pushed`。** メッセージ本体の `type` は `cf.artifacts.repo.pushed` だが、
購読を作るときに渡すのは接頭辞の無いほう。

### 1'''. メールの送信元ドメインを有効にする

マジックリンクの配信 ([ADR 0039](../../docs/adr/0039-sign-in-with-a-magic-link.md)) に要る。
**`send_email` バインディングを置いただけでは送れない。** 送信元のドメインを先に
Email Sending へ載せること。

**デプロイ自体は有効にする前でも通る** (PR #483 の `deploy` で確認)。落ちるのは送る
瞬間だけで、`error` として記録に残る。つまり**順序は問わない**が、有効にするまで
リンクは届かない。

```bash
pnpm exec cf email-sending subdomains list --zone yantene.net   # いま有効なドメイン
pnpm exec cf email-sending subdomains create --zone yantene.net --name mail.yantene.net
```

`list` と `dns get` は実物で確かめた。`create` と `delete` は `--dry-run` まで。

**`mail.yantene.net` と apex (`yantene.net`) はどちらも有効にしてある。** 前者が
マジックリンクの差出人、後者は Gmail から `contact@yantene.net` として出すため。
3 環境とも同じ差出人を共有するので、**環境を作り直してもこれをやり直す必要は無い**。

⚠️ **DNS を書き換える。** 入るのは 4 種類で、置き場は**有効にした名前の下**。

| レコード    | 名前                                    | 中身                             |
| ----------- | --------------------------------------- | -------------------------------- |
| MX × 3      | `cf-bounce.<有効にした名前>`            | `route<N>.mx.cloudflare.net`     |
| TXT (SPF)   | `cf-bounce.<有効にした名前>`            | `include:_spf.mx.cloudflare.net` |
| TXT (DKIM)  | `cf-bounce._domainkey.<有効にした名前>` | 公開鍵                           |
| TXT (DMARC) | `_dmarc.<有効にした名前>`               | `v=DMARC1; p=reject;`            |

**そのドメイン自身の SPF は触らない** (SPF は戻り先の `cf-bounce.` の下に入る)。

**`_dmarc` が既にあるドメインでも上書きされない。** apex (`yantene.net`) を有効にした
ときに実測した。`cf email-sending subdomains dns get <id>` は `_dmarc` に `v=DMARC1; p=reject;` を
出してくるが、**あれは「Cloudflare が望む姿」であって DNS の中身ではない。** 既存の
`p=quarantine;pct=25;rua=...` はそのまま残った。それでも、既存の `_dmarc` があるゾーンを
有効にするときは前後で引いて確かめること。

⚠️ **反映には一呼吸ある。** MX と SPF は即入るが、DKIM (`cf-bounce._domainkey.<名前>`) は
1 〜 2 分遅れる。入る前に送ると署名が検証できない。

`cf email-sending subdomains delete <id>` は入れた 4 種類をすべて畳む。**ただし消えるのも遅れる**ので、直後に引いて
残っているように見えても数分待つこと。

**既に別の送信基盤が使っている名前でも構わない。** `mail.yantene.net` には Amazon SES の
MAIL FROM ドメインとしての SPF (`include:amazonses.com`) が残っているが、**Cloudflare は
その名前自身の TXT を読みも書きもしない**ので共存する。受け手が SPF を引くのは
envelope-from の `cf-bounce.mail.yantene.net` のほうで、そこには Cloudflare の SPF が
入っている。

⚠️ ただし SPF の**置き場所を勘違いすると逆の結論になる。** 「その名前の SPF が
上書きされる」と思い込むと、空いている別のサブドメインを無駄に作ることになる。
迷ったら引いて確かめること。

```bash
dig +short TXT <候補のサブドメイン>              # その名前自身 (触られない)
dig +short TXT cf-bounce.<候補のサブドメイン>    # Cloudflare が置く先
```

なお `mail.yantene.net` の SES の SPF は**どちらからも使われていない**。SES 側は MX
(`feedback-smtp.<region>.amazonses.com`) が無いために既定の `amazonses.com` へ落ちており、
届いたメールの envelope-from は `...@ap-northeast-1.amazonses.com` になっていた。
**SES を畳むときに一緒に消せばよい。**

差出人のアドレスは `cloudflare.config.ts` の変数 (`MAIL_FROM`) が持つ。有効にしたドメインの
**どのローカル部でも使える**が、**3 環境とも `no-reply@mail.yantene.net` で揃えてある**。
環境ごとに分けても、どこから来たかは本文のリンクの host で分かる。分けると、読み手が
一度でも見る字が環境の都合で変わることになる。

**そのサブドメインの DMARC は、Cloudflare が置いた `p=reject` のほうが効く**
(受け手は `_dmarc.<From のドメイン>` を先に見て、見つかればそこで止まる)。apex の
`p=quarantine` は関係しない。DKIM も送信元のサブドメインに揃うので、整合は取れる。

### 2. KV namespace を作る

読み手のセッション (ADR 0011) を置く先。作って、返ってきた id を `cloudflare.config.ts` の
`RESOURCES` の該当環境 (`sessionsId`) に書く。

```bash
pnpm exec cf kv namespaces create --title yantene-production-sessions
```

無いとデプロイが `SESSIONS` を解決できずに失敗する。

### 3. R2 に OG 画像用のフォントを置く

OG カードの描画は R2 上のフォント (`og/fonts/*.ttf`) を読む。refresh が同期するのは
記事の本文とアセットだけなので、フォントは手で置く。

```bash
pnpm exec cf r2 objects get og/fonts/noto-sans-jp-700-full.ttf \
  --bucket-name yantene-staging > font.ttf   # 中身は標準出力に出る
pnpm exec cf r2 objects put og/fonts/noto-sans-jp-700-full.ttf \
  --bucket-name yantene-production --file font.ttf --content-type font/ttf
```

無いと `/og/*` が 500 になる (`og.handler.ts` が fail-loud で throw する)。豆腐の画像を
黙って返すよりよいが、スモークまで気づかない。

### 4. コンテンツを投入する

その環境のリポジトリの `main` へ push すれば同期が走る (1'')。手で叩きたいとき
(実装を変えて既存の記事に反映させるとき) は force を付ける。

```bash
curl -X POST "https://yantene.net/api/v1/refresh?force=true" -H "X-Refresh-Token: <secret>"
```

### 5. スモークで確かめる

```bash
SMOKE_BASE=https://yantene.net pnpm run smoke
```

1 と 3 の抜けはここで 500 として出る。

## リリースフロー

`pnpm run release` で `scripts/release.sh` が以下を実行する。

1. タグ名を `v<YYYY.MM.DD>.<SEQ>` 形式で自動決定 (同日複数リリース対応)
2. git タグを作成・push
3. `gh release create` で GitHub Release を公開 (リリースノートは自動生成)

Release が公開されると `deploy-production.yml` が自動起動し production にデプロイされる。

### migration は全環境で自動適用される

staging と production のデプロイは共有の `.github/workflows/deploy.yml` を呼び、PR の
プレビュー (`deploy-preview.yml`) は自前の手順で同じ順を踏む。どれも **その環境の D1 に
migration を当ててからデプロイする**。staging と production で
非対称は無い。

| 環境       | 誰が当てるか                                           |
| ---------- | ------------------------------------------------------ |
| staging    | `deploy-preview.yml` / `deploy-staging.yml` が自動適用 |
| production | `deploy-production.yml` が Release 公開時に自動適用    |

順番も `Migrate D1` → `Deploy` で固定されているので、**列を足すだけの変更**なら
`pnpm run release` を打つだけでよい。新しいコードが列の無い DB に乗ることはない。

手で流したければ流してもよいが、要らない (冪等なので `No migrations to apply` になる)。

```bash
pnpm run db:prod:migrate   # 任意。確認のためだけなら実害は無い
pnpm run release
```

### ⚠️ 後方互換でない変更は、自動適用が先に走ることを踏まえて分ける

自動なので取り消せない。**列や表を消す migration は、それを読まなくなったコードが
production に乗る前に走る。** つまり次はリリースの瞬間に壊れる。

1. 列を消す migration と、その列を読まなくしたコードを 1 つのリリースに入れる
2. Release 公開 → **`Migrate D1` が先に走って列が消える**
3. `Deploy` はそのあと。**その数十秒、旧コードが消えた列を読み続ける**

削除・改名・NOT NULL 化のような後方互換でない変更は、リリースを 2 回に分ける。

1. 回目: コード側だけ先に出す (その列を読まなくする)。migration は入れない
2. 回目: 列を消す migration を出す

`migrations/` に破壊的な変更を含む PR は、この 2 段階のどちらなのかを PR に書くこと。

## cloudflare.config.ts の注意点

- 環境ごとに違う名前と id (Worker の名前、D1 / KV の id、読むリポジトリ) は冒頭の `RESOURCES` に
  まとめてある。ある環境にしか置かないもの (ドメイン、queue の consumer、secret の一部) は
  設定の中で環境を見て分けている
- カスタムドメインは `domains` で指定する
- D1 の操作は DB の**名前ではなく id** で指す (`cf d1 migrations apply <id>`)。id は
  `RESOURCES`、`package.json` の `db:*`、`deploy-*.yml`、それに product.md の手順
  (production の id) に書いてある。**DB を作り直したら 4 か所とも直す**
- CI で `pnpm run config:check` (`scripts/check-config.sh`) により全環境を検証する。
  mode ごとにビルドし、成果物 (`.cloudflare/output`) に対して `cf deploy --prebuilt --dry-run`
  を実行する。**デプロイは必ず「ビルド → `--prebuilt`」の 2 手に分ける。** どの環境に出るかは
  ビルドした成果物が覚えているので、`cf deploy` の側には mode を渡さない
- ⚠️ **ビルドは `vp build --mode <環境>` で、`cf build --mode` / `cf deploy --mode` は使えない。**
  `cf` は React Router を見つけると `react-router build` を呼び、これが `--mode` を受けない
  (`The detected command react-router build does not currently support --mode` で止まる)。
  mode を付けない `cf build` は通るが、production の設定しか作れない

## ルール・設定の遵守

リポジトリに設定されたルールや制約を勝手にバイパス・無効化・緩和してはならない。

以下の行為は明示的な許可がない限り禁止。

- `gh pr merge --admin` 等でブランチ保護をバイパスしてマージする
- CI ワークフローのチェック内容を緩和・スキップする
- Oxlint 設定 (`vite.config.ts` の `lint`) のルールを緩和・無効化する
- TypeScript の `strict` オプションを緩める、`any` を安易に使う
- `oxlint-disable` コメントで警告やエラーを握りつぶす (正当な理由がある場合を除く)

ルールによってブロックされた場合は、ルールに従う方法を探すか、ユーザーに相談すること。
