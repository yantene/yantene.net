#!/usr/bin/env node
/**
 * デプロイ後スモーク。主要な公開 URL を叩き、5xx (サーバーエラー) が無いかを確認する。
 * rootView / layout / middleware / entry.server 等、全ページ共通の描画経路や env / binding
 * 起因の実行時回帰を、単体テストが見られない実環境で検知するための最終確認。
 *
 * 使い方:
 *   SMOKE_BASE=https://staging.yantene.net \
 *   SMOKE_USER=<user> SMOKE_PASS=<pass> pnpm run smoke
 *
 * BASIC 認証が無い環境 (production) では SMOKE_USER / SMOKE_PASS を省略する。
 */
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";

/**
 * 公開しているフィードの行き先を `app/lib/feed.ts` から読む。
 *
 * このスクリプトは素の .mjs なので TypeScript を import できない。書き写すと、種別を
 * 足したときにここだけ古びて**新しいフィードが誰にも叩かれないまま公開される**ので、
 * 原文から拾う。見つからなければ黙って 0 本にせず落とす (fail-loud)。
 *
 * `alternatePath:` には当たらない (行頭の空白の直後が `path:` であることを見ている)。
 */
function feedPaths() {
  const source = readFileSync("app/lib/feed.ts", "utf8");
  const paths = [...source.matchAll(/^\s+path: "([^"]+)"/gmu)].map((match) => match[1]);
  if (paths.length === 0) throw new Error("app/lib/feed.ts からフィードの行き先を読めなかった");
  return paths;
}

const base = process.env.SMOKE_BASE ?? process.argv[2];
if (base === undefined || base.length === 0) {
  console.error("usage: SMOKE_BASE=<url> node scripts/smoke.mjs");
  process.exit(2);
}

const user = process.env.SMOKE_USER;
const pass = process.env.SMOKE_PASS;
let authHeader = {};
// CI は渡していない secret を空文字にして寄こすので、空も「無い」として扱う。
if (user !== undefined && user !== "" && pass !== undefined && pass !== "") {
  // eslint-disable-next-line unicorn/prefer-uint8array-base64 -- Uint8Array#toBase64 は Node 24.18 に未実装。
  const encoded = Buffer.from(`${user}:${pass}`).toString("base64");
  authHeader = { Authorization: `Basic ${encoded}` };
}

/**
 * 各ページ種別を 1 つずつ + 主要な公開エンドポイント。
 *
 * 文字列は「5xx でなければ ok」の確認。オブジェクトを書くと `headers` を足したうえで
 * `expectContentType` (前方一致) と `expectBodyIncludes` (部分一致) まで確かめる。
 */
