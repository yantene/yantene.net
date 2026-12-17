# 0056. 作品は `/works` の 1 枚に載せ、名前から作品そのものへ送る

- Status: Proposed
- Date: 2026-12-17
- Deciders: @yantene

## Context / 背景

作品は `/works` の一覧と `/works/<slug>` の個別ページの 2 段で出ていた。一覧の札を押すと
個別ページに着き、そこからもう 1 回押してようやく作品そのもの (サービスやリポジトリ) に届く。
作品は数件で、個別ページに載るのも本文と書いた記事くらいしかない。読み手にとっては、
作品に届くまでの寄り道になっていた。

同じ作品が `/about` にも小さな札で並んでいて、`/works` と中身が重なっていた。

## 検討した選択肢

- **案 A: 個別ページを残し、一覧の札から外の在り処へも直接飛べるようにする**
  - Pros: 作品ごとの URL と構造化データ (`CreativeWork`) が残る
  - Cons: 札に行き先が 2 つでき、どちらが何かを読み手が見分けることになる。個別ページの薄さは変わらない
- **案 B: 個別ページを畳み、本文と記事を一覧の札に載せる**
  - Pros: 作品について読めるものが 1 枚にまとまり、名前を押せば作品そのものに着く
  - Cons: 作品ごとの URL が無くなる。一覧が長くなる

## 決定

案 B を採る。

- `/works` の札に、表紙・名前・概要・本文・使った技術・書いた記事・在り処を載せる。本文で
  「どんなときに使えるか」を 2 〜 3 文で書く (書き方はコンテンツリポジトリの `site.md`)
- 札の全体が外の在り処へ向かう。紹介文・記事・在り処のボタンは札の面より上に載せ、その中のリンクを押せるようにする
- `/works/<slug>` は `/works#<slug>` へ 308 で送る。行き先の `/works` は常に在るので、
  作品の有無は確かめない
- `/about` には作品を並べない。作品の置き場所は `/works` の 1 か所にする
- 書いた記事は、作品の札を描くたびに `forReaders` で引き直す ([ADR 0050](0050-show-works-with-screenshots-and-linked-articles.md) の決めはそのまま)

## 帰結 / Consequences

- 良い面: 作品まで 1 回で届く。作品の説明は 1 か所にしか無い
- 悪い面: `CreativeWork` の構造化データと、sitemap の作品ごとの URL が無くなる。
  スクリーンショットは 1 枚目しか出ない
- 検証: `legacy-redirects.handler.test.ts` が `/works/<slug>` の転送を、
  `about.placement.test.tsx` が `/about` に作品を並べないことを、`seo.handler.test.ts` が
  sitemap に作品ごとの URL を出さないことを見張る

## 参考 / More Information

- [ADR 0042](0042-keep-works-as-their-own-content-kind.md) — 作品という種別
- [ADR 0050](0050-show-works-with-screenshots-and-linked-articles.md) — スクリーンショットと関連記事
