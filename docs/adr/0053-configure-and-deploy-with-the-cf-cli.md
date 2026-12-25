# 0053. 設定とデプロイは cf CLI と cloudflare.config.ts で行い、mode の名前を環境の名前にする

- Status: Accepted
- Date: 2026-12-10
- Deciders: @yantene

## Context / 背景

Cloudflare の CLI は `cf` に一本化され、設定は `cloudflare.config.ts`、ビルドは
`@cloudflare/vite-plugin` 2.x が受け持つ。このプラグインは wrangler の設定ファイルを読まず、
**どの環境の設定を使うかを Vite の mode で選ぶ**。

決めることは 2 つある。道具を 1 つに寄せるか (デプロイだけ `cf` に移し、環境づくりの手作業は
wrangler に残す道もある)、そして mode をどう名付けるか。Vite は `--mode` を付けないビルドを
`production` として扱うので、production の環境を `production` と名付けると、mode を付け忘れた
ビルドが本番の設定を掴む。

## 検討した選択肢

- **案 A: デプロイだけ `cf` に移し、手作業 (secret / queue / Artifacts / メール) は wrangler に残す**
  - Pros: 手作業の手順が、実物で確かめ終えた wrangler のコマンドのままで済む
  - Cons: 道具が 2 つ残る。D1 の既定が逆 (`cf` は `--local` を付けないとリモート、wrangler は
    `--remote` を付けないと手元) なので、手が覚えた既定のまま別の道具を打つ事故が起きる
- **案 B: 全部 `cf` に寄せ、production の mode だけ `prod` と名付ける**
  - Pros: mode の付け忘れが development の設定に落ちる
  - Cons: cf の流儀 (`cf dev` は `development`、`cf build` / `cf deploy` は `production`) から
    外れる。ドキュメントも `cf migrate` もこの名前を前提にしているので、読むたびに読み替えが要る
- **案 C: 全部 `cf` に寄せ、mode の名前を環境の名前と同じにする**
  - Pros: 道具も名前も 1 つ。cf の文書をそのまま読める
  - Cons: mode を付けないビルドとデプロイが production の設定になる

## 決定

**案 C。** 設定・ビルド・デプロイ・環境づくりの手作業を、すべて `cf` で行う。

- 環境は `development` / `staging` / `production` の 3 つで、**mode の名前がそのまま環境の名前**。
  `cloudflare.config.ts` は mode を受けて 1 つの設定を返す
- **知らない mode は落とす** (`prod` と打ったらビルドが止まる)。黙ってどれかの環境に倒さない
- **mode が無いときは development に倒す。** `cf d1 ...` のような API 操作は mode を渡さずに
  設定ファイルを評価する。ここも落とすと D1 の操作が全部できなくなる
- **デプロイは「`vp build --mode <環境>` → `cf deploy --prebuilt`」の 2 手に分ける。** どの環境に
  出るかはビルドした成果物が覚えているので、デプロイの側には mode を渡さない。ビルドまで
  `cf` に任せる 1 手 (`cf deploy --mode <環境>`) は使えない。`cf` はこのプロジェクトを
  React Router と見て `react-router build` を呼び、これが `--mode` を受けないため
- 環境ごとに違う名前と id (Worker の名前、D1 / KV の id、読むリポジトリ) は `RESOURCES` の
  1 か所に置く
- 使う secret は `bindings.secret()` で宣言する。値はリポジトリに置かない

案 C の Cons (mode の付け忘れ) は受け入れる。CI は必ず `--mode` を明示し、手元から本番に出すには
ログインが要る。事故の残る場所は「手で素の `cf deploy` を打ったとき」に限られ、そのために
名前を流儀から外す額とは釣り合わない。

## 帰結 / Consequences

- 良い面: 道具が 1 つになる。Artifacts の namespace の作成と push の購読も `cf` で行える
- 悪い面・トレードオフ:
  - ⚠️ **mode を付けない `vp build` / `cf deploy` は production の設定を掴む。** 手元で
    development の設定をビルドするときは `--mode development` を付ける (`pnpm run preview`)
  - ⚠️ **`cf` は `--local` を付けない限りリモートに当たる。** 手元の DB に当てる操作は
    `package.json` の `db:dev:*` を通す
  - D1 は名前ではなく id で指す。id が `cloudflare.config.ts`・`package.json`・デプロイの
    ワークフロー・手順書 (product.md) に出る
  - secret を 1 つ入れる `cf workers secrets update` は値を引数で受ける (標準入力から読む口が
    無い)。シェルの履歴に残さないよう、変数に読んでから渡す
  - Workers AI には手元で動く版が無く、繋ぐと `pnpm dev` の起動に `cf auth login` が要る。手元では
    既定で外し、`REMOTE_AI=1` を付けたときだけ繋ぐ
- 検証方法: CI の `cloudflare-config` が 3 つの mode をビルドし、成果物を
  `cf deploy --prebuilt --dry-run` で確かめる

## 参考 / More Information

- [#602](https://github.com/yantene/yantene.net/issues/602)
- 手順は `.claude/rules/environments.md`