const targets = [
  /*
   * 閲覧の計測 (ADR 0021)。ビーコンが落ちても 5xx にはならず、ページは何事もなく出る。
   * 気づく手がかりが「数が入らない」しか無いので、タグが実際に載っていることをここで見る。
   * 単体テストは載せる判断までしか見られない (描画まで届かない)。
   *
   * ここが期待するのは staging / production の応答。`APP_ENV=development` のビルド
   * (`pnpm run preview`) にビーコンは載らないので、そこへ向けると当然落ちる。このスモークは
   * デプロイ後の環境に向けて走らせるもの。
   */
  {
    label: "/",
    path: "/",
    expectBodyIncludes: "https://static.cloudflareinsights.com/beacon.min.js",
  },
  "/articles",
  /*
   * 帰属の置き場所。CC BY 4.0 が要る表示なので、落ちていることに気づけるようにしておく。
   *
   * 本文まで見る。ルートの登録が外れた・ページを消したときに返るのは 404 で、
   * 素の指定 (500 未満なら ok) では見張ったことにならない。
   */
  {
    label: "/legal",
    path: "/legal",
    expectBodyIncludes: "CC BY 4.0",
  },
  /*
   * `/about` はプロフィールが同期されていれば h-card が立つ (#413)。
   *
   * 見るのは `h-card` の印。**同期されていなければここで落ちる**が、それは正しい
   * 落ち方で、「ナビの行き先に中身が無い」ことを教えてくれる。`noindex` の側を見ると、
   * 中身が入った瞬間に期待を反転しなければならず、忘れると見張りが死ぬ。
   *
   * 字は名乗りの箱のクラスの並びそのもの。`/about` で h-card を出すのはこの箱だけなので、
   * 箱のクラスを変えたらここも合わせる。
   */
  { label: "/about", path: "/about", expectBodyIncludes: 'class="about-masthead h-card"' },
  /*
   * `/works` は作品が同期されていれば一覧が立つ (ADR 0042 / ADR 0056)。
   *
   * 見るのは一覧の器の印。`/about` と同じく、**同期されていなければここで落ちる**が、
   * それは正しい落ち方。`noindex` の側を見ると、中身が入った瞬間に期待を反転しなければ
   * ならない。
   */
  { label: "/works", path: "/works", expectBodyIncludes: 'class="work-showcase"' },
  /*
   * ヘッダーのナビが指す、中身の入る当てがまだ無い 2 つ。「準備中」の一枚 (#412 / #415)。
   *
   * **本文まで見る。** とくに `/notes` は、記事一覧へ 307 で送っていた URL を明け渡した
   * 場所で (ADR 0032)、旧 URL の表 (legacy-redirects.handler.ts) はページ委譲より先に
   * 応える。表にうっかり戻ると、`<Link>` で辿ったときだけページが出て、直に開いたとき・
   * 再読み込み・クローラーからは記事一覧へ飛ぶ、という来かたで行き先が変わる状態に戻る。
   * どれも 5xx にはならないので、素の指定では見張ったことにならない。
   *
   * 見るのは `noindex` の印。中身が無いうちだけ立つもので、記事一覧には出ない。
   * 文言と違ってロケールで変わらない。
   */
  { label: "/notes", path: "/notes", expectBodyIncludes: 'content="noindex"' },
  { label: "/slides", path: "/slides", expectBodyIncludes: 'content="noindex"' },
  "/articles/does-not-exist",
  /*
   * 記事 URL は Accept 次第で HTML と原文 Markdown に分かれる (ADR 0020)。取り違えは
   * 5xx にならないので、両分岐の Content-Type を名指しで確かめる。存在しない slug でも
   * 分岐は同じところを通るため、実在の slug を知らなくても検知できる。
   */
  {
    label: "/articles/does-not-exist (browser Accept)",
    path: "/articles/does-not-exist",
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    expectContentType: "text/html",
  },
  {
    label: "/articles/does-not-exist (Accept: text/markdown)",
    path: "/articles/does-not-exist",
    headers: { Accept: "text/markdown" },
    expectContentType: "application/problem+json",
  },
  ...feedPaths(),
  "/sitemap.xml",
  "/robots.txt",
  "/og/default",
  /*
   * OG カードが無い記事の断り方。単体テストはルータを単体で呼ぶので、マウントした後の
   * 姿 (index.ts の並び順・中間層・アプリ側の notFound) までは見られない。ここで
   * 実物の応答を確かめる。上の Accept 分岐と同じ理由で、実在の slug は要らない。
   */
  {
    label: "/og/articles/does-not-exist",
    path: "/og/articles/does-not-exist",
    expectContentType: "application/problem+json",
  },
];

/** 文字列指定と詳細指定を 1 つの形に均す。 */
const paths = targets.map((target) =>
  typeof target === "string"
    ? { label: target, path: target, headers: {} }
    : { headers: {}, ...target },
);

let failed = 0;
let blockedByAuth = 0;
for (const { label, path, headers, expectContentType, expectBodyIncludes } of paths) {
  let status = 0;
  let contentType = "";
  let body = "";
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { ...authHeader, ...headers },
      redirect: "manual",
    });
    status = res.status;
    contentType = res.headers.get("content-type") ?? "";
    // 本文を見るのは求められたときだけ。全件読むと OG 画像まで丸ごと落としてしまう。
    // 読まない本文は捨てる。放っておくと接続が開いたままになり、全部確かめ終えたあとも
    // プロセスが数分居座る (CI で 6 分半待たされた)。
    if (expectBodyIncludes === undefined) await res.body?.cancel();
    else body = await res.text();
  } catch (error) {
    console.log(`x ERR ${label} (${error.message})`);
    failed += 1;
    continue;
  }
  // 401/403 はアプリのハンドラまで到達していないということ。500 未満だからと
  // 成功に数えると、BASIC 認証の壁で止まったまま「全部 ok」になってしまう。
  const isBlocked = status === 401 || status === 403;
  const isWrongType = expectContentType !== undefined && !contentType.startsWith(expectContentType);
  const isMissingBody = expectBodyIncludes !== undefined && !body.includes(expectBodyIncludes);
  const isOk = status < 500 && !isBlocked && !isWrongType && !isMissingBody;
  if (!isOk) failed += 1;
  if (isBlocked) blockedByAuth += 1;
  console.log(`${isOk ? "ok" : "x "} ${status} ${label}`);
  if (isWrongType) {
    console.log(`     expected content-type ${expectContentType}, got ${contentType}`);
  }
  if (isMissingBody) {
    console.log(`     expected the body to include ${expectBodyIncludes}`);
  }
}

if (blockedByAuth > 0) {
  console.error(`\nx ${blockedByAuth} path(s) were blocked before reaching the app (401/403).`);
  console.error(
    authHeader.Authorization === undefined
      ? "  BASIC 認証のある環境には SMOKE_USER / SMOKE_PASS を渡すこと。"
      : "  SMOKE_USER / SMOKE_PASS が誤っている可能性がある。",
  );
}
if (failed > 0) {
  console.error(`\nx ${failed} path(s) failed`);
  process.exit(1);
}
console.log(`\nok all ${paths.length} checks reached the app and responded as expected`);
