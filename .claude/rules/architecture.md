# アーキテクチャ方針

## 設計思想

このプロジェクトの設計は以下の原則から導かれる。後述の個別規約は、これらを具体化したもの。
規約に迷ったとき・新しい判断をするときは、まずこの原則に立ち返る。

- **依存性逆転を最優先する (Clean Architecture)** — domain を中心に据え、依存は常に内側
  (domain) へ向ける。ビジネスロジックはインフラ技術 (D1 / R2 / Cloudflare 等) を知らない。
  ドメインがインターフェースを定義し、infra/ が実装する。
- **拡張は注入で開く (DI / OCP)** — 具象クラスを生成するのは Composition Root
  (handlers/, `index.ts`) だけ。利用側はインターフェースを注入で受け取る。振る舞いの
  差し替え・追加は「既存コードの修正」ではなく「注入点での差し替え」で行う
  (例: コンテンツリポジトリを移すときは `resolveContentStore(env)` が返す `IContentStore` の
  実装を差し替えるだけで、domain / services / handlers は変えない)。
- **不正な状態を型で表現不能にする** — 制約は実行時チェックだけに頼らず型で表す。VO は
  factory でのみ生成 (バリデーション込み) し immutable、ドメインエラーは typed class、
  エンティティの永続化状態は `IPersisted` / `IUnpersisted` でコンパイル時に区別する。
- **静かに劣化させない (fail-loud)** — 設定不備や想定外は、それらしく動き続けるのではなく
  明示的に失敗させる。「設定があれば有効・無ければ無言でスルー」のような存在ベースの
  フォールバックで安全機構を回避しない。
- **安全側の既定値を崩さない (secure by default)** — BASIC 認証・enumeration 対策・
  secure headers・RFC 9457 Problem Details といった既定の防御を、利便性のために緩めたり
  外したりしない。
- **意図を名前と記録に残す** — マイグレーション・ADR・ページファイル名は意図を表す名前にする。
  恒常的な規範は rules/ に、いまの設計とその理由は ADR に残す。
- **小さく・純粋に・宣言的に** — 単一責任、副作用のない純粋関数、非破壊操作、ガード節、TDD を
  コードレベルの既定とする。

## ディレクトリ構造

### トップレベル

```
app/           # アプリケーション本体 (backend / frontend / 共通 lib)
docs/
└── adr/       # Architecture Decision Records (設計判断の記録。詳細は adr.md)
migrations/    # Drizzle 生成のマイグレーション (NNNN_intent.sql) + meta/
public/        # 静的アセット (icons / manifest など。ビルドを介さず配信)
vite/          # dev サーバーだけに足す口 (手元の作業ツリーを Worker に渡す。ADR 0047)
scripts/       # 運用スクリプト (release.sh / validate-migrations.mjs / d1/ ヘルパー)
.claude/
└── rules/     # プロジェクト規約 (CLAUDE.md が @ で読み込む。本ファイルもここ)
.github/       # CI/CD ワークフロー・composite action (詳細は ci-cd.md)
cloudflare.config.ts # Cloudflare Workers 設定 (entrypoint は workers/app.ts。環境は mode で選ぶ)
```

### app/ 詳細

