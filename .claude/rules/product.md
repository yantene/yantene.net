# プロダクト概要

## コンセプト

yantene.net は yantene の**発信のすべてを集約するハブ**。

- エッセイ、技術記事、ポートフォリオなど、対外的な発信はここに一本化する
- X、GitHub、Bluesky 等のソーシャルメディアへのポータルでもある
- 特定の読者層は狙わない。自分の言葉を、自分の場所から発信する

### なぜ自作するか

Web サイトは自己表現の場であり、Web 屋として細部にこだわりたい。
既存のブログサービスでは実現できない自由度を確保する。
同時に、新しい技術を試す遊び場としても機能する。

### デザインの方向性

- Celestim（天体アニメーション）は天体へのロマンから
- 装飾は控えめだが、ところどころに遊び心を入れる
- ヒーローのアニメーションに一時停止のボタンは置かない (WCAG 2.2.2)。出るのはトップだけで、記事本文の横では動かず、`prefers-reduced-motion` では止まる。トップは華やかでよい、という判断 ([#585](https://github.com/yantene/yantene.net/issues/585))

## コアドメイン: 記事 (article)

記事は Markdown 形式の長文で、エッセイ・技術記事・その他の発信を包含する。URL は
`/articles/<slug>`、コンテンツリポジトリの配置は `articles/<slug>.md`、コードと D1 / R2 / KV の中でも
`Article` / `articles` で通す ([ADR 0032](../../docs/adr/0032-call-long-form-posts-articles.md) /
[ADR 0033](../../docs/adr/0033-rename-note-to-article-in-storage-and-code.md))。
`note` は表題の無い短文の投稿 (#412) のために空けてある名前で、記事の意味では使わない。

- スラグ (slug) ベースの URL ルーティング
- Markdown 本文 + フロントマター（メタデータ）
- 画像等のアセットを記事に紐付けて管理
- ページネーション対応の一覧表示
- SSR によるクローラー・ボット対応

## コンテンツワークフロー

手元で Markdown を書き、コンテンツリポジトリに `git push` する。**push を合図に D1 / R2 へ
同期される。** 管理画面は設けない。

コンテンツリポジトリは Cloudflare Artifacts に置く
([ADR 0034](../../docs/adr/0034-artifacts-as-content-source-of-truth.md))。環境ごとに
リポジトリを分け (`yantene/yantene-production` / `yantene/yantene-staging`)、どちらも
`main` だけを見る。どれを読むかは `cloudflare.config.ts` の変数
(`CONTENT_SOURCE` / `ARTIFACTS_REPO`) が決める。**staging と production は `artifacts`、
手元 (development) は `local`。**

### 手元では作業ツリーを読む

development は `content/` の**作業ツリー**を読む
([ADR 0047](../../docs/adr/0047-read-the-working-tree-in-development.md))。コミットしていない
下書きも、commit も push もせずに手元の画面で確かめられる。

```bash
pnpm dev   # 別の端末で
curl -X POST http://localhost:5173/api/v1/refresh -H "X-Refresh-Token: <.dev.vars の REFRESH_SECRET>"
```

- **手元には push の合図が無い。** 記事を直したら refresh を手で叩く
- 読む範囲は push すれば載るものと同じ (`git ls-files`)。`.gitignore` で外したものは読まない
- Worker からホストのファイルは読めないので、**Vite の dev サーバーが口を出している**
  (`vite/content-bridge.ts`)。`pnpm run preview` には口が無い。ポートを 5173 から動かしたら
  `cloudflare.config.ts` の `LOCAL_CONTENT_URL` も合わせる
- `draft` は管理者にしか見えない。手元のログインはメールが届かない代わりに、本文が
  `.cloudflare/tmp/email/` にファイルで書き出される (dev サーバーのログにパスが出る)。
  そこにあるリンクを開く
- 同期が `no such table` で落ちたら、手元の D1 に migration が当たっていない
  (`pnpm run db:dev:migrate`)

その環境のリポジトリの `main` に push すると、push が Queue に流れて同期が走る
([ADR 0035](../../docs/adr/0035-refresh-on-push-through-a-queue.md))。

### 記事の書き方はここに書かない

記事をどう書いてどう出すか (公開フロー、フロントマターの書式、スラグ、文体、推敲) の
規範は**コンテンツリポジトリ側**にある。

- `content/AGENTS.md` — 書き手の規範
- `content/.agents/skills/` — 執筆を進める skill 群

ここに置くのは**アプリが記事をどう扱うか**だけ。同期、保存、描画、配信。
二重に持つと、どちらかが必ず古びる。

`content/` は `.gitignore` に入っているので `CLAUDE.md` から `@` で読み込めない。
記事を書くときは手で開くこと。

⚠️ **あちらの規範をこちらに当てはめないこと。** たとえば `content/AGENTS.md` の
「語調」は `## 記事の文体` の下にあり、**記事本文のための規範**である。これを画面の
文言に当てはめて [#486](https://github.com/yantene/yantene.net/issues/486) を起こした。
画面の文言の語調は下の「画面の文言は敬体で書く」にある。

### 手元の作業用 clone は `content/`

このリポジトリの `content/` に production のリポジトリを clone して書く。**別リポジトリなので
`.gitignore` に入れてあり**、このリポジトリの履歴にも lint / 整形の対象にも入らない。

```bash
git -c credential.helper=libsecret -c credential.useHttpPath=true \
  clone https://<account-id>.artifacts.cloudflare.net/git/yantene/yantene-production.git content
git -C content config credential.helper libsecret
git -C content config credential.useHttpPath true
git -C content remote rename origin artifacts-production
git -C content remote add artifacts-staging \
  https://<account-id>.artifacts.cloudflare.net/git/yantene/yantene-staging.git
```

`credential.useHttpPath` が要る理由は environments.md を参照。

**push の手順と関門 (`scripts/check-publish`) は `content/AGENTS.md` の「公開フロー」。**
記事を確かめるために staging へ先に上げる運用は採らない
([#437](https://github.com/yantene/yantene.net/issues/437))。

同期は**同時に 2 つ走らない**。立て続けに push しても、最後に走った同期が最新の中身を
読むので、リポジトリの最新の姿が必ず D1 / R2 に載って終わる。

### 実装変更を既存記事に反映するとき (force refresh)

`POST /api/v1/refresh` の変更検出は **md + アセットのハッシュ**で行う。そのため
「MDAST の作り方を変えた」といった**実装側の変更は、通常の refresh では既存記事に
反映されない** (ハッシュが変わらないので全件スキップされる)。

MDAST の生成内容や、MDAST から導くメタデータ (要約など) の作り方を変えたら、
デプロイ後に一度 force 付きで叩くこと。

```bash
curl -X POST "<origin>/api/v1/refresh?force=true" -H "X-Refresh-Token: <secret>"
```

過去に該当した変更:

- 画像の width/height 埋め込み ([#99](https://github.com/yantene/yantene.net/issues/99))
- 要約から生 HTML を除外 ([#112](https://github.com/yantene/yantene.net/issues/112))
- 原文 Markdown の R2 キャッシュ ([#106](https://github.com/yantene/yantene.net/issues/106))。
  force refresh を流すまで `/articles/<slug>.md` は 500 になる (fail-loud)
- 数式の MathML 埋め込み ([#174](https://github.com/yantene/yantene.net/issues/174))。
  force refresh を流すまで既存記事の `$...$` は素の文字列のまま出る
- 本文のむき出し URL のリンクカード ([#172](https://github.com/yantene/yantene.net/issues/172))。
  カードの取得は「変更のあった記事が参照する URL」と「期限切れの既存カード」を対象にするので、
  導入直後は既存記事のリンクが 1 つもカードにならない。一度 force refresh を流すこと
- 数式の変換を Temml へ移した ([#208](https://github.com/yantene/yantene.net/issues/208))。
  force refresh を流すまで、既存記事の数式は KaTeX が組んだ MathML のまま出る
  (関数名の後ろが詰まる)
- リンクカードの絵の取り逃しを覚えるようにした ([#255](https://github.com/yantene/yantene.net/issues/255))。
  既存のカードは「取り逃していない」ものとして入っているので、いま絵の欠けているカードは
  14 日の期限が切れるまで取り直されない。急ぐなら force refresh を流すこと
- 中身の無い応答を「取れた」ことにしないようにした ([#293](https://github.com/yantene/yantene.net/issues/293))。
  0 バイトの絵は `has_image` が立ったまま入っているので、**14 日の期限が切れるまで
  取り直されない**。急ぐなら force refresh を流すこと。

  ⚠️ **Webmention の顔には効かない。** あちらは送り手が再送してきたときにしか写し直さず、
  期限で取り直す仕組みが無い。**既に入っている 0 バイトの写しは残ったまま**だが、
  読み手の画面では頭文字 (返信なら名前だけ) に倒れるので、見た目は壊れない
  ([#322](https://github.com/yantene/yantene.net/issues/322))。R2 の置き場を空けたければ
  手で消すこと。

- 要約からリンクカードになる段落を外した ([#551](https://github.com/yantene/yantene.net/issues/551))。
  force refresh を流すまで、書き出しの近くにカードを置いた既存記事の要約は URL を含んだまま出る
- 関連記事を本文のベクトルで並べるようにした ([ADR 0028](../../docs/adr/0028-relate-notes-by-embedding-similarity.md))。
  ベクトルを作るのは「変更のあった記事」だけなので、**導入直後は既存記事のベクトルが 1 本も
  入らない**。関連記事が全記事で空になるので、一度 force refresh を流すこと。
  1 回で作り直せるのは 30 本までで、溢れた分は次の refresh に回る。
- 埋め込みモデルを差し替えた ([ADR 0030](../../docs/adr/0030-switch-embedding-model-to-qwen3.md))。
  **force は要らない。** `article_embeddings.model` の列が違えば通常の refresh が作り直す。ただし
  1 回 30 本までなので、**記事数 ÷ 30 を切り上げた回数**だけ通常の refresh を流すこと。揃うまで
  近さの書き直しは走らず、前のモデルの並びが出続ける。結果の `embeddings.deferred` が 0 になり
  `embeddings.rewrittenPairs` が 0 以外になったら揃っている。`failed` が空でなければもう一度。

  ```bash
  curl -X POST "<origin>/api/v1/refresh" -H "X-Refresh-Token: <secret>"
  ```

- 記事の URL とアセット API を `/notes` から `/articles` へ移した
  ([ADR 0032](../../docs/adr/0032-call-long-form-posts-articles.md))。**force は要らない。**
  コンテンツリポジトリ側で `notes/` を `articles/` に動かすと、ハッシュにコンテンツリポジトリのパスが入っているので通常の
  refresh が全記事を作り直す (D1 のカバー画像 URL と、R2 の MDAST に埋まったアセット URL の
  両方)。動かして refresh が走るまでは、記事中の画像と音源とカバー画像が 404 になる。
  動かす前に叩いた refresh は `articles/*.md` が無いので全件削除のガードで止まる (記事は
  消えない)。全記事のハッシュが変わるので埋め込みも作り直しになり、1 回 30 本までなので
  **記事数 ÷ 30 を切り上げた回数**だけ refresh を流すこと。

  refresh では直らないものが 2 つある。本文に**ルート相対で直書きした** `/notes/<slug>` の
  記事間リンクと、raw HTML の `<source src="/api/v1/notes/...">`。どちらもコンテンツリポジトリの Markdown を
  書き換える (`](/notes/` → `](/articles/`、`/api/v1/notes/` → `/api/v1/articles/`)。

- D1 の表と R2 のキーを `notes` から `articles` に改めた
  ([ADR 0033](../../docs/adr/0033-rename-note-to-article-in-storage-and-code.md))。
  表は migration が改名するので、force が要るのは **R2 の写しを `articles/<slug>/` に
  移すため**。旧キー `notes/<slug>/` は読まないので、写し直すまで記事の原文と MDAST は
  見つからない。写し直しても旧キーの写しは消えないので、R2 の置き場を空けたければ手で消す
  (OG 画像の `og/notes/` も同じ)。

## データモデルとストレージ戦略

コンテンツリポジトリは環境ごとに 1 つ (Cloudflare Artifacts の `yantene/yantene-production` /
`yantene/yantene-staging`)。D1 はメタデータのインデックス、R2 は原文 Markdown・パース済み
MDAST・画像のキャッシュを担う。設計判断の詳細は
[ADR 0034](../../docs/adr/0034-artifacts-as-content-source-of-truth.md) を参照。

- コンテンツリポジトリ: Markdown 本文 (`articles/<slug>.md`) + 画像アセット (`articles/<slug>/<filename>`)
- D1: メタデータインデックス (スラグ、タイトル、公開日、更新日、要約など)
- R2: 原文 Markdown キャッシュ + パース済み MDAST キャッシュ + 画像キャッシュ

### `_` で始まるパスは同期しない

`articles/<slug>/`、`profile/`、`works/<slug>/` の下で、**どの深さでも `_` で始まる要素を
含むパス** (`_materials/interview.md`、`img/_draft.png`) は同期で落とす。R2 に写さず、
アセット API からも引けず、合成ハッシュにも入れない。判定は `app/backend/services/content-asset-path.ts`
が 1 か所で持ち、3 つの同期がそれを通す ([#559](https://github.com/yantene/yantene.net/issues/559))。

書き手は執筆の材料 (取材の問いと答え、骨組み) を記事の隣に置いてコミットで残す。材料には
本人の本音や他人の発言が入る。落とすのは**配信の時点ではなく同期の時点**で、R2 に入れて
しまうと別の経路から漏れる余地が残るため。ハッシュに入れないので、材料を直しただけの push で
記事が作り直されることもない。

### フロントマターでメタデータ管理

Markdown ファイル自体にメタデータを持たせる。refresh が vfile-matter でパースし、
ArticleTitle / ImageUrl 等の VO に変換する。**読めない値は記事ごとスキップして報告する**
(fail-loud)。

**書式は `content/AGENTS.md` の「フロントマター」。** 欄を足すときは両方を直すことになる
ので、あちらを先に決めてからこちらの VO を足す。

### どの段階の記事も同期し、隠すのは配信の時点で行う

フロントマターの `status` が記事の段階と公開範囲を持つ
([ADR 0040](../../docs/adr/0040-article-status-and-reader-facing-repository.md))。
**「同期しない記事」という概念は無い。** どの `status` の記事も D1 と R2 に載る。

| status      | 一覧・フィード・sitemap・検索・関連記事・人気順 | URL 直打ち       | 管理者 |
| ----------- | ----------------------------------------------- | ---------------- | ------ |
| `published` | 出る                                            | 見える           | 見える |
| `unlisted`  | 出ない                                          | 見える (noindex) | 見える |
| `withdrawn` | 出ない                                          | 404              | 見える |
| `draft`     | 出ない                                          | 404              | 見える |
| `idea`      | 出ない                                          | 404              | 見える |

書かなければ `published`。読み手から見た振る舞いは 3 種類しかない (公開 / 限定公開 /
隠す) が、`withdrawn` / `draft` / `idea` を分けているのは、「これから書くもの」と
「もう出さないと決めたもの」を管理者の一覧で見分けたいため。

全部同期するのは、**同期しない方式だと取り下げたときに戻せないものがある**ため。
届いた Webmention と閲覧数はこちらの D1 にしか無く、コンテンツリポジトリのどこにも
無い。取り下げて出し直せば元に戻る、を成り立たせるにはこの表に残すしかない。

#### 除外はリポジトリの作り方に畳み込む

配信側の経路ごとに除外条件を書き足す方式は採らない。経路が増えるたびに書き漏らし、
そのとき漏れるのは「見せたくないもの」になる。代わりに**読み取り口そのものを 2 つに
分ける**。

```ts
D1ArticleQueryRepository.forReaders(d1); // 読み手向け
D1ArticleQueryRepository.forAdmin(d1); // すべて
```

コンストラクタは private なので、新しい配信経路を書く人はどちらかを選ばされる。
`forReaders` が通す status は**メソッドごとに固定**してあり、呼ぶ側は選べない
(`findBySlug` だけが `unlisted` も通す。「一覧に出ない」と「URL で読める」の違いは
メソッドの性質なので、ここに畳み込める)。

`forAdmin` で引いた結果を応答に載せるときは `Cache-Control: private, no-store`
(`PRIVATE_CACHE_HEADERS`) を付ける。経路のどこかに載ると読み手に配られ、載った先で
剥がす手立ては無い。

⚠️ **検索の索引と人気順はリポジトリを通らない。** どちらも D1 を直に引くので、絞るのは
それぞれの側。索引には `published` しか入れず、人気順の SQL には `status` の条件を書く。
素通りさせると、**上位 N 件を下書きが埋めてから `forReaders` が落とす**ので結果が
N 件に足りなくなる。

#### 管理者に見せるのは slug で 1 本引く経路だけ

記事ページ・原文 Markdown・アセット・記事の JSON API の 4 つ。一覧・フィード・sitemap・
検索・OG・人気順・関連記事・Webmention の受け口は、ログインしていても `forReaders` で
固定する。管理者が自分の下書きを `/articles` や `/feed.xml` に混ぜて見たいわけではない。
管理者向けの一覧は別に用意する。

#### 読めない値と旧書式

読めない `status` は公開せずスキップとして報告する。公開しないのは、誤って公開する方が
誤って隠すより取り返しがつかないため。

**旧書式の `visibility` が残っていたらエラーにする。** 値が何であっても弾く。無視して
既定の `published` に倒すと、`visibility: private` と書いたままの下書きが黙って公開
される。

段階の判定のために原文を読むのは 1 記事につき 1 回。contentHash が一致する記事は読まずに
飛ばす。`status` を書き換えればハッシュも変わるので、段階の移り変わりは必ず拾える。

### summary は MDAST から自動抽出

一覧表示用の要約は手書きしない。Markdown を MDAST (AST) に変換した後、
見出し・脚注・コードブロック・生 HTML・数式・リンクカードになる段落を除いたテキストノードから
先頭 160 文字を切り出す。数式を除くのは、ノードが持つ値が LaTeX 原文で、残すと `\frac{a}{b}` のような
制御綴りが一覧や OGP にそのまま出るため。

リンクカードになる段落 (むき出しの URL だけの段落) を除くのは、書き出しの近くにカードを
置くと要約が URL の途中で切れるため ([#551](https://github.com/yantene/yantene.net/issues/551))。
どの段落がカードになるかは `app/lib/link-card/bare-link.ts` が 1 か所で決め、要約もそれに従う。

生 HTML (`html` ノード) を除くのは、`<s>` や `<div class='box'>` といったタグ文字列が
そのまま要約に出てしまうため。段落中のインライン HTML も対象で、タグに囲まれた本文自体は
別のテキストノードなので要約に残る。

## コンテンツレンダリング

Markdown をサーバー側で HTML に変換せず、MDAST (Markdown AST) のまま JSON API で返す。
フロントエンド側の MDAST/HAST レンダラーが React コンポーネントに変換する。
設計判断の詳細は [ADR 0005](../../docs/adr/0005-mdast-over-html-rendering.md) を参照。

### むき出しの URL はリンクカードになる

段落がリンク 1 つだけでできているとき、リンク先の OGP を読んでカードとして描く
(リスト項目と脚注の中は対象外)。取得は refresh のときだけで、読み手のリクエストは
外部に触れない。設計判断の詳細は
[ADR 0014](../../docs/adr/0014-link-cards-from-ogp-only.md) を参照。

**一度も取れていない URL は素のリンクのまま描く。** 一度は取れた URL が取れなくなった
ときは、**しばらくは前回の中身のままカードとして出る** ([ADR 0014](../../docs/adr/0014-link-cards-from-ogp-only.md))。
相手の短い不調で記事の見た目が変わらないようにするためで、失敗し始めてから 3 日を
越えてもなお取れなければ素のリンクに落ちる。

⚠️ **この「3 日」は壁時計ではない。** 判定されるのは次に取りに行って失敗したときで、
refresh はコンテンツの push で走る。**3 週間 push が無ければ、古い中身が 3 週間出続ける。**
出ている間、消す手立ては無い (force refresh も同じ失敗の経路を通る)。急ぐなら D1 の行を
直接消すことになる。

```bash
pnpm exec cf d1 raw 32bddf3b-622f-4fb7-ad09-bafdb8f2dda7 --sql \
  "DELETE FROM link_cards WHERE url = 'https://dead.example/';"
```

**行を消しても R2 の写しは残る。** 掃除は同期の経路でしか走らないので、絵と favicon は
`link-cards/<id>/` に置き去りになる (数 KB)。気になるなら一緒に消すこと。

refresh の結果では `kept` (古い中身のまま持ちこたえた) と `failed` (素のリンクに落ちた)
を分けて返す。見た目の壊れ方が違うので、混ぜて読まないこと。

### 画像はアセット API 経由で配信

Markdown 内の相対パス画像 URL (`./image.png`) を
`/api/v1/articles/<slug>/assets/<path>` に解決する。コンテンツリポジトリの直接 URL を露出させない。

### 数式は refresh 時に MathML へ組む

本文の `$...$` / `$$...$$` は remark-math で数式ノードにし、**refresh のときに KaTeX の
MathML 出力で組んで MDAST に埋める**。描画側は埋まった MathML を出すだけで、読者に数式
ライブラリは送らない。設計判断の詳細は [ADR 0013](../../docs/adr/0013-math-as-mathml-at-refresh-time.md) を参照。

- KaTeX の既定の HTML 出力は使わない。inline `style` で位置を指定するため CSP 下で崩れる
- 読めない LaTeX は refresh がその記事をスキップし、理由を返す (fail-loud)
- `$` は数式の開始と見なされる。`$100 と $200` のような書き方は数式になってしまう

### Mermaid のコードフェンスはブラウザで図になる

本文の ` ```mermaid ` は、**読み手のブラウザで** SVG に組んで差し替える。数式と違って
refresh では何も変換しないので、MDAST は素の `code` ノードのまま、force refresh も要らない。
設計判断の詳細は [ADR 0023](../../docs/adr/0023-render-mermaid-in-the-browser.md) を参照。

- Mermaid 本体は動的 import で遅延して読む。**図を使わない記事には降りてこない**
- 組めなかったソースは、書いたままのコードブロックとして残る (記事は壊れない)
- 図が出るまでに一拍あり、JavaScript が動かない環境とクローラーにはソースが届く

### 原文は `/articles/<slug>.md` で取れる

記事ページ (`/articles/<slug>`) の URL 末尾に `.md` を付けると、コンテンツリポジトリの Markdown を
**そのまま** (フロントマター込み・画像の相対パスも書き換えない) 返す。R2 の原文キャッシュ
から配信し、Hono 側で完結させる (React Router には委譲しない)。設計判断の詳細は
[ADR 0009](../../docs/adr/0009-serve-note-source-markdown-verbatim.md) を参照。

**拡張子なしでも `Accept` で名指しすれば同じものが返る。**

```bash
curl -H 'Accept: text/markdown' https://yantene.net/articles/<slug>
```

`text/markdown` の q 値が `text/html` のそれを厳密に上回ったときだけ原文になる。ブラウザの
Accept は必ず `*/*` を含み、ワイルドカードは Markdown 側に数えないので、記事ページが原文に
化けることはない。判定と、同じ URL が 2 表現を持つことのキャッシュの扱いは
[ADR 0020](../../docs/adr/0020-negotiate-note-source-markdown-on-accept.md) を参照。

### 内部リンクと脚注の参照にはプレビューが出る

本文の `/articles/<slug>` へのリンクと脚注の参照に触ると、行き先の中身を小さく出す。
**記事に限らない。** 作品の説明と `/about` の長い自己紹介も同じ描画 (`MdastRenderer`) を
通るので、そこに書いた記事へのリンクと脚注にも出る。
設計判断の詳細は [ADR 0049](../../docs/adr/0049-preview-links-on-demand-and-position-them-in-css.md) を参照。

| 環境                                 | 内部リンク                  | 脚注の参照                  |
| ------------------------------------ | --------------------------- | --------------------------- |
| `(hover: hover) and (pointer: fine)` | ホバー / フォーカスでチップ | ホバー / フォーカスでチップ |
| それ以外 (タッチ)                    | 素のリンク                  | 押すとドロワー              |
| JavaScript が動かない・印刷          | 素のリンク                  | `#fn-1` へ飛ぶ              |

- 内部リンクの中身は、**触ったときに** `GET /api/v1/articles/<slug>/preview` へ取りに行く。
  refresh では何も焼き込まないので、MDAST は変わらず、force refresh も要らない
- 脚注の中身は同じ記事の脚注一覧から写す。通信はしない
- **サーバーは何も足さない。** チップもドロワーも読み手が触ってから本文の外に出すので、
  SSR の HTML はプレビューの無い形のまま (`mdast-renderer.preview.test.tsx` が見張っている)
- 位置合わせは CSS (Popover API + anchor positioning)。`style` 属性は書かない
- チップは `role="tooltip"` で、**出ている間だけ**リンクの `aria-describedby` がチップを指す。
  脚注の参照が元から持つ `aria-describedby` (`footnote-label`) は消さず、後ろに足す。
  押せば移るリンクなので `aria-expanded` は付けない
- 対象は記事へのリンクと脚注だけ。外部リンクにはリンクカードがある。`/works` と
  `/about` へのリンクには出さない

⚠️ **プレビュー API を管理者向けに分岐させないこと。** 応答は公開のキャッシュに載るので、
管理者に下書きの題を返すと読み手に配られる。読み取り口は `forReaders` で固定し、
セッションを見に行かない (`preview.handler.test.ts` が見張っている)。`unlisted` は
記事ページと同じく返す。

## 関連記事は本文のベクトルで並ぶ

記事ページの関連記事は、共通するタグの数ではなく**本文から作ったベクトルの近さ**で
並べる。ベクトルは refresh のときに作って D1 に置き、読み手のリクエストは外部に触らない。
設計判断の詳細は [ADR 0028](../../docs/adr/0028-relate-notes-by-embedding-similarity.md) を参照。

- 出す場所は、広い画面 (`lg`) では右の列の目次の下 (`RelatedArticlesCard`)、狭い画面では
  本文の末尾の分かれ道 (`ArticleBranches`)。同じ記事を 1 画面に 2 度並べないよう、右の列が
  あるときは末尾の分かれ道を広い画面で伏せる
- 近さは**上位 N 件に切らずにペアのまま**持つ。切って保存すると、後から書いた記事が
  古い記事の関連記事に永久に出てこない (refresh は変更のあった記事しか処理しない)
- ベクトルを作れなかった記事は、**前回のベクトルと近さがそのまま残る**。関連記事は
  前の並びで出るので、見た目は壊れない
- `article_similarities` は記事数の 2 乗で増える。57 本で 3,192 行、1,000 本で 999,000 行

## プロフィール

書き手が何者かは**コンテンツリポジトリの `profile.md` + `profile/`** にある (顔を除く。下記)。
記事と同じ対の形で、
push を合図に D1 と R2 へ同期される
([ADR 0041](../../docs/adr/0041-keep-the-profile-in-the-content-repository.md))。

出る場所は 3 つ。同じ 1 つのデータから賄う。

| 場所       | 出すもの                                                        |
| ---------- | --------------------------------------------------------------- |
| トップ     | 短い自己紹介と、代表 h-card (名前・顔・出ていく先)              |
| 記事の末尾 | 筆者紹介。顔・名前・短い自己紹介・出ていく先・`/about` への導線 |
| `/about`   | 長い自己紹介。名前・顔・出ていく先                              |

短い自己紹介 (フロントマターの `tagline`) と長い自己紹介 (本文) を分けて持つ。**長いほうを
読むのは `/about` だけ。** 記事の末尾は記事を開くたびに短いほうを読むので、そこに本文まるごとを
運ばせない。**`/about` の画面には短いほうを出さない** (トップに出している文なので繰り返さない)。
`/about` の h-card にも `p-note` は無い。説明文 (`<meta name="description">`) が `tagline` に
倒れるのはそのまま。

**書式は `content/AGENTS.md`。** 欄を足すときは両方を直すことになるので、あちらを先に
決めてからこちらの VO を足す (記事のフロントマターと同じ手順)。

- **生い立ちの欄は持たない。** 生年月日や出身地を名乗りに並べると表になり、顔・名前・
  短い自己紹介という主役が押される。そういう話は本文の地の文で書く (#508)。
  機械が読む形 (`dt-bday` や JSON-LD の `birthDate`) も持たない
- 長い自己紹介に貼った画像は `/api/v1/profile/assets/<path>` で出す。コンテンツリポジトリの
  URL は露出させない (記事のアセット API と同じ)
- **`/about` は本文を節ごと、札の前後ごとに小分けにして描く。** サイトの中へのリンク
  (`/` で始まり `//` でない) だけの段落は、その場所に札として出る。本文に札を置いた
  下層ページは関連項目に出さない (同じ札を 2 か所に出さない)

  ⚠️ **小分けにしても脚注はページ通しにする** (`about-footnotes.ts`)。脚注は描いた木の
  中でしか解決されないので、塊ごとに描かせると番号が 1 から振り直しになり、定義だけの
  塊は中身ごと捨てられる。番号は本文全体で参照が初めて出る順に振って `MdastRenderer` に
  渡し (`footnoteNumbers`)、塊は本文だけ、一覧は末尾で 1 回だけ描く (`footnotePart`)

- 出ていく先は URL と `isMe` (相互リンクがあるか) をコンテンツ側に、`platform` → アイコンの
  表をコードに置く (`app/lib/social-platforms.ts`)。**知らない `platform` を書くと、その回の
  同期でプロフィールごとスキップされる**

  ⚠️ **出ていく先の絵の色と台は、好みではなく各社のブランド規定である**
  ([ADR 0043](../../docs/adr/0043-show-social-marks-as-each-brand-requires.md))。
  絵は `#000` で、**サイトの配色 (`--color-base-content`) に寄せてはいけない**。
  GitHub「should only appear in white, black, or in few cases grey or green」、
  Bluesky は Don't に「Recolor the logo (other than the approved black and white
  variants)」、Discord「do not edit, change, distort, recolor, or reconfigure」。
  下に敷く白い台も同じ理由で、GitHub の猫・Mastodon の m・Discord の目が抜きなので、
  台が無いとヒーローの動く空が抜きに入る (GitHub「Don't place the logo over busy
  backgrounds」)。hover で染まるのも台のほうで、絵ではない。

  色は `brand-marks.css` が**サイト全体で 1 か所**持つ (`.brand-mark`)。台と大きさは
  `social-links.css`。**置き場所は大きさしか渡せない**。`brand-marks.test.ts` と
  `social-links.test.ts` がこの線引きを固定していて、**`react-icons/si` の印を新しい
  場所に足すと検査が落ちる** (`brand-mark` を付け忘れないようにするため)。出典は
  `brand-marks.css` にまとめてある。

  ⚠️ **黒で揃うのは、たまたま 5 つとも黒を許しているからでしかない。** 記事の共有先には
  黒を許さない社が 2 つある (Facebook とはてブ)。そこだけは各社の正式な色で出す
  ([ADR 0052](../../docs/adr/0052-show-share-marks-in-each-brands-required-color.md))。
  逆に Bluesky は「他社の印と並べるときは単色」と決めているので、**全部をカラーにする
  こともできない**。印を足すときは、先にその会社が黒を許しているかを確かめること。

- **経歴は年表にせず、`/about` の本文 (`profile.md` の地の文) で語る**
  ([ADR 0057](../../docs/adr/0057-tell-the-history-in-the-about-prose.md))。本文の「来歴」の
  節は、ほかの節と同じ地の文として出る。年表のページ (`/about/history`) は無い。`history` は
  下層ページの slug として予約していないので、`profile/history.md` を置けばふつうの下層
  ページになる。

  フロントマターの `history` は省略できる欄として残っている
  ([ADR 0044](../../docs/adr/0044-show-the-history-as-a-timeline-of-chapters.md))。同期は
  読んで検証し、`profile_history` に保存する (`upsert(profile, history)` が 1 つの batch)。
  **どの画面も読まない** (`findHistory` を呼ぶ画面は無い)。書かなければ空の並びとして同期され、
  前に保存した行は消える。⚠️ 書いてある `history` が読めないと、画面に出ないのに
  プロフィールごとスキップされる。

  ⚠️ **経歴を h-card にも JSON-LD にも出さない。** 経歴は読み物として出すもので、機械に名乗る
  身元の一部ではない。上の「生い立ちの欄は持たない」で `dt-bday` と `birthDate` を
  持たないと決めているのと同じ線引きなので、`dt-*` / `alumniOf` / `award` を足すと
  経歴の側から崩れる。`json-ld.test.ts` と `pages.handler.test.ts` が見張っている

- フロントマターが読めないときはプロフィールだけをスキップして**前の姿を残す**。記事の同期は
  通る

### 名前は本名で、別の呼び名は機械にだけ名乗る

フロントマターの `name` は**本名だけ**を書く。ハンドルネームや英語名を括弧で混ぜない
([#565](https://github.com/yantene/yantene.net/issues/565))。ほかの呼び名は別の欄に分けてあり、
どれも省略できる (`ProfileIdentity`)。

| 欄                              | 画面                         | JSON-LD の `Person`          |
| ------------------------------- | ---------------------------- | ---------------------------- |
| `name`                          | 出す                         | `name`                       |
| `nameEn`                        | 本名の後ろに括弧で添えて出す | `alternateName`              |
| `alternateNames`                | 出さない                     | `alternateName`              |
| `familyName` / `givenName`      | 出さない                     | 同名の欄                     |
| `jobTitle`                      | 出さない                     | `jobTitle`                   |
| `description` / `descriptionEn` | 出さない                     | `description` (日本語のほう) |

- **画面に出す名前 (`displayName`) と機械に名乗る名前 (`name`) は別物。** 画面は
  `吉田 周平 (Shuhei YOSHIDA)`、JSON-LD の `name` は `吉田 周平`。括弧つきの字を `name` に
  入れると、読む側で別名との突き合わせが効かなくなる。h-card の `p-name` とフィードの
  筆者は画面のほうに揃えてある
- `alternateName` は英語名と `alternateNames` を 1 つの並びにし、本名と同じ字と重なった字を
  落とす。**使っていない表記を足さない** (書き手の側の決まり。`content/AGENTS.md`)
- 機械向けの説明文 (`description`) は三人称で「何者か」を言うもので、`tagline` とは別物。
  書いてあれば JSON-LD の `description` と `/about` の説明文 (`<meta name="description">`) は
  そちらを採り、無ければ `tagline` に倒れる。英語で読みに来た相手の `/about` の説明文には
  `descriptionEn` を出す
- **`/about` の `<title>` はページ名の側を本名にする** (`吉田 周平 - やんてね`)。ナビと
  ページの見出しは About のまま。⚠️ **サイト名の側は動かさない。** 本名で見つけてもらう
  ことと、サイトの名前を変えることは別の話
- ⚠️ **経歴に当たる欄は足さない。** ここに置くのは「何と呼ぶか」と「何者か」まで。
  `alumniOf` / `birthDate` / `worksFor` を足さない線引きは下の節と同じ
- ⚠️ **この欄を読めるコードが出る前に、欄を書いた `profile.md` を push しないこと。**
  前のコードは欄を無視したままハッシュを覚えるので、コードが出たあとの同期でも
  「変わっていない」と飛ばされる。先に push してしまったら force refresh を流す

### 同期される前も h-card の殻は立つ

⚠️ プロフィールが無いとき、自己紹介と出ていく先は出さないが、**トップの代表 h-card
(名前・顔・サイトへの参照) と記事末尾の `p-author h-card` は残す**。この 2 つが消えると
Bridgy Fed から見て「誰のサイトか・誰が書いたか」が分からなくなり、**橋が黙って架からなく
なる**。既定の名前と顔は `app/lib/profile-fallback.ts` が 1 か所で持つ。

`/about` も 404 にはせず「準備中」の一枚に倒し、`noindex` を立てる。ヘッダーのナビが常に
指している行き先なので、「そんなページは無い」と答えるのは嘘になる。

### 顔はサイトのアイコン 1 つで、プロフィールでは選べない

顔は `PROFILE_PHOTO` (`app/lib/profile-fallback.ts`) が持つやんてねくんのアイコン。
出る 3 か所 (トップ・記事の末尾・`/about`) すべてで同じものを出す。

**フロントマターに顔の欄は無い。** 顔がサイトのアイコン 1 つに決まっているなら、書ける欄を
設けても選択肢は増えない。増えるのは「書き忘れて顔の無いプロフィール」という状態だけで、
それは場所によって顔が出たり出なかったりする形で表に出る。

⚠️ 名前のほうは違う。あちらはコンテンツが持ち、同期されていないときだけ
`FALLBACK_PROFILE_NAME` (本名) に倒れる。

⚠️ **`p-author` は記事の末尾にある。** 以前は記事の頭 (`article-header.tsx`) に sr-only で
置いていた。h-entry の中に `p-author` が 2 つ並ぶとパーサは先頭を採るので、見える筆者紹介と
両立しない。足すときは必ずどちらか 1 つにすること。

### 機械に名乗る身元は 1 つの `@id` にまとめる

JSON-LD の `Person` は、どのページに出ても `<origin>/#person` という同じ `@id` を
名乗る ([ADR 0048](../../docs/adr/0048-identify-the-author-and-the-site-in-structured-data.md))。名前が同じだけでは
読む側 (検索エンジン) に同じ 1 人だと伝わらないため。

**どのページも構造化データを出す。** 少なくとも「自分はこのサイトの一部だ」と名乗る。

| ページ                                         | 型                            | 指す先                                  |
| ---------------------------------------------- | ----------------------------- | --------------------------------------- |
| トップ                                         | `WebSite`                     | 書き手 (隣に Person の本体)             |
| `/about`                                       | `ProfilePage`                 | Person の本体 (`mainEntity`)、サイト    |
| 記事                                           | `BlogPosting`                 | 書き手 (`author` / `publisher`)、サイト |
| スライド (`/slides/<slug>`)                    | `PresentationDigitalDocument` | 書き手 (`author`)、サイト               |
| 一覧 (`/articles` `/works` `/notes` `/slides`) | `CollectionPage`              | サイト                                  |
| それ以外 (`/legal`、ログインの画面)            | `WebPage`                     | サイト                                  |

- サイトは `isPartOf` で `<origin>/#website` を指す。サイトの名前を言うのはトップの
  `WebSite` だけで、ほかは `@id` で指すだけ。一覧に並んでいる中身は写さない
- **中身がまだ無いページ (準備中) も名乗る。** その場所が在ることは置き終わる前から言って
  よい (ナビが行き先を先に見せているのと同じ)。検索結果に出すかどうかは `noindex` が決める
- **存在しないページ (404) は名乗らない**
- **組むのは loader で、`meta` は運ぶだけ。** `meta` はブラウザでも走るので、そこで
  `backend/handlers/json-ld` を呼ぶと、組み立ての側がクライアントのバンドルに入る
- ⚠️ **ルートを足したら `json-ld-wiring.test.ts` に足す。** 足し忘れると検査が落ちる。
  構造化データの無いページは画面から見えないので、ここでしか気づけない
- **`Person` を手で組まない。** `app/backend/handlers/json-ld.ts` を通す。
  `@id` の綴りが 1 か所ずれると「同じ名前の人が 2 人いる」ように読まれ、画面には何も
  出ないので気づけない
- ⚠️ **`@id` は動かさない。** 識別子なので、変えると読む側には別人が現れたように見える
- ⚠️ **フラグメント無しのルート (`https://yantene.net/`) を `@id` にしない。** サイトは
  `<origin>/#website`、人は `<origin>/#person` と別の名札で並べてある。同じ文字列にすると
  サイトと人が 1 つの節に合体し、「やんてね」と本名が同じものの名前になる
- ⚠️ **まとめるのは身元であって、語る量ではない。** 経歴を出さない線引き (上の「生い立ちの
  欄は持たない」と経歴の節) はそのまま。`alumniOf` / `award` / `birthDate` / `birthPlace` /
  `worksFor` はどの場所にも足さない
- `WebSite` の `name` は「やんてね」で固定する。**翻訳リソースから引かない** (クローラーは
  既定の英語で読みに来るので、引くとサイト名が `yantene` になる)。英語で読む相手の
  `<title>` は `yantene` のままなので、`alternateName` に `yantene` と `yantene.net` を
  並べ、どちらで呼ばれても同じサイトだと言っておく
- 同期の前は、どのページも同じ `@id` のまま名前だけ既定値に倒れる。`/about` も
  `ProfilePage` を名乗り、書き手は殻だけになる

## 作ったもの (work)

作品は**コンテンツリポジトリの `works/<slug>.md` + `works/<slug>/`**。記事と同じ対の形で、
push を合図に D1 と R2 へ同期される
([ADR 0042](../../docs/adr/0042-keep-works-as-their-own-content-kind.md) /
[ADR 0050](../../docs/adr/0050-show-works-with-screenshots-and-linked-articles.md))。

出る場所は `/works` の 1 か所だけ。**作品ごとのページは持たない**
([ADR 0056](../../docs/adr/0056-show-works-on-one-page-and-link-straight-to-them.md))。
札 (`WorkShowcase`) に表紙・名前・概要・紹介文 (本文)・使った技術・書いた記事・在り処を載せ、
**札の全体が作品そのもの (外の在り処) へ向かう。** `/about` には並べない。

かつての `/works/<slug>` は `/works#<slug>` へ 308 で送る。各札は slug を `id` に持つ。

**書式は `content/AGENTS.md`。** 欄を足すときは両方を直すことになるので、あちらを先に
決めてからこちらの VO を足す (記事のフロントマターと同じ手順)。

記事との違いが 4 つある。

- **並びは `position`。日付では並べない。** 作った順に並べると年表になる。省略は許さず、
  同じ数を 2 つ書いたら slug で決める
- **公開範囲を持たない。** 出したくないものは push しない。`visibility` / `status` の
  欄は読まない
- **フィードを作らない。** 作ったものは購読するものではない。**それでもナビには出す**
  (ナビは「この場所には何があるか」を示すもので、購読の口があるかとは別)
- **検索の索引と埋め込みを作らない。** 探して辿り着くものではない

アセットは `/api/v1/works/<slug>/assets/<path>` で出す。コンテンツリポジトリの URL は
露出させない (記事・プロフィールのアセット API と同じ)。

### 札の中身

**足した欄はどれも省略できる。** 書いていない欄は行ごと出ない。

- **本文は「どんなときに使えるか」を 2 〜 3 文で書く紹介文。** 作品ごとのページが無いので、読み手が作品に
  飛ぶ前に読めるのはここだけ
- 表紙はスクリーンショットの 1 枚目。2 枚目より後はいまは出さない。絵の無い作品の表紙は、
  紺の方眼に名前を組んだ板になる。札は 2 列に並び、`featured` の作品だけが全幅の横長になる。
  **OG 画像にはまだ使っていない** ([#563](https://github.com/yantene/yantene.net/issues/563))
- **スクリーンショットは同期のときに確かめる。** `alt` が無い、`src` が作品の置き場
  (`works/<slug>/`) に実在しない、`src` が `_` で始まるパスを指している — どれか 1 つでも
  当たれば**作品ごとスキップして前の姿を残す**。外の URL と `../` も「置き場に無い」側に入る
- 時期 (`period`) と役割 (`role`) は同期して保存するが、いまは画面に出していない

#### この作品について書いた記事は、描画のたびに引き直す

作品のフロントマターに `articles: [<slug>]` で書く (記事の側には何も書かない)。D1 の
`work_articles` が持つのは**記事の id ではなく slug** で、同期のときには解決しない。
`/works` を描くたびに `D1ArticleQueryRepository.forReaders(d1).findBySlugs` で引き、
`published` の記事だけを書き手が並べた順に、札の末尾に題で出す。

- **読み手に見えない記事は黙って外す。** 下書き・取り下げ・まだ無い記事に加えて、
  **限定公開 (`unlisted`) も外す** (並べた時点で「一覧に出ない」が破れる)。`findBySlug` は
  限定公開も通すので、ここでは回さない。管理者でも `forReaders`
- 同期のときに解決しないのは、解決すると「そのとき公開されていた」ことを覚えてしまい、
  **あとで記事を下書きに戻しても一覧に残る**ため
- ⚠️ **関連記事の slug そのものを応答に載せない。** slug だけでも、書きかけの記事が在る
  ことが漏れる
- **知らない slug を書いても作品は同期される。** 同期の結果の `works.warnings` に出るだけ
- ⚠️ **1 作品に書ける数に上限がある** (スクリーンショット 12 枚、関連記事 30 本)。
  関連記事は slug を `IN (...)` に並べて引くので、D1 のバインドパラメータ上限 (100) を
  超えるとページが 500 になる。**手元 (node:sqlite) では踏めない**ので、パーサが数で止める

作品・スクリーンショット・関連記事の書き込みは 1 つの batch
(`D1WorkCommandRepository.upsert`)。割ると「名前は新しいのにスクリーンショットは前のまま」が
表に出る (プロフィールと経歴の書き込みと同じ)。

⚠️ **この欄を読めるコードが出る前に、欄を書いた作品を push しないこと。** 前のコードは
欄を無視したままハッシュを覚えるので、コードが出たあとの同期でも「変わっていない」と
飛ばされる。先に push してしまったら force refresh を流す。

⚠️ **一覧の名乗り (題 + 一文) は `PageHead` (`components/sheet/`)。** `/articles` と
`/works` が同じ部品を使う。ページごとに書き写すと、同じ役の見出しが場所によって違う
大きさで出る。

## スライド (slide)

発表で使うスライドは**コンテンツリポジトリの `slides/<slug>.md` + `slides/<slug>/`**。
記事と同じ経路で MDAST にして D1 と R2 へ同期し、描くときにページに切る
([ADR 0058](../../docs/adr/0058-build-slides-on-the-article-pipeline-with-semantic-markup.md))。

| 場所                | 出すもの                                             |
| ------------------- | ---------------------------------------------------- |
| `/slides`           | 新しい順の一覧 (題・発表の場・要約・ページ数)        |
| `/slides/<slug>`    | 上にスライド、下に同じ原文の読み物 (Transcript)      |
| `/slides/<slug>.md` | 原文 (フロントマター込み)                            |
| `/feed/slides.xml`  | スライドのフィード。`/feed.xml` にも記事と混ぜて流す |

**書式は `content/AGENTS.md` (`.agents/references/site.md`)。** 欄や語彙を足すときは両方を
直すことになるので、あちらを先に決める。

- **原文に書けるのは意味だけ。** 配置・大きさ・色・トランジションは書けない。`#` が章の扉、
  `##` が 1 ページ、地の文は語り (スライドに出ず、読み物の側に出る)、番号付きリストは
  1 項目ずつ、`. . .` は間。当て方は `app/lib/slides/deck.ts` の `paginate` が 1 か所で持つ
- **置き方は中身の形から決まる。** 題だけ・図だけ・図とほかの塊 (縦横比で上下か左右)・
  引用だけ・表だけ。書き手は選べない。⚠️ **見た目の逃げ道 (生の HTML、クラス) を足さない
  こと。** 欲しくなったら、その見た目が表している意味を語彙に足す
- **名前の付いた項目 (`- **名前** 説明`) は部品に組む。** 会話・カード・列・行・流れ・年表・大きな
  数字のどれになるかは `app/lib/slides/item-forms.ts` が中身から決める。部品は `slide-items.tsx` /
  `slide-figures.tsx` で、Markdown を知らない。原文と姿の対応は Storybook の `Slide/Layouts` で見る。
  形を足したら `app/lib/slides/layout-samples.ts` にも足す
- **図が左右・上下のどちら側に出るかは、書いた順で決まる。** 並べ方 (左右か上下か) は縦横比と
  字の量で決まる
- 下端の帯には、ページに出る脚注 (出典) を出す。無ければ、いまの章の名前を出す
- 太字だけの段落は語りではなく「見せる一文」。頭に書けば題の下、末尾に書けば下端の結論になる
- **テーマは `slide.css` の 1 つ。** 大きさは枠の幅に対する比 (`cqw`) で組んであり、
  `style` 属性は書かない。直すと過去のデッキ全部が揃って変わる
- **入りきらない量は縮めない。** 同期の結果の `slides.warnings` にページ番号と理由を出し、
  スライドは同期する。はみ出した分は枠で切れる。⚠️ **目安 (`app/lib/slides/overfull.ts`) は
  テーマの字の大きさで実物を測って決めた数で、名前の付いた項目は高さで見積もる (`items-height.ts`)。** テーマの大きさを変えたら測り直す
- **サーバーは全ページを縦に並べて描く。** JavaScript が動き出してから 1 ページずつ見せる
  (`data-playing`)。動かない環境・クローラー・印刷には全ページが届き、段も全部見える。
  最初の描画は必ず 1 ページ目で、URL のハッシュ (`#3`) を読むのは描いたあと
- 送るのは左右の矢印キー・クリック・スワイプ。**上下の矢印・PageDown / PageUp・Space・
  Enter・Backspace・Home / End は、スライドを一度押した後か全画面のときだけ取る。** どれも
  ページをスクロールするキーなので、いつでも取ると下の読み物へキーボードで降りられなく
  なる (発表用のリモコンは PageDown / PageUp を送る。発表は全画面でやる)
- **字を打っている間と、何かが前に開いている間 (検索のパレット、画像の拡大) はキーを
  奪わない。** リンクやボタンに焦点があるときの Enter / Space も、その要素のもの
- むき出しの URL だけの段落は地の文なので語りに回る。**リンクカードが出るのは読み物の側**
- **公開範囲は記事と同じ。** フロントマターの `status` で持ち、語彙も読み手への振る舞いも
  読めない値と旧書式の扱いも、上の「どの段階の記事も同期し、隠すのは配信の時点で行う」の
  とおり ([ADR 0040](../../docs/adr/0040-article-status-and-reader-facing-repository.md))。
  読み取り口は `D1SlideQueryRepository.forReaders` / `.forAdmin`。管理者に見せるのは
  ページ・原文・アセットの 3 つで、一覧・フィード・sitemap・OG は読み手向けで固定
- ⚠️ **取り下げるときは消さずに `status: withdrawn` にする。** `slides/*.md` を全部消して
  push すると全件削除のガードが同期を止め、後ろのリンクカードと埋め込みも走らない
  (記事・作品のガードと同じ)。最後の 1 本を下げる手立ては `status` しか無い
- **発表者画面は `/slides/<slug>?presenter`。** 操作の並びのボタンが別の窓で開く。いまの
  スライド、次に送ったときの姿、ノート、経過時間を出し、投影する窓と BroadcastChannel で
  連動する (`slide-sync.ts`)。⚠️ **役の違う窓とだけ繋ぐこと。** 役を見ずに繋ぐと、2 つのタブで
  読んでいるだけの人の画面まで一緒に動く。検索結果には出さない (`noindex`)
- 操作の並びから、全画面・発表者画面・印刷 (PDF) に行ける。印刷は 1 ページ 1 枚で、地の色も刷る
- ⚠️ **再生中に隠れているページのうち、Mermaid の図があるものだけは `display: none` にしない。**
  寸法が無くなり、図が潰れた形で組まれる。ほかのページは消す。全ページを組むと、操作できるように
  なるまでが目に見えて遅くなる (`slide.css`)
- ノートは語り (地の文) そのもので、**公開される** (読み物と原文に出る)。発表者だけに見える
  書き場所は無い
- 同じ題のページ間の変形、オフライン、リアクションと閲覧数は、まだ無い
  ([#415](https://github.com/yantene/yantene.net/issues/415))

## サイトの案内 (ヘッダー)

全ページの頭に、行き先・検索・表示する言語・出ていく先を置く。

- 行き先は About / Articles / Slides / Works の 4 つ。**中身がまだ同期されていない
  場所は、「準備中」の一文だけを置いたページになる** (About / Slides / Works)。
  それでもナビには出す (サイトが何を置く場所なのかは、置き終わる前から見えていてよい)。
  中身の無いうちは `noindex` を立てて検索結果には出さない
- ⚠️ **Notes (#412) はナビにもフィードのメニューにも出さない。** 何を置く場所にするかが
  まだ決まっていないため (決まっていないものは名乗らない)。**`/notes` (準備中、`noindex`) と
  `/feed/notes.xml` (entry 0 件の Atom) は実在したまま**で、ルートもハンドラも消して
  いない。出す・出さないはナビの表 (`site-nav.tsx`) と `app/lib/feed.ts` の
  `listedFeedIdentities` が持ち、`feed-menu.test.tsx` が 2 つを揃えている
- ⚠️ **フィードのある種別だけを並べているのではない。** Works にフィードは無い
  ([ADR 0042](../../docs/adr/0042-keep-works-as-their-own-content-kind.md))。ナビは
  「この場所には何があるか」を示すもので、購読の口があるかとは別。
  `feed-menu.test.tsx` がこの線引きを固定している
- 狭い画面ではロゴ・検索・ハンバーガーだけを帯に残し、残りはドロワーに畳む
- **畳んだ道具 (ドロワー・表示する言語・フィード) の器は Popover API**
  (`popover="auto"` と、それを指す `popovertarget` の押し場所)。開閉は属性だけで決まるので
  JavaScript が動かなくても開く。外押し・Esc で畳むこと、畳んだあと焦点を押し場所へ
  戻すこと、1 つ開けば他が閉じることはブラウザが持ち、自前の仕掛けは無い
  (ドロワーだけ「遷移したら畳む」を足している)
- 板は CSS anchor positioning で押し場所 (ドロワーは帯の下端) に寄せる。**読めない
  ブラウザでは、帯のすぐ下の決め打ちの位置に出る** (先に書いた宣言が残る)。
  ⚠️ **Popover API そのものが無いブラウザ (2024 年より前) では、畳んだ道具を押し場所ごと
  伏せる。** 閉じられない板が出続けるのを避けるためで、そこでは狭い画面のドロワーに
  届かない
- **ドロワーからも帯と同じ行き先に届く。** ただしドロワー自身が畳んだ板なので、
  その中では更に畳まない (フィードも表示する言語も平らに並べる)

### 検索は `⌘K` / `Ctrl+K` で開く

ヘッダーの「Search」を押すか、`⌘K` / `Ctrl+K` でコマンドパレットが開く。打った語で
`/api/v1/search` を叩き、`↑` `↓` で選んで `Enter` で開く。

- **`Ctrl+K` は Chrome の既定 (アドレス欄で検索) と重なる。** `keydown` で
  `preventDefault` してページ側が先に取るので、GNU/Linux と Windows でも開く
- 字を打っている最中 (入力欄に焦点があるとき) は奪わない
- **検索の手立てはこれだけ。** 一覧 (`/articles`) に検索欄は置いていない。JavaScript が
  動かない環境では、押し場所が素のリンクとして `/articles` へ連れて行くが、そこは
  「全部を辿る」ページであって探す場所ではない
- `/articles?q=...` の結果表示は残してある。パレットの「すべての結果を見る」の行き先で、
  絞り直すにはパレットを開き直す
- いまの行き先は記事だけ。3 種別の横断は #417

### 見える名前は訳さない

**場所と区画の名前は、日本語モードでも英語のまま出す。** About / Articles / Notes /
Slides / Popular / Latest / Contents / Related articles / Responses / Feed / All /
Legal / Open source licenses / Affiliate links / Search / Share がそれにあたる。
Notes はナビに出していないが、`/notes` の見出しに出るのでここに残る。

- 名前を訳すと、同じ場所が言語によって別の名前で呼ばれることになる (URL は
  `/articles` のままなのに見出しだけ「記事」になる)
- **訳すのは読み手に語りかける文のほう。** 案内・結果・エラーは日本語で書く
- **読み上げにしか出ない名前は訳す。** ランドマークの名前 (「サイト」「メニュー」
  「フッター」) は画面に出ないので、英語で揃える理由が無い

線引きは `app/lib/i18n/locales/locales.test.ts` が固定している。翻訳リソースは
「日本語が空いている = 訳し忘れ」に見えるので、放っておくと親切心で訳し戻される。

### 画面の文言は敬体で書く

⚠️ **記事本文の語調 (常体) と混同しないこと。** `content/AGENTS.md` の「語調」は
`## 記事の文体` の下にあり、**記事のための規範**である。画面の文言には当てはめない。

```
まだ公開された記事がありません。
検索できませんでした。もう一度お試しください。
リアクションは 1 つだけです。別のものを選ぶと入れ替わります。
```

- **敬体 (です・ます)。** 常体は使わない
- **1 文か 2 文で切る。** 3 文続けると案内ではなく喋りになる
- **話し言葉を持ち込まない** (`〜てみて`、`〜の方`)
- 言い差し (`…もう一度。`) で終えない。動詞まで書く
- 英語側は既存に揃えて短い 2 文にする (`Could not search. Please try again.`)

**体言止めのラベル・見出し・説明は語調を持たないので、そのまま置く**
(`comingSoon.*`、`meta.description`、ボタンの字)。

メールの文面 (`services/sign-in-mail.ts`) も敬体。画面と同じ語調になる。

⚠️ **`app/lib/feed.ts` が `articles.lead` と同じ一文を複製している。** 翻訳リソースを
React の外から引けないため。ja.json を書き換えたらあちらも合わせること。

### 表示する言語は読み手が選ぶ

ヘッダーの globe の絵を押すと開く。選ぶと `locale` cookie に 1 年預かり、元のページへ
戻る。設計判断の詳細は
[ADR 0037](../../docs/adr/0037-switch-locale-through-a-cookie-and-a-server-endpoint.md) を参照。

- **畳んである。** 一度選べば 1 年残るので、帯で常に場所を取らせない。EN / JA を
  出したままにしていたときは、帯で 2 番目に目立つものが「一度決めたらほとんど触らない
  設定」になっていた
- 選ばなければ `Accept-Language` で決まる (既定は英語)
- **切り替わるのは UI の文言だけ。** 記事の本文は日本語のまま
- JavaScript が動かなくても切り替わる (器は popover、送るのは素のフォームで
  `POST /locale`)

#### `<html lang>` は UI の言語。コンテンツの言語はその器に付ける

`<html lang>` は読み手が選んだ UI の言語に従う。記事・プロフィール・作品は書かれた言語の
まま出るので、**その中身を包む要素に `lang` を付け直す** ([#582](https://github.com/yantene/yantene.net/issues/582))。
付けないと、英語の UI で読み上げを使う人に日本語の本文が英語の声で読まれる。

- **値は DTO の `language` から取る。** 画面は `app/lib/content-language.ts` の定数を
  直に読まない。いまは全部 `ja` だが、いずれ `<slug>.<lang>.md` で多言語にするときに
  直すのがバックエンドだけで済むようにしてある。D1 に列はまだ無い (そのとき主キーごと
  作り直す)
- 付けるのは**中身の字を持つ要素**で、UI の字と混ざった器には付けない。記事なら表題と
  本文 (`<article>`) で、筆者・日付・読む時間・反応や共有の手は UI の言語のまま。一覧・
  関連記事・検索パレット・内部リンクのチップでは題と要約、プロフィールでは短い自己紹介と
  長い自己紹介、作品では名前・概要・本文
- **`document.body` の下に出すもの (脚注のチップとドロワー) は器から外れる**ので、
  言語を継げない。中身に付け直す (`PreviewLayer`)
- 機械向けにも同じ値を言う。JSON-LD の `BlogPosting` / `PresentationDigitalDocument` /
  `ProfilePage` に `inLanguage` (`json-ld.ts` の `inLanguage`)、Atom の `<entry>` に `xml:lang`
- 作品の役割 (`role`)、スクリーンショットの `alt`、名前にはまだ付けていない

### フィードは種別ごとに分かれている

ヘッダーの RSS の絵を押すと、All / Articles / Slides から選べる。設計判断の
詳細は [ADR 0038](../../docs/adr/0038-split-feeds-by-content-kind.md) を参照。

| 種別     | 行き先               | 中身                 | メニュー |
| -------- | -------------------- | -------------------- | -------- |
| All      | `/feed.xml`          | サイトに出るもの全部 | 出す     |
| Articles | `/feed/articles.xml` | 記事                 | 出す     |
| Notes    | `/feed/notes.xml`    | **まだ空** (#412)    | 出さない |
| Slides   | `/feed/slides.xml`   | スライド             | 出す     |

- **中身の無い種別も購読先として実在させる** (entry 0 件の Atom)。いま購読しておけば
  中身が入った時点で届く。後から URL を生やすと、その時点で購読している人が誰もいない
  状態から始まる
- ⚠️ **これは「いずれ時系列に増える種別」の話。** `/about` と `/works` は時系列に
  増えないので、購読先を実在させても何も届かない。フィードは持たない
  ([ADR 0042](../../docs/adr/0042-keep-works-as-their-own-content-kind.md))
- **メニューに出すのは、ナビが名乗っている種別だけ。** Notes はナビに出していないので
  メニューにも出さない。フィードそのものは実在し、`/notes` の `rel=alternate` からは
  辿れる
- **All は記事とスライドを日付順に混ぜたもの。** All と種別ごとの両方を購読すると、
  同じものが 2 回届く
- ⚠️ **種別ごとのフィードは `/feed/` の下に置くこと。** `/articles/feed.xml` のように
  `/articles/:file` (原文 Markdown) と同じ位置に静的なパスを足すと、Hono の SmartRouter が
  RegExpRouter を諦めて TrieRouter に落ち、アプリ全体のリクエストが遅いマッチャーを通る。
  登録の順を入れ替えても直らない。`markdown.handler.test.ts` が見張っている
- **`/feed.xml` は動かさない。** 既に購読されている URL なので、動かすとリーダーの手元で
  購読が切れる
- 帯に置くのはここだけ。フッターにも一覧の見出し脇にも出さない

## ログイン

`/sign-in` でメールアドレスを打つと、ログイン用のリンクが届く
([ADR 0039](../../docs/adr/0039-sign-in-with-a-magic-link.md))。**管理者と読み手を
区別しない。** 入口は 1 つで、入ったあとに何ができるかを役割が決める。

- 身元はメールアドレス。**合言葉も passkey も持たない**
- 管理者として扱うのは `ADMIN_EMAIL` と一致するアドレスだけ。セッションには焼き付けず、
  要求のたびに引き比べる
- **リンクを送るのも `ADMIN_EMAIL` の 1 つだけ。** いまこのサイトに入れるのはこの
  1 人に等しい。読み手を入れるのは #480 の 3
- **応答は許可の有無で変えない。** 送っても送らなくても同じ画面へ返す。分けると、
  誰が入れるのかを総当たりで数えられる
- ナビには出さない。導線はフッターの Sign in / Sign out
  ([#491](https://github.com/yantene/yantene.net/pull/491)) か、リンクを直接渡す経路

### トークンは `GET` では使わない

会社のメールのリンク検査が 1 回きりのリンクを本人より先に踏み潰す、という定番の事故を
避けるため、**使い切るのは `POST` だけ**にしてある。

- `GET /sign-in/callback` は何も消費せず、トークンを cookie に移して
  `/sign-in/confirm` へ送り直す (`?token=` のまま描くと、閲覧の計測と履歴に載る)
- 頼んだブラウザ自身から踏まれたときだけ、その場で使い切って入れる (確認を挟まない)
- 別の端末で踏んだときは確認を 1 回押す。**端末をまたげることが要件**なので、
  「同じブラウザからでなければ駄目」にはしない

寿命は 15 分。1 つのアドレスに同時に生かしておけるのは 3 本まで (受信箱を埋めさせない)。

### 配信は Cloudflare Email Sending

差出人は `MAIL_FROM`。送信専用のサブドメインなので**返信は受け取れない**ため、
`Reply-To` に `ADMIN_EMAIL` を入れてある。送信元ドメインを有効にする手順は
environments.md を参照。

## リアクションの通知

記事にリアクションが付くと、`ADMIN_EMAIL` へメールが 1 通届く
([#593](https://github.com/yantene/yantene.net/issues/593))。配信の仕組みはログインのメールと同じ。

- 送るのは**新しく付いたときと、別の絵文字に付け替えたとき**。同じ絵文字の押し直しと
  取り消しでは送らない
- 文面は記事の題、絵文字 (付け替えなら前の絵文字も)、いまの数、記事へのリンク。
  **押した人の手がかり (セッション、UA、国) は載せない。** リアクションの表が「誰が押したか」を
  残さない作りなので、通知だけがそれを外へ運ぶことはしない
- 送るのは応答を返したあと (`waitUntil`)。**送れなくてもリアクションの結果は変えない**
- staging から届く分は件名に `[staging]` が付く。staging にも同じ `ADMIN_EMAIL` が入っているため

⚠️ **1 日 30 通まで** (`REACTION_MAIL_DAILY_LIMIT`)。超えた回は送らずに `warn` を残す。
リアクションの POST はいま cookie 無しでも受けるので、ボットが押すたびに新しいリアクションとして
数えられる。**この上限が受信箱を守る唯一の歯止め**なので、外すときはボットの対策を先に入れること。

上限の数は D1 の `notification_quotas` に日付 (UTC) ごとの 1 行で持つ。**枠の判定と加算は
upsert 1 手。** KV で読んで足して書くと、各国に散った相手からの同時の POST で上限を抜けられる。
枠は送る前に取る。送れなかった回も 1 通に数える (送信に失敗し続ける限り何度でも送れてしまうため)。

## 断り書き (`/legal`)

フッターの Legal から辿れる 1 枚に、表示が使用の条件になっているものをまとめる
([#552](https://github.com/yantene/yantene.net/issues/552))。OSS の帰属と、アフィリエイトリンクの
断り書きの 2 節。`/licenses` は `/legal` へ 308 で送る。

- **アフィリエイトの断り書きは記事の本文に書かない。** Amazon アソシエイトの運営規約 (第 5 条) が
  求めるのは「サイト上のどこかに目立つように」で、記事ごとではない。ここ 1 か所に置く
- **規約の文言は訳さない。** 英語モードでも日本語のまま出す (`AMAZON_ASSOCIATES_STATEMENT`)。
  訳した文は規約の文言ではない

## 補助ドメイン

- 将来的な機能追加は記事を中心に拡張する

## Webmention

記事に届いた反応 (返信・いいね・リポスト・言及) を受け取り、記事末に出す。受信の設計判断は
[ADR 0016](../../docs/adr/0016-receive-webmentions-in-house.md) を参照。

### 荒らしはブロックリストで止める

誰でも `POST /webmention` を叩けるので、リンクを張れば自分の名前・アイコン・本文を記事末に
載せられる。**承認制は採らず、困った送信元だけを止める。**

止めるときは D1 に 1 行足す。**登録したホストの下位ドメインも一緒に止まる。**

```bash
pnpm exec cf d1 raw 32bddf3b-622f-4fb7-ad09-bafdb8f2dda7 --sql \
  "INSERT INTO webmention_blocks (host, reason, created_at) VALUES ('spam.example', '理由', unixepoch());"
```

受信の時点でも読み出しの時点でも同じ判定を通すので、**すでに届いていた行も足した時点で
表に出なくなる**。行そのものは次に再送が来たときに消える。

## 読まれ方の計測

書き手が流入元と読まれ方を知るために、Cloudflare Web Analytics のビーコンを `<head>` に
手で置いている。設計判断の詳細は
[ADR 0021](../../docs/adr/0021-measure-reading-with-web-analytics-beacon.md) を参照。

- 出すのは development 以外 (staging と production)。判断は `APP_ENV` だけを見るので、
  **`pnpm run preview:staging` は手元の localhost でもビーコンを飛ばす**。CSP を確かめる
  ための構成なので承知の上。混ざったぶんはホスト名で切り分ける
- Cloudflare の自動挿入は使わない。挿し込まれたタグには nonce が付かず CSP が止めるため
- CSP に開けてあるのは `script-src` の `beacon.min.js` と `connect-src` の
  `cloudflareinsights.com` だけ。増減すると `app/backend/csp.test.ts` が落ちる
- サイトトークンは `app/lib/constants/web-analytics.ts` にある。HTML に載る公開値なので
  秘密ではない

### 見るのは Web Analytics の素の画面

数を見るのは Cloudflare ダッシュボードの Web Analytics そのもの。**チャートは組まない。**
`Path` で `/articles/` に絞り、`Exclude Bots` を付ければ、この計測を入れた目的 (どの記事が
読まれ、どこから来たか) は素の画面で足りる。Country / Host / Path / Referer / Device type /
Browser / OS / Navigation type で絞れる。

**Analytics Dashboards でチャートは組まない。** 素の画面で足りるものを二重に持つと、
片方だけ古びる。

例外は **Referer Path** で、これだけは素の画面に出ない (出るのは Referer Host まで)。
「どのページのリンクから来たか」まで要るときだけ GraphQL API を叩く。

**ここの数と、記事の閲覧数・人気順は別物。** 人気順は D1 側でサーバーが数えたもので
([ADR 0011](../../docs/adr/0011-reader-session-in-kv.md))、母数も除外の仕方も違う。
突き合わせても一致しない。
