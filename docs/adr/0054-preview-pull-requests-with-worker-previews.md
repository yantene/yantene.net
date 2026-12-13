# 0054. PR は Worker Previews で確かめ、BASIC 認証をかける環境は設定が決める

- Status: Accepted
- Date: 2026-12-10
- Deciders: @yantene

## Context / 背景

PR ごとに、マージする前の姿を URL で確かめたい。確かめる先は staging の D1 / R2 に繋がった
Worker で、公開前の姿が出るので BASIC 認証の内側に置く必要がある。

Cloudflare には PR を確かめる手段が 2 つある。

- **バージョンの URL** (`cf workers versions create --preview-alias`)。staging の Worker に
  配信しないバージョンを足し、その URL を見る。設定と secret は本体のものがそのまま効く
- **Worker Previews** (`cf previews deploy`)。Worker の下に別の環境を立てる。名前ごとに
  URL が 1 つ決まり、消せる。**設定と secret を本体から引き継がず、URL は既定で公開される**

Cloudflare は PR の確認に後者を使うよう案内している。

後者の「secret を引き継がない」は、BASIC 認証の決め方と噛み合わない。BASIC 認証を
「`BASIC_AUTH_USER` / `BASIC_AUTH_PASS` があれば有効、無ければ素通し」で決めていると、
secret を渡し忘れたプレビューは**公開前の姿を誰にでも見せる**。

## 検討した選択肢

- **案 A: バージョンの URL で確かめる**
  - Pros: secret を渡す手間が無い。BASIC 認証は本体の secret で効く
  - Cons: Cloudflare が PR の確認に使うなと言っている手段。PR を閉じても消す手立てが無く、
    バージョンの保持期限で勝手に切れる
- **案 B: Worker Previews で確かめ、BASIC 認証は secret の有無で決める**
  - Pros: 設定に BASIC 認証の欄を持たずに済む
  - Cons: secret を渡し忘れたプレビューが丸裸で公開される。渡し忘れは、気づけない形で起きる
- **案 C: Worker Previews で確かめ、BASIC 認証をかける環境は設定が決める**
  - Pros: secret の渡し忘れが「公開」ではなく「全リクエストが 500」になる。プレビューに
    限らず、作りたての環境でも同じ
  - Cons: BASIC 認証の値を GitHub の Secrets にも置くことになる (置き場が 2 つ)

## 決定

**案 C。**

- **BASIC 認証をかけるかどうかは `cloudflare.config.ts` が決める。** 環境ごとの表
  (`RESOURCES` の `basicAuth`) に書き、Worker には変数 `BASIC_AUTH` (`required` / `off`) として
  渡す。secret の有無では決めない
- **かけると決めた環境に資格情報が無ければ、全リクエストを 500 にする。** `BASIC_AUTH` が
  読めないときも同じ。どちらかに倒さないのは、倒した先が「かけない」なら公開され、
  「かける」なら理由の分からない 401 になるため
- **プレビューは、表に関係なく常にかける。** プレビューの URL は既定で公開されるため
- **PR ごとに Worker Preview を 1 つ立て、PR を閉じたら消す。** 名前は `pr-<番号>`
- **プレビューは staging の設定でしか組めない。** ほかの mode でプレビュー用にビルドすると
  設定が throw する。production の D1 に繋がったプレビューは、公開中のデータを書き換えられる
- **プレビューは staging の D1 / R2 / KV を共有する。** PR ごとに DB を分けない。
  コンテンツの入った DB を PR のたびに用意する手間と釣り合わない
- **プレビューに渡す secret は BASIC 認証の 2 つだけ。** `REFRESH_SECRET` を渡さないので、
  プレビューから同期は叩けない (500 になる)
- プレビューはドメインも queue の consumer も持たない

## 帰結 / Consequences

- Pros
  - PR を閉じれば URL が死ぬ
  - secret を入れ忘れた環境は、公開されずに落ちる
  - staging から BASIC 認証を外す変更は、テスト (`app/cloudflare-config.test.ts`) が止める
- Cons
  - **プレビューからの書き込みは staging に載る。** リアクション、閲覧数、ログインのトークン。
    migration を含む PR は、マージする前に staging のスキーマを動かす
  - **BASIC 認証の値の置き場が 2 つになる** (staging の Worker の secret と、GitHub の Secrets)。
    片方だけ替えると、staging とプレビューで合言葉が食い違う
  - **プレビュー用のビルドは、公式の手順に出てこない変数に頼る**
    (`CLOUDFLARE_PREVIEW_BUILD`)。`cf previews deploy` にビルドを任せると React Router では
    mode を渡せないため ([ADR 0053](0053-configure-and-deploy-with-the-cf-cli.md))。
    効かなくなれば `scripts/build-preview.sh` の検査が落ちる
  - 手元で staging の設定を立てるとき (`pnpm run preview:staging`) も資格情報が要る
  - プレビューでは push での同期が走らない

- 検証方法
  - `app/backend/middleware/basic-auth.test.ts`: 資格情報の欠けと読めない設定が 500 になること
  - `app/cloudflare-config.test.ts`: staging とプレビューが BASIC 認証を求め、プレビューが
    staging 以外の mode で組めないこと
  - `scripts/build-preview.sh`: プレビュー用の成果物が staging の設定で、BASIC 認証を求めること
  - CI (`deploy`): 立てたプレビューが認証なしで 401 を返し、認証付きでスモークが通ること

## 参考 / More Information

- [Worker Previews](https://developers.cloudflare.com/workers/previews/)
- [Compare workflows](https://developers.cloudflare.com/workers/previews/compare-workflows/)
  (バージョンの URL を PR の確認に使わない理由)
- [Resources and isolation](https://developers.cloudflare.com/workers/previews/resources/)
  (プレビューが共有するものと、持てないもの)
- 運用の手順: [.claude/rules/environments.md](../../.claude/rules/environments.md)
