/*
 * 置き方の見本。**1 ページに 1 つずつ、どの Markdown がどの姿になるかを並べてある。**
 *
 * Storybook のカタログとテストが同じものを使う。置き方や形を足したら、ここにも足す
 * (`deck.test.ts` が、すべての形がここに 1 度は出ることを確かめている)。
 */
export interface LayoutSample {
  /** 何を見せるページか。 */
  readonly name: string;
  readonly markdown: string;
}

const LANDSCAPE = "/slide-samples/landscape.svg";
const PORTRAIT = "/slide-samples/portrait.svg";

export const LAYOUT_SAMPLES: readonly LayoutSample[] = [
  { name: "一言", markdown: "## いけそう" },
  {
    name: "一言と補足",
    markdown: "## 作れる。では、何を作る？\n\n**機能案があっても、作る根拠がない**",
  },
  {
    name: "箇条書き",
    markdown:
      "## 今日話すこと\n\n- 個人サイトを Workers の上に作り直した\n- コンテンツは **Git に push** するだけ\n  - 管理画面は作らない\n- スライドも同じ仕組みに載せた",
  },
  {
    name: "自己紹介",
    markdown: `## 自己紹介\n\n![似顔絵](${PORTRAIT})\n\n- **名前** 吉田 周平\n- **ふだん** Web アプリケーションの開発\n- **好きなもの** 天体と細部`,
  },
  {
    name: "カード 3 枚",
    markdown:
      "## 置き場所は 3 つ\n\n**役割で分ける**\n\n- **D1** 題や公開日などのメタデータ\n- **R2** 本文と画像の写し\n- **KV** 読み手のセッション",
  },
  {
    name: "カード 4 枚",
    markdown:
      "## プロダクトに潜む 4 つのリスク\n\n- **使いやすさ** 意図したとおりに使えるか\n- **価値** 使い手が選び、使うか\n- **事業成立性** 提供を続けられるか\n- **実現可能性** 現実的な技術と費用で作れるか\n\n**「作れるか」だけでは成功は決まらない**",
  },
  {
    name: "画像つきのカード",
    markdown: `## 現地の様子\n\n- **初日** 会場に入るまで 1 時間並んだ\n\n  ![会場](${LANDSCAPE})\n\n- **中日** ワークショップを 3 つはしごした\n\n  ![ワークショップ](${LANDSCAPE})\n\n- **最終日** 打ち上げで登壇者と話せた\n\n  ![打ち上げ](${LANDSCAPE})`,
  },
  {
    name: "2 列の比較",
    markdown:
      "## 聞きたいのは、意見よりも過去の行動\n\n- **自動保存、使いますか？**\n  - 機能を先に見せている\n  - 未来を予想させている\n- **最後にどう保存しましたか？**\n  - 具体的な場面を聞ける\n  - 実際の行動がわかる\n\n**未来の予想は、行動の根拠になりにくい**",
  },
  {
    name: "3 列の比較",
    markdown:
      "## どれを使うか\n\n- **Spark**\n  - 大きなバッチ処理\n  - これまでどおり\n- **Trino**\n  - 本番の SQL 分析\n  - まだこちらが主役\n- **DuckDB**\n  - 手元と日常の分析\n  - 小さく速く",
  },
  {
    name: "行",
    markdown:
      "## 現場で起きていること\n\n1. **責務の境界が崩れる**\n   - 1 か所にまとめるべき処理が分散する\n   - 微妙に挙動の異なる実装が散らばる\n2. **変更に全体を見渡す必要が生じる**\n   - 挙動の違いに意味があるのか\n3. **分割して考えられなくなる**\n   - 開発を進めるほど、一度に考えることが増える",
  },
  {
    name: "流れ",
    markdown:
      "## push してから載るまで\n\n1. **push** 記事を書いて送る\n2. **Queue** 合図を受けて順に並べる\n3. **Worker** 変わった記事だけ読む\n4. **D1 / R2** 読み手に届く\n\n> [!NOTE]\n> 同期は同時に 2 つ走らない",
  },
  {
    name: "年表",
    markdown:
      "## DuckDB はどこから来たのか\n\n- **2019** 研究所で開発が始まる\n- **2021** 財団がコードの管理を引き継ぐ\n- **2024年6月** 1.0 を出す\n- **2026年12月** 分析基盤に組み込まれる",
  },
  {
    name: "長い年表",
    markdown:
      "## 当日の流れ\n\n- **18:30** 開場\n- **19:00** 開会の挨拶\n- **19:10** LT 前半 (5 本)\n- **19:50** 休憩\n- **20:00** LT 後半 (5 本)\n- **20:40** 懇親会",
  },
  {
    name: "大きな数字",
    markdown:
      "## 手元で測った\n\n- **2.37 秒** 600 万行の生成\n- **1.857 秒** 列ごとの最小・最大・件数\n- **約 270 億** 集計した行の数\n\n**手元の PC で足りる**",
  },
  {
    name: "2 つの大きな数字",
    markdown: "## 移行の成果\n\n- **-75%** 別のアプリでの遅延\n- **1% → 9%** キャッシュに乗る割合",
  },
  {
    name: "図",
    markdown: `## 全体像\n\n![構成図](${LANDSCAPE} "Hono が受け、React Router が描く")`,
  },
  {
    name: "横長の図と箇条書き",
    markdown: `## 入口は 1 つ\n\n![構成図](${LANDSCAPE})\n\n- Hono が API を受ける\n- React Router が描く`,
  },
  {
    name: "縦長の図と箇条書き",
    markdown: `## 狭い画面\n\n![スマートフォンの画面](${PORTRAIT})\n\n- 帯にはロゴと検索だけを残す\n- 残りはドロワーに畳む\n- JavaScript が無くても開く`,
  },
  {
    name: "画像 2 枚",
    markdown: `## 直す前と直した後\n\n![直す前](${LANDSCAPE} "前")\n\n![直した後](${LANDSCAPE} "後")`,
  },
  {
    name: "画像 6 枚",
    markdown: `## 会場\n\n${Array.from({ length: 6 }, (_, index) => `![会場 ${String(index + 1)}](${LANDSCAPE})`).join("\n\n")}`,
  },
  {
    name: "枠いっぱいの画像",
    markdown: `## ![夜の街](${LANDSCAPE})\n\n**夜空を、見に行こう**`,
  },
  {
    name: "コード",
    markdown:
      '## `typeof` 演算子\n\n- 値の型を、実行時に文字列で返す\n\n```js\nconst str = "hello world";\nconsole.log(typeof str); // "string"\nconsole.log(typeof 10); // "number"\nconsole.log(typeof null); // "object"\n```',
  },
  {
    name: "コードの対比",
    markdown:
      "## `then` から `await` へ\n\n```js\nfunction load(id) {\n  return fetch(url(id))\n    .then((res) => res.json())\n    .then((user) => user.name);\n}\n```\n\n```js\nasync function load(id) {\n  const res = await fetch(url(id));\n  const user = await res.json();\n  return user.name;\n}\n```\n\n**上から順に読める**",
  },
  {
    name: "表",
    markdown:
      "## 乗り換える前に知っておきたい違い\n\n| 項目 | v3 | DuckDB エンジン |\n| --- | --- | --- |\n| 課金 | スキャン量 | DPU 時間 |\n| 表の作成 | `CREATE EXTERNAL TABLE` | `CREATE TABLE` |\n| Delta Lake | 使える | 読めない |\n\n**両方で同じクエリを流して、結果を突き合わせる**",
  },
  {
    name: "引用と、誰の言葉か",
    markdown: "## 拠り所\n\n> 依存は、常に内側へ向ける。\n>\n> — Robert C. Martin",
  },
  {
    name: "文の並び",
    markdown:
      "## スライドは話を支える道具\n\n- 聞いてほしいのは、自分の話。\n- スライドは、読ませずに見せる。\n- 1 枚に 1 つのことだけを置く。",
  },
  {
    name: "会話",
    markdown:
      "## きっかけは雑談だった\n\n1. **上司**「採用、うまくいかないね」\n2. **自分**「そもそも知られていないですしね」\n3. **上司**「どうしようか」\n4. **自分**「まずブログを書いてみます」",
  },
  {
    name: "注意書きだけ",
    markdown: "## はじめに\n\n> [!WARNING]\n> 数字はすべて手元で測ったもの。環境が変われば変わる",
  },
  {
    name: "文が左、横長の図が右",
    markdown: `## 左端をそろえる\n\n- 中央ぞろえは使いどころが難しい。\n- 左端をそろえたほうが無難。\n- 見えない線を意識して置く。\n\n![左端のそろった図](${LANDSCAPE})`,
  },
  {
    name: "コードの横に説明",
    markdown:
      "## 途中から再開できるジョブ\n\n- 手順ごとに区切る\n- どこまで進んだかを覚える\n\n```ts\nasync function run(event) {\n  const at = await load(event.id);\n  for (const user of rest(at)) {\n    await notify(user);\n    await save(event.id, user.id);\n  }\n}\n```",
  },
  {
    name: "短いコードだけ",
    markdown: "## 入口はこれだけ\n\n```ts\nexport default {\n  fetch: app.fetch,\n};\n```",
  },
  {
    name: "出典",
    markdown:
      "## 棒グラフ\n\n```mermaid\nxychart-beta\n  x-axis [2021, 2022, 2023, 2024, 2025]\n  y-axis 0 --> 100\n  bar [20, 35, 50, 72, 90]\n```\n\n**5 年で 4 倍になった**[^source]\n\n[^source]: 社内の集計 (2025-12)",
  },
  {
    name: "棒と折れ線",
    markdown:
      "## 棒と折れ線\n\n```mermaid\nxychart-beta\n  x-axis [2021, 2022, 2023, 2024, 2025]\n  y-axis 0 --> 100\n  bar [20, 35, 50, 72, 90]\n  line [10, 30, 45, 60, 85]\n```",
  },
  {
    name: "折れ線",
    markdown:
      "## 折れ線\n\n```mermaid\nxychart-beta\n  x-axis [2021, 2022, 2023, 2024, 2025]\n  y-axis 0 --> 100\n  line [20, 35, 50, 72, 90]\n```",
  },
  {
    name: "円グラフ",
    markdown: '## 円グラフ\n\n```mermaid\npie\n  "デスクトップ" : 60\n  "モバイル" : 40\n```',
  },
  {
    name: "強調と打ち消し",
    markdown: "## ~~速く作る~~ **続けられる**ものを作る",
  },
  {
    name: "図式",
    markdown:
      "## 同期のしくみ\n\n```mermaid\nflowchart LR\n  push[git push] --> queue[Queue] --> worker[Worker] --> d1[(D1)]\n  worker --> r2[(R2)]\n```",
  },
  {
    name: "数式",
    markdown: "## 人気順の重み\n\n$$\nw(d) = 2^{(d - d_0) / h}\n$$\n\n**古い閲覧ほど軽く数える**",
  },
  { name: "締め", markdown: "## ご清聴ありがとうございました\n\n**yantene.net / @yantene**" },
];

/** 見本を 1 本のデッキにした原文。 */
export const LAYOUT_SAMPLES_MARKDOWN = LAYOUT_SAMPLES.map((sample) => sample.markdown).join("\n\n");
