# Architecture Decision Records (ADR)

このプロジェクトのアーキテクチャ的に重要な決定の記録。
導入の背景と運用ルールは [0001](0001-record-architecture-decisions.md) と
[.claude/rules/adr.md](../../.claude/rules/adr.md) を参照。

ADR は「いま、この設計がどうなっていて、なぜそうなのか」を書く。廃案になった選択肢の
変遷や、まだ実装されていない将来計画は書かない。

新しい ADR は [template.md](template.md) をコピーして作成する
(ファイル名は `NNNN-kebab-title.md`、連番は既存の最大 +1)。

## 一覧

| #                                                                              | タイトル                                                                              | Status     |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ---------- |
| [0001](0001-record-architecture-decisions.md)                                  | アーキテクチャ決定を ADR として記録する                                               | Accepted   |
| [0002](0002-value-objects-at-repository-boundaries.md)                         | リポジトリ境界では Value Object / ブランド型で受け渡す                                | Accepted   |
| [0003](0003-clean-architecture-and-cqrs.md)                                    | Clean Architecture (DIP) と CQRS を採用する                                           | Accepted   |
| [0004](0004-github-as-content-source-of-truth.md)                              | コンテンツリポジトリを GitHub に置き、D1 / R2 をキャッシュにする                      | Deprecated |
| [0005](0005-mdast-over-html-rendering.md)                                      | Markdown を HTML ではなく MDAST でフロントエンドに渡す                                | Accepted   |
| [0006](0006-react-router-framework-mode.md)                                    | ページ描画は React Router のフレームワークモードに任せる                              | Accepted   |
| [0007](0007-strict-csp-outside-development.md)                                 | CSP は development でのみ外し、script-src は厳格・style-src は緩める                  | Accepted   |
| [0008](0008-interactive-day-clock-via-web-animations-api.md)                   | 時間の表現を Web Animations API で操作可能にする                                      | Accepted   |
| [0009](0009-serve-note-source-markdown-verbatim.md)                            | ノートの原文 Markdown を R2 から verbatim で配信する                                  | Accepted   |
| [0010](0010-hand-written-service-worker-without-precache.md)                   | Service Worker を手書きし、先回りして蓄えない                                         | Accepted   |
| [0011](0011-reader-session-in-kv.md)                                           | 読み手のセッションを KV に置き、同じ日の読み直しを数えない                            | Accepted   |
| [0012](0012-emoji-reactions-with-twemoji.md)                                   | リアクションは一人 1 つに限り、Twemoji はその UI にだけ当てる                         | Accepted   |
| [0013](0013-math-as-mathml-at-refresh-time.md)                                 | 数式は refresh 時に Temml で MathML へ組み、MDAST に埋めて配る                        | Accepted   |
| [0014](0014-link-cards-from-ogp-only.md)                                       | リンクカードは OGP だけを見て、取れなければ素のリンクに落とす                         | Accepted   |
| [0012](0012-emoji-reactions-with-twemoji.md)                                   | リアクションは一人 1 つに限り、Twemoji はその UI にだけ当てる                         | Accepted   |
| [0016](0016-receive-webmentions-in-house.md)                                   | Webmention の受信を自前で実装し、検証は非同期に回す                                   | Accepted   |
| [0017](0017-webfonts-from-google-fonts.md)                                     | 本文と数式の字を Google Fonts から読み、CSP を 2 ホストに開く                         | Accepted   |
| [0013](0013-math-as-mathml-at-refresh-time.md)                                 | 数式は refresh 時に Temml で MathML へ組み、MDAST に埋めて配る                        | Accepted   |
| [0007](0007-strict-csp-outside-development.md)                                 | CSP は development でのみ外し、script-src は厳格・style-src は緩める                  | Accepted   |
| [0020](0020-negotiate-note-source-markdown-on-accept.md)                       | `/notes/<slug>` は Accept を見て原文 Markdown を返す                                  | Accepted   |
| [0021](0021-measure-reading-with-web-analytics-beacon.md)                      | 閲覧は Web Analytics のビーコンで数え、script-src を 1 つ開く                         | Accepted   |
| [0022](0022-bake-midi-into-opus-and-serve-audio-assets.md)                     | 曲は refresh 前に Opus へ焼いて配り、MIDI は原本として添える                          | Accepted   |
| [0023](0023-render-mermaid-in-the-browser.md)                                  | Mermaid の図はブラウザで組み、本体は遅延して読む                                      | Accepted   |
| [0024](0024-clock-origin-from-real-time-at-ssr.md)                             | 時計の開き位置を SSR で決め、JST の実時刻と実際の月齢から始める                       | Accepted   |
| [0014](0014-link-cards-from-ogp-only.md)                                       | リンクカードの絵の取り逃しを別の状態として持ち、短い期限で取り直す                    | Accepted   |
| [0014](0014-link-cards-from-ogp-only.md)                                       | リンクカードは短い不調の間だけ前回の中身で持ちこたえる                                | Accepted   |
| [0028](0028-relate-notes-by-embedding-similarity.md)                           | 関連ノートを、refresh 時に作るベクトルの近さで並べる                                  | Accepted   |
| [0029](0029-retire-tags.md)                                                    | タグをやめ、分類は `article` の 1 つに畳む                                            | Accepted   |
| [0030](0030-switch-embedding-model-to-qwen3.md)                                | 関連ノートの埋め込みモデルを qwen3-embedding-0.6b に替える                            | Accepted   |
| [0031](0031-raise-embedding-input-limit-to-10000.md)                           | 埋め込みの入力の上限を 8,000 字から 10,000 字に上げる                                 | Accepted   |
| [0032](0032-call-long-form-posts-articles.md)                                  | 長文の投稿を article と呼び、`/articles/<slug>` で配る                                | Accepted   |
| [0033](0033-rename-note-to-article-in-storage-and-code.md)                     | 長文の記事を指す `note` を、保存とコードの名前からも無くす                            | Accepted   |
| [0034](0034-artifacts-as-content-source-of-truth.md)                           | コンテンツリポジトリを Cloudflare Artifacts に置き、REST API で読む                   | Accepted   |
| [0035](0035-refresh-on-push-through-a-queue.md)                                | コンテンツリポジトリへの push は Queue で受け、同期を直列に走らせる                   | Accepted   |
| [0036](0036-authenticate-admin-with-passkey.md)                                | 管理者を passkey で認証し、セッションを KV に置く                                     | Deprecated |
| [0037](0037-switch-locale-through-a-cookie-and-a-server-endpoint.md)           | 表示する言語は cookie に預け、切り替えはサーバーの受け口で行う                        | Accepted   |
| [0038](0038-split-feeds-by-content-kind.md)                                    | フィードを種別ごとに分け、`/feed/` の下に並べる                                       | Accepted   |
| [0039](0039-sign-in-with-a-magic-link.md)                                      | ログインはメールのマジックリンクで行い、トークンは POST でしか使わない                | Accepted   |
| [0040](0040-article-status-and-reader-facing-repository.md)                    | 記事の status を全部同期し、読み取り口を読み手向けと管理者向けに分ける                | Accepted   |
| [0041](0041-keep-the-profile-in-the-content-repository.md)                     | プロフィールをコンテンツリポジトリに置き、記事と同じ経路で同期する                    | Accepted   |
| [0042](0042-keep-works-as-their-own-content-kind.md)                           | 作ったものを独立した種別として持ち、`/works` で配る                                   | Accepted   |
| [0043](0043-show-social-marks-as-each-brand-requires.md)                       | 出ていく先の絵は黒 1 色で、不透明な台の上に出す                                       | Accepted   |
| [0044](0044-show-the-history-as-a-timeline-of-chapters.md)                     | 経歴を章で束ねた年表として `/about` の末尾に出す                                      | Accepted   |
| [0045](0045-show-the-history-right-under-the-profile-card.md)                  | 経歴を `/about` の名乗りの直下に、章ごとに畳んで出す                                  | Deprecated |
| [0046](0046-serve-motion-as-vp9-webm.md)                                       | 動きのあるものは VP9 の WebM 1 本で配り、自動再生しない                               | Accepted   |
| [0047](0047-read-the-working-tree-in-development.md)                           | 手元では作業ツリーを Vite の dev サーバー越しに読む                                   | Accepted   |
| [0048](0048-identify-the-author-and-the-site-in-structured-data.md)            | 書き手とサイトに `@id` を付け、どのページの構造化データからも指す                     | Accepted   |
| [0049](0049-preview-links-on-demand-and-position-them-in-css.md)               | 本文のリンクのプレビューは触ったときに取り、位置は CSS で決める                       | Accepted   |
| [0050](0050-show-works-with-screenshots-and-linked-articles.md)                | 作品にスクリーンショットと関連記事を持たせ、記事は描画のたびに引き直す                | Accepted   |
| [0051](0051-keep-reactions-and-views-per-content-kind.md)                      | リアクションと閲覧数を、種別と id の対で指す表に持つ                                  | Accepted   |
| [0052](0052-show-share-marks-in-each-brands-required-color.md)                 | 共有先の印は、黒を許す社は黒、許さない社は正式な色で出す                              | Accepted   |
| [0053](0053-configure-and-deploy-with-the-cf-cli.md)                           | 設定とデプロイは cf CLI と cloudflare.config.ts で行い、mode の名前を環境の名前にする | Accepted   |
| [0054](0054-preview-pull-requests-with-worker-previews.md)                     | PR は Worker Previews で確かめ、BASIC 認証をかける環境は設定が決める                  | Accepted   |
| [0055](0055-keep-the-design-system-in-the-repository-and-opt-pages-into-it.md) | デザインシステムをリポジトリに置き、ページが選ぶ面にする                              | Proposed   |
| [0056](0056-show-works-on-one-page-and-link-straight-to-them.md)               | 作品は `/works` の 1 枚に載せ、名前から作品そのものへ送る                             | Proposed   |
| [0057](0057-tell-the-history-in-the-about-prose.md)                            | 経歴は年表にせず、`/about` の本文で語る                                               | Proposed   |
| [0058](0058-build-slides-on-the-article-pipeline-with-semantic-markup.md)      | スライドは記事と同じ経路の上に自前で組み、原文には意味だけを書かせる                  | Accepted   |

## 統合した番号

同じ主題の ADR が複数に割れたとき、読む側が 1 つのことを知るのに何本も辿らされないよう
統合した。**番号は振り直さない。** リポジトリの外 (コミットメッセージ・マージ済み PR・
Issue) に残る参照が行き先を失うためで、欠番はここで拾う。

| 旧   | 統合先                                         | 主題         |
| ---- | ---------------------------------------------- | ------------ |
| 0015 | [0012](0012-emoji-reactions-with-twemoji.md)   | Twemoji      |
| 0018 | [0013](0013-math-as-mathml-at-refresh-time.md) | 数式         |
| 0019 | [0007](0007-strict-csp-outside-development.md) | CSP          |
| 0025 | [0014](0014-link-cards-from-ogp-only.md)       | リンクカード |
| 0026 | [0014](0014-link-cards-from-ogp-only.md)       | リンクカード |

`scripts/check-adr.mjs` がこの表を読み、消えた番号を指す参照が残っていないかを検査する。