```
app/
├── backend/                    # Hono バックエンド
│   ├── domain/                 # ドメイン層（インフラ非依存）
│   │   ├── shared/             # 共通基底インターフェース・VO (IValueObject, ILogger 等)
│   │   ├── article/            # Article 集約 (entity, VO, CQRS repo interface, errors)
│   │   ├── content-view/       # 閲覧数と人気ランキング (種別をまたぐ。ADR 0051)
│   │   ├── content-reaction/   # リアクション (種別をまたぐ。ADR 0051)
│   │   ├── session/            # 読み手のセッション (ADR 0011)
│   │   └── content/            # コンテンツリポジトリのポート (IContentStore)
│   ├── infra/                  # インフラ層（domain のインターフェースを実装）
│   │   ├── d1/                 # D1 (SQLite) 実装
│   │   │   ├── schema/         # Drizzle テーブル定義
│   │   │   ├── repositories/   # CQRS リポジトリ実装 + テスト
│   │   │   ├── temporal.ts     # Temporal.Instant ↔ D1 integer 変換
│   │   │   └── test-helper.ts  # テスト用 D1 ヘルパー
│   │   ├── r2/                 # R2 実装 (原文 / MDAST / 画像のキャッシュ)
│   │   ├── kv/                 # KV 実装 (読み手のセッション)
│   │   ├── artifacts/          # コンテンツリポジトリ (Cloudflare Artifacts) の実装 (ADR 0034)
│   │   ├── local/              # 手元の作業ツリーを読む実装 (development。ADR 0047)
│   │   └── console/            # ConsoleLogger (ILogger 実装)
│   ├── handlers/               # HTTP ハンドラ層（Composition Root）
│   │   ├── articles/           # 記事の API ルータ + ページ用ローダ (loadXxxPage)
│   │   ├── session-cookie.ts   # セッション識別子を運ぶ cookie の読み書き
│   │   ├── feed.handler.ts     # Atom フィード
│   │   ├── og.handler.ts       # OG 画像
│   │   └── seo.handler.ts      # sitemap.xml / robots.txt
│   ├── middleware/             # BASIC 認証ミドルウェア
│   ├── services/               # アプリケーションサービス層
│   ├── test-app.ts             # テスト用の Hono アプリ生成 (ページ委譲はダミー)
│   └── index.ts                # getApp(handler): Hono を組み立てて返す
├── frontend/                   # React Router v8 アプリケーション (appDirectory)
│   ├── routes/                 # ページルート (loader / meta / component を同居)
│   ├── routes.ts               # ルート定義 (RouteConfig)
│   ├── root.tsx                # HTML シェル + 既定 meta + ErrorBoundary
│   ├── layouts/                # 共通レイアウト (kebab-case)
│   ├── components/             # 再利用 UI コンポーネント (kebab-case)
│   ├── lib/                    # フロント専用ヘルパ (page-meta / nonce-context)
│   ├── entry.client.tsx        # クライアントエントリ (HydratedRouter)
│   ├── entry.server.tsx        # SSR エントリ (ServerRouter + renderToReadableStream)
│   └── app.css                 # Tailwind + daisyUI エントリ
└── lib/                        # フロントエンド・バックエンド共通ユーティリティ
    ├── i18n/                   # ロケール定義・翻訳リソース・初期化・resolve-locale
    │   └── locales/            # 言語別翻訳リソース
    └── constants/

workers/
└── app.ts                      # Worker エントリ (Hono → React Router へ委譲)
```

Cloudflare Worker のエントリポイントは `workers/app.ts`。`getApp()` で組み立てた Hono の
`fetch` を default export し、`cloudflare.config.ts` の `entrypoint` に指定する。

### 配置ルール

新しいファイルは「どのレイヤーの責務か」で置き場所を決める（依存方向は後述の依存ルールに従う）。

- **ドメインのインターフェース・エンティティ・VO** → `backend/domain/<集約名>/`。
  技術名 (D1 / R2 / Cloudflare) を持ち込まない。
- **インフラ実装** → `backend/infra/<技術>/`。domain のインターフェースを実装する。
- **HTTP ハンドラ (Composition Root)** → `backend/handlers/`。具象の生成・注入はここだけ。
  リソースが増えたら `handlers/<resource>/` でサブディレクトリ化する（例: `articles/`）。
- **横断的な前処理** → `backend/middleware/`。
- **複数ハンドラで共有するユースケース** → `backend/services/`（必要になった時点で作成）。
- **画面** → `frontend/routes/`。`routes.ts` に登録し、ファイル名は kebab-case
  (動的セグメントは `articles.$slug.tsx` のようにドット区切り)。
- **ページのデータ取得** → `backend/handlers/**` に `loadXxxPage(env, ...)` として置き、
  ルートの loader から呼ぶ。infra の生成・注入はここ (Composition Root) が担う。
- **再利用 UI** → `frontend/components/`（必要になった時点で作成）。コンポーネントには必ず
  同ディレクトリに `*.stories.tsx` を用意する（CI の `check-stories` ジョブが `scripts/check-stories.mjs`
  で強制する）。
- **フロント・バック両用のユーティリティ** → `app/lib/`。
- **マイグレーション** → `migrations/`。命名は commands.md の規約 (`NNNN_intent`) に従う。
- **設計判断の記録** → `docs/adr/`。命名・運用は adr.md に従う。
- **プロジェクト規約** → `.claude/rules/`。追加したら CLAUDE.md に `@` で登録する。

## Hono と React Router の分担 (ADR 0006)

1. ブラウザのリクエストは `workers/app.ts` → `getApp()` の Hono に入る
2. Hono が先に応答するのは横断的関心事とページ以外のエンドポイント:
   secure headers / BASIC 認証 / JSON API (`/api/**`) / フィード・OG 画像・sitemap /
   記事の原文 Markdown (`/articles/<slug>.md` と、`Accept` が `text/markdown` を名指しした
   ときの `/articles/<slug>`。ADR 0020) / Webmention の受け口 (`POST /webmention`) /
   過去の URL のリダイレクト (`legacy-redirects.handler.ts`) /
   末尾にスラッシュの付いた URL の付け替え (`middleware/trailing-slash.ts`。`/articles/` を
   `/articles` へ 308 で送り、1 つのページに URL を 2 つ持たせない)
