# 0057. 経歴は年表にせず、`/about` の本文で語る

- Status: Proposed
- Date: 2026-12-17
- Deciders: @yantene

## Context / 背景

経歴はプロフィールのフロントマターの `history` に章ごとの出来事として持っている
([ADR 0044](0044-show-the-history-as-a-timeline-of-chapters.md))。

`/about` を百科事典の人物記事の形に作り直すと、本文に「来歴」の節ができた。生まれた
ところから今までを地の文で語る節で、年表の出来事と中身が重なる。年表を同じページに
置けば日付の列が「何者か」より先に来るので、年表は別のページに分けることになる。
そうすると、同じ経歴が `/about` の地の文と別ページの年表の 2 か所に、違う姿で書かれる。

## 検討した選択肢

- **案 A: 年表を別のページに分けて残す** — 来歴の節から年表のページへ送る。
  - Pros: 日付の付いた出来事を一覧で引ける。
  - Cons: 同じ経歴を地の文とフロントマターの 2 か所に書くことになり、どちらかが古びる。
    年表のページは来歴の節を読み終えた読み手にとって、同じ話の繰り返しになる。
- **案 B: 年表を出さず、経歴は本文の地の文で語る** — 来歴の節を、ほかの節と同じ
  地の文として出す。
  - Pros: 経歴を書く場所が `profile.md` の本文 1 か所になる。年表の表示と下層ページ、
    sitemap と構造化データの扱いが要らない。
  - Cons: 日付で引ける一覧は無くなる。

## 決定

**案 B。** 経歴は `/about` の本文 (`profile.md` の地の文) に書く。年表はどの画面にも
出さず、年表のページ (`/about/history`) も持たない。

- 来歴の節は、欧文の名前 (History) を添えたふつうの地の文の節として出す
- `history` は下層ページの slug として予約しない。`profile/history.md` を置けば、ほかの
  下層ページと同じく `/about/history` に出る
- フロントマターの `history` は省略できる欄のまま、読んで検証し D1 に保存する。
  **どの画面も読まない。** 書かなければ空の並びとして同期され、前に保存した行は消える
- 経歴を h-card にも JSON-LD にも出さない線引きは変わらない (ADR 0044)。本文で語る経歴も、
  `alumniOf` / `award` / `birthDate` / `worksFor` のような機械が読む形にはしない

## 帰結 / Consequences

- 良い面: 経歴を書く場所が 1 か所になる。`/about` の応答に経歴の行を載せなくなる。
- 悪い面・トレードオフ: フロントマターの `history` を同期し保存する経路 (パーサ・VO・
  `profile_history` の表・`findHistory`) は、読む画面が無いまま残っている。書いてある
  `history` に誤りがあると、画面に出ないのにプロフィールごとスキップされる。
- 検証方法:
  - `about.placement.test.tsx` が、来歴の節を地の文の節として出し、`/about/history` へ
    張らないことを固定する。
  - `seo.handler.test.ts` と `pages.handler.test.ts` が、経歴が保存されていても sitemap に
    `/about/history` を載せないことを見る。
  - `profile-refresh.service.test.ts` が、`history` の無い `profile.md` をスキップせずに
    同期し、前の経歴の行を消すことを見る。

## 参考 / More Information

- [ADR 0044](0044-show-the-history-as-a-timeline-of-chapters.md) — 経歴をフロントマターに持ち、機械に名乗らない (画面に出す段をここで置き換えた)
- [ADR 0045](0045-show-the-history-right-under-the-profile-card.md) — 経歴を名乗りの直下に畳んで出す (ここで置き換えた)
- [ADR 0041](0041-keep-the-profile-in-the-content-repository.md) — プロフィールをコンテンツリポジトリに置く