3. どれにも当たらないリクエストは末尾の `app.all("*")` が React Router へ委譲する
4. React Router がルートを解決し、loader が `context.get(cloudflareContext).env` から
   `backend/handlers` のローダを呼んでデータを揃える
5. `entry.server.tsx` が SSR し、クライアントで `HydratedRouter` が hydrate する
6. 後続のページ遷移は `<Link>` により loader だけを叩く

守ること。

- ページ内アンカー (目次など) は `react-router` の `Link` を使う。素の `<a href="#...">`
  だと `<ScrollRestoration>` がブラウザのハッシュジャンプを打ち消してスクロールしない。
- CSP nonce は `secureHeadersNonce` → `AppLoadContext.nonce` → `NonceContext` の順で運ぶ。
  `<Scripts>` / `<ScrollRestoration>` には必ず nonce を渡す (ADR 0007)。
- OGP・JSON-LD は `frontend/lib/page-meta.ts` の `buildPageMeta` 経由で組み立てる。
  React Router の meta は最も深いルートのものだけが採用され親とマージされないため、
  各ページが一式を出す必要がある。

## レイヤー間の依存ルール (DIP / Clean Architecture)

```
依存の方向 →

  domain/  ←  services/  ←  handlers/ / middleware/
                                ↑
                             infra/
```

| レイヤー                     | 許可する依存先                           | 禁止する依存先                            |
| ---------------------------- | ---------------------------------------- | ----------------------------------------- |
| domain/                      | domain 内のみ                            | infra/, services/, handlers/, middleware/ |
| services/                    | domain/ のインターフェース・エンティティ | infra/ の具象クラス、handlers/            |
| infra/                       | domain/ のインターフェース               | services/, handlers/, middleware/         |
| handlers/ (Composition Root) | domain/, services/, infra/, frontend/    | -                                         |
| middleware/                  | domain/, infra/                          | services/, handlers/                      |

Composition Root (handlers/, `app/backend/index.ts`) のみが infra の具象クラスを
インスタンス化し、services に注入する。ページ用のデータ (loader が返す DTO) を
組み立てるのも handlers/ の責務で、ルートの loader はそれを呼ぶだけに留める。

## ドメイン層 (app/backend/domain/)

ドメイン層はインフラ技術に依存してはならない。

- クラス名・インターフェース名に D1, R2, Cloudflare 等の技術名を使用禁止
- ドメインがインターフェースを定義し、infra/ が実装する (依存性逆転の原則)

## CQRS リポジトリパターン

リポジトリは Command (書き込み) と Query (読み取り) に必ず分割する。

| 種別     | ドメイン層                          | インフラ層                             |
| -------- | ----------------------------------- | -------------------------------------- |
| 書き込み | `*.command-repository.interface.ts` | `repositories/*.command-repository.ts` |
| 読み取り | `*.query-repository.interface.ts`   | `repositories/*.query-repository.ts`   |

## Value Object パターン

ファイル命名: `*.vo.ts`

- private コンストラクタ + static factory メソッド (バリデーション込み)
- immutable (readonly プロパティ)
- `equals()` / `toJSON()` を実装

## エンティティ永続化状態パターン (必要に応じて採用)

複数の永続化フェーズ (新規作成・DB 復元) を持つエンティティでは、
`IPersisted` / `IUnpersisted` ジェネリクスで DB 保存状態をコンパイル時に区別する。

```typescript
Foo.create(params): Foo<IUnpersisted>       // 新規 (未保存)
Foo.reconstruct(params): Foo<IPersisted>     // DB から復元済み
```

`Counter` のような単純な集約 (常に DB 由来で create / unpersisted を持たない) では
`reconstruct` のみで十分。

## エラーハンドリング

- ドメインエラーは `Error` を継承した typed class として定義する (domain/\*/errors.ts)
- HTTP ステータスへのマッピングは handler 層のみで行う
- ドメイン・サービス層に HTTP の概念を持ち込まない
- API エラーレスポンスは RFC 9457 Problem Details 形式に準拠する
- ページで「見つからない」を表す場合は throw せず、loader が `data(payload, { status: 404 })`
  で状態を返し、コンポーネントが not-found 表示を描画する (root の ErrorBoundary に落とさない)

## コーディング原則

- 関数型: 非破壊操作のみ。`toSorted()`, `toReversed()`, `toSpliced()`, `with()` を使用
- 純粋関数: 副作用なし。同じ入力には常に同じ出力
- 宣言的スタイル: `map()`, `filter()`, `reduce()`, `flatMap()` を優先
- 不変性: `readonly`, `as const`
- ガード節: ネストした `if` より早期 `return`
- 単一責任: 1 関数・1 クラスは 1 つのこと。関数は 20 行以内を目安に
- Boolean フラグパラメータ禁止: `upsert(data, true)` ではなく `upsert(data, { preserve: true })`
  または関数を分離する
- TDD: Red → Green → Refactor

## inline style を使わない (CSP)

> ⚠️ **これは規約であって、機械は止めない。** `style-src` には数式のため
> `'unsafe-inline'` を置いてあり (ADR 0007)、ブラウザは inline style を無視しない。
> lint も止めない (ADR 0027 で Oxlint に移り、`react/forbid-dom-props` は落とした)。
> それでも自前のコードでは書かない方針を続ける (下記)。守るのは人であって道具ではない。
> `script-src` は厳格なままなので、inline script は引き続き nonce が要る。

CSP が止めなくなっても、自前のコードで連続値を `style` 属性に流す書き方は避ける。

- 見た目の可変軸は**静的な CSS のクラスの段階**として持つ (連続値は使えない)
- コンポーネント CSS は `app.css` に `@import` で束ねる
- 自前で出す inline `<script>` には `c.get("secureHeadersNonce")` の nonce を付ける
- **`style` を弾く仕組みは無い。** 過去は ESLint (`react/forbid-dom-props`) が担っていたが、
  Oxlint に同等のルールが無く、1 ルールのために ESLint 一式を残す額と釣り合わないと
  判断して落とした (ADR 0027)。書けてしまうので、書かないことで守る

### CSP は development では付かない (ADR 0007)

Vite の dev サーバーは HMR で CSS を inline `<style>` として注入するため、
`style-src 'self'` 下では CSS が丸ごと落ちて見た目の確認ができない。そのため
**`APP_ENV === "development"` のときだけ CSP を付けない**。staging / production
(および想定外の `APP_ENV`) では必ず付く。`app/backend/csp.test.ts` がこれを固定している。

つまり **dev では CSP 違反に気づけない**。次を守ること。

- **inline style / inline script / 外部リソースの追加など CSP に関わる変更をしたら、
  `pnpm run preview:staging` で必ず確認する** (dev で動いても本番で落ちる)
- **`pnpm run preview` では確認できない。** こちらは `--mode development` の
  ビルドなので `APP_ENV=development` になり、CSP が付かない
- Storybook にも CSP は無いので、CSP の確認には使えない

```bash
pnpm run preview:staging   # --mode staging でビルドして CSP 有効な状態を再現する
```

staging の設定なので BASIC 認証がかかる。`.dev.vars` に `BASIC_AUTH_USER` /
`BASIC_AUTH_PASS` を置いておくこと (無いと全リクエストが 500 になる)。

確認の目安。CSP ヘッダーの `nonce-...` と、HTML の `<script nonce="...">` が
同一リクエスト内で一致していること。付けそこねた inline script / style はここで落ちる。

### dev だけで出るコンソールエラー (本番では出ない)

`A tree hydrated but some attributes ... didn't match` — React Router の dev 専用
critical CSS (`data-react-router-critical-css`) が `nonce=""` の `<link>` を出す一方、
クライアント側の context には nonce が入らないため。本番の HTML にはこの `<link>`
自体が存在しないので発生しない。**本番ビルドで再現しなければ追わなくてよい。**

判断の経緯は [ADR 0007](../../docs/adr/0007-strict-csp-outside-development.md) を参照。

## モジュールスコープで時刻を読まない (Workers)

Cloudflare Workers は I/O の外 — つまりモジュールのトップレベル評価時 — の時刻を
Unix epoch 0 に固定する。そこで求めた「いまの時刻」は本番でだけ 1970 年になり、
ローカルの `pnpm dev` (workerd) では再現しない。

過去にフッターの著作権表示がこれで全ページ `© 1970` になり、hydration で
クライアントが差し替えることで React error #418 (text mismatch) まで出していた ([#156](https://github.com/yantene/yantene.net/issues/156))。

- 時刻は loader・ハンドラ・関数の中 (呼ばれたときに走る場所) で読む
- SSR とクライアントの両方で使う値は、サーバーが決めた値を loader 経由で描画へ渡す。
  それぞれが描画時に時計を読むと、年末年始のように UTC と閲覧者のローカル時刻で
  結果が食い違う瞬間に hydration mismatch が残る
- `app/module-scope-clock.test.ts` が app / workers のソース全体を見張っている

## URL 命名規則

URL パスセグメントとクエリパラメータは kebab-case で統一する。

```
✅ /api/v1/articles?per-page=20&sort-by=date
❌ /api/v1/articles?per_page=20&sortBy=date
```

## パスエイリアス

```typescript
import { Foo } from "~/frontend/components/Foo"; // app/ 以下を ~ で参照
```
