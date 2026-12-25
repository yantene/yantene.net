import { Temporal } from "@js-temporal/polyfill";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IUnpersisted } from "~/backend/domain/shared";
import { Article, ArticleSlug, ArticleTitle } from "~/backend/domain/article";
import { Profile, ProfileName, Tagline } from "~/backend/domain/profile";
import {
  D1ArticleCommandRepository,
  D1ProfileCommandRepository,
} from "~/backend/infra/d1/repositories";
import * as currentAccountModule from "~/backend/handlers/auth/current-account";
import { seedSlide } from "~/backend/handlers/slides/test-seed";
import { createTestD1 } from "~/backend/infra/d1/test-helper";
import { createTestApp } from "~/backend/test-app";
import { feedIdentities } from "~/lib/feed";
import { FALLBACK_PROFILE_NAME } from "~/lib/profile-fallback";

function unpersistedArticle(params: {
  slug: string;
  title: string;
  summary?: string;
  publishedOn?: string;
  lastModifiedOn?: string;
}): Article<IUnpersisted> {
  return Article.create({
    slug: ArticleSlug.create(params.slug),
    title: ArticleTitle.create(params.title),
    summary: params.summary ?? "summary",
    imageUrl: undefined,
    publishedOn: Temporal.PlainDate.from(params.publishedOn ?? "2026-01-15"),
    lastModifiedOn: Temporal.PlainDate.from(params.lastModifiedOn ?? "2026-01-20"),
    status: "published",
    sourceHash: "hash-0",
  });
}

function env(d1: D1Database): Env {
  return { BASIC_AUTH: "off", D1: d1 } as unknown as Env;
}

describe("GET /feed.xml", () => {
  it("returns an Atom feed with the correct content type", async () => {
    const d1 = createTestD1();
    const res = await createTestApp().request("/feed.xml", {}, env(d1));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/atom+xml");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    const body = await res.text();
    expect(body).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(body).toContain("<title>やんてね</title>");
  });

  /*
   * id が変わると、リーダーは同じ URL でも別の購読として扱う。サイト全体の
   * フィードの名乗りはタグ別を足した後も動かないこと。
   */
  it("keeps naming the site-wide feed after the site root", async () => {
    const d1 = createTestD1();
    const res = await createTestApp().request("https://example.test/feed.xml", {}, env(d1));
    const body = await res.text();

    expect(body).toContain('<link href="https://example.test/feed.xml" rel="self"');
    expect(body).toContain("<id>https://example.test/</id>");
  });

  it("includes published articles as entries with absolute links", async () => {
    const d1 = createTestD1();
    await new D1ArticleCommandRepository(d1).upsert(
      unpersistedArticle({ slug: "hello-world", title: "Hello & World" }),
    );

    const res = await createTestApp().request("https://example.test/feed.xml", {}, env(d1));
    const body = await res.text();

    // 中身の言語は entry ごとに言う。feed 全体の言語ではない。
    expect(body).toContain('<entry xml:lang="ja">');
    expect(body).not.toMatch(/<feed[^>]*xml:lang/);
    expect(body).toContain("https://example.test/articles/hello-world");
    // XML エスケープされていること
    expect(body).toContain("Hello &amp; World");
    expect(body).toContain("2026-01-15T00:00:00Z");
  });
});

/*
 * タグは廃止したが、カテゴリは `article` で固定して残す。microformats2 の p-category と
 * 同じ語で、Post Type Discovery が導く型とも一致する。
 */
describe("カテゴリ", () => {
  it("どの記事にも article のカテゴリが付く", async () => {
    const d1 = createTestD1();
    await new D1ArticleCommandRepository(d1).upsert(unpersistedArticle({ slug: "a", title: "A" }));

    const res = await createTestApp().request("https://example.test/feed.xml", {}, env(d1));
    const body = await res.text();

    expect(body).toContain('<category term="article"/>');
  });

  it("?tag= を付けても無視して全体を返す", async () => {
    const d1 = createTestD1();
    const command = new D1ArticleCommandRepository(d1);
    await command.upsert(unpersistedArticle({ slug: "a", title: "A" }));
    await command.upsert(unpersistedArticle({ slug: "b", title: "B" }));

    const res = await createTestApp().request("https://example.test/feed.xml?tag=Web", {}, env(d1));
    const body = await res.text();

    // 404 にすると、購読中のリーダーが「消えたフィード」として扱ってしまう。
    expect(res.status).toBe(200);
    expect(body).toContain("https://example.test/articles/a");
    expect(body).toContain("https://example.test/articles/b");
    expect(body).toContain("<title>やんてね</title>");
  });
});

describe("種別ごとのフィード", () => {
  /*
   * 表にある行き先は必ず応答すること。**ヘッダーの選び場所は同じ表から描く**ので、
   * 生やし忘れると押せるのに 404 になるリンクが帯に並ぶ。
   */
  it.each(feedIdentities.map((identity) => identity.path))("%s は Atom を返す", async (path) => {
    const d1 = createTestD1();
    const res = await createTestApp().request(path, {}, env(d1));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/atom+xml");
    const body = await res.text();
    expect(body).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
  });

  it("記事のフィードは記事を載せる", async () => {
    const d1 = createTestD1();
    await new D1ArticleCommandRepository(d1).upsert(
      unpersistedArticle({ slug: "hello-world", title: "Hello" }),
    );
    const res = await createTestApp().request(
      "https://example.test/feed/articles.xml",
      {},
      env(d1),
    );
    const body = await res.text();

    expect(body).toContain("<title>やんてね — Articles</title>");
    expect(body).toContain("<id>https://example.test/articles</id>");
    expect(body).toContain("https://example.test/articles/hello-world");
  });

  /*
   * **Notes はまだ中身が無く** (#412)、Slides に入るのはスライドだけ。記事が漏れて
   * 入ると、種別で分けた意味が無くなるどころか、同じものが 3 本のフィードから届く。
   */
  it.each(["/feed/notes.xml", "/feed/slides.xml"])("%s は記事を載せない", async (path) => {
    const d1 = createTestD1();
    await new D1ArticleCommandRepository(d1).upsert(
      unpersistedArticle({ slug: "hello-world", title: "Hello" }),
    );
    const res = await createTestApp().request(path, {}, env(d1));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).not.toContain("<entry");
    expect(body).not.toContain("hello-world");
  });

  /*
   * リーダーは title で購読先を見分ける。全体と同じ名前を名乗ると、別の種別を購読した
   * つもりの人の手元で 1 本に見える。
   */
  it("それぞれ違う名前を名乗る", async () => {
    const d1 = createTestD1();
    const titles = await Promise.all(
      feedIdentities.map(async (identity) => {
        const res = await createTestApp().request(identity.path, {}, env(d1));
        return /<title>(?<title>[^<]*)<\/title>/u.exec(await res.text())?.groups?.title;
      }),
    );

    expect(new Set(titles).size).toBe(titles.length);
  });
});

/*
 * 書き手の名前は h-card・記事末尾の筆者紹介・JSON-LD と同じ出どころから引く。
 * ここだけ別に持つと、`profile.md` で名を改めたときにフィードが古い名前を配り続ける。
 */
describe("書き手の名乗り", () => {
  it("プロフィールが同期されていればその名前を出す", async () => {
    const d1 = createTestD1();
    await new D1ProfileCommandRepository(d1).upsert(
      Profile.create({
        name: ProfileName.create("改めた名前"),
        tagline: Tagline.create("短い自己紹介。"),
        socials: [],
        sourceHash: "hash-profile",
      }),
      [],
    );

    const res = await createTestApp().request("/feed.xml", {}, env(d1));

    expect(await res.text()).toContain("<author><name>改めた名前</name></author>");
  });

  it("まだ同期されていなければ既定の名前を出す", async () => {
    const d1 = createTestD1();
    const res = await createTestApp().request("/feed.xml", {}, env(d1));

    expect(await res.text()).toContain(`<author><name>${FALLBACK_PROFILE_NAME}</name></author>`);
  });
});

describe("スライドのフィード (ADR 0058)", () => {
  it("/feed/slides.xml はスライドを entry として載せる", async () => {
    const d1 = createTestD1();
    await seedSlide(d1, { title: "意味 & 見た目", summary: "語りの書き出し。" });

    const res = await createTestApp().request("https://example.test/feed/slides.xml", {}, env(d1));
    const body = await res.text();

    expect(body).toContain("<title>やんてね — Slides</title>");
    expect(body).toContain('<link href="https://example.test/slides/semantic-slides"/>');
    // id はページの URL そのもの (記事と同じ決め)。
    expect(body).toContain("<id>https://example.test/slides/semantic-slides</id>");
    expect(body).toContain("<title>意味 &amp; 見た目</title>");
    expect(body).toContain("<summary>語りの書き出し。</summary>");
    expect(body).toContain('<category term="slide"/>');
  });

  /** 直した日は持っていない。published と updated は同じ日になる。 */
  it("出した日を published と updated の両方に置く", async () => {
    const d1 = createTestD1();
    await seedSlide(d1, { publishedOn: "2026-11-14" });

    const body = await (await createTestApp().request("/feed/slides.xml", {}, env(d1))).text();

    expect(body).toContain("<published>2026-11-14T00:00:00Z</published>");
    expect(body).toContain("<updated>2026-11-14T00:00:00Z</updated>");
  });

  it("/feed/articles.xml はスライドを載せない", async () => {
    const d1 = createTestD1();
    await seedSlide(d1);

    const body = await (await createTestApp().request("/feed/articles.xml", {}, env(d1))).text();

    expect(body).not.toContain("<entry");
  });

  it("/feed/notes.xml はスライドを載せない", async () => {
    const d1 = createTestD1();
    await seedSlide(d1);

    const body = await (await createTestApp().request("/feed/notes.xml", {}, env(d1))).text();

    expect(body).not.toContain("<entry");
  });

  /*
   * 種別ごとのフィードだけ増えて全体に出てこないと、全部を購読しているつもりの人に
   * 届かない。混ぜたうえで、出した日の新しい順に並べる。
   */
  it("/feed.xml は記事とスライドを出した日の新しい順に混ぜる", async () => {
    const d1 = createTestD1();
    const articles = new D1ArticleCommandRepository(d1);
    await articles.upsert(
      unpersistedArticle({ slug: "old-article", title: "古い記事", publishedOn: "2026-01-01" }),
    );
    await articles.upsert(
      unpersistedArticle({ slug: "new-article", title: "新しい記事", publishedOn: "2026-12-01" }),
    );
    await seedSlide(d1, { slug: "middle-slide", publishedOn: "2026-06-01" });

    const body = await (await createTestApp().request("/feed.xml", {}, env(d1))).text();
    const order = ["/articles/new-article", "/slides/middle-slide", "/articles/old-article"].map(
      (path) => body.indexOf(`<id>http://localhost${path}</id>`),
    );

    expect(order.every((index) => index !== -1)).toBe(true);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
    expect(body).toContain('<category term="article"/>');
    expect(body).toContain('<category term="slide"/>');
  });

  /** 混ぜても 20 件で切る。古いほうが落ちる。 */
  it("/feed.xml は混ぜたあとで 20 件に切る", async () => {
    const d1 = createTestD1();
    const articles = new D1ArticleCommandRepository(d1);
    for (let index = 0; index < 20; index += 1) {
      await articles.upsert(
        unpersistedArticle({
          slug: `article-${String(index)}`,
          title: "記事",
          publishedOn: `2026-02-${String(index + 1).padStart(2, "0")}`,
        }),
      );
    }
    await seedSlide(d1, { slug: "newest-slide", publishedOn: "2026-12-01" });

    const body = await (await createTestApp().request("/feed.xml", {}, env(d1))).text();

    expect(body.match(/<entry /gu)).toHaveLength(20);
    expect(body).toContain("/slides/newest-slide");
    // いちばん古い記事が押し出される。
    expect(body).not.toContain("/articles/article-0<");
  });
});

/* 公開範囲 (ADR 0040)。フィードに出るスライドは published だけ。ログインしていても同じ。 */
describe("スライドの status とフィード", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function seedEvery(d1: D1Database): Promise<void> {
    for (const status of ["published", "unlisted", "withdrawn", "draft", "idea"] as const) {
      await seedSlide(d1, { slug: `a-${status}`, status });
    }
  }

  it.each(["/feed/slides.xml", "/feed.xml"])("%s は published だけを載せる", async (path) => {
    const d1 = createTestD1();
    await seedEvery(d1);

    const body = await (await createTestApp().request(path, {}, env(d1))).text();

    expect(body).toContain("/slides/a-published");
    for (const hidden of ["unlisted", "withdrawn", "draft", "idea"]) {
      expect(body).not.toContain(`/slides/a-${hidden}`);
    }
  });

  it("管理者がログインしていても published だけを載せる", async () => {
    const d1 = createTestD1();
    await seedEvery(d1);
    vi.spyOn(currentAccountModule, "currentAccount").mockResolvedValue({
      email: { toString: () => "admin@example.test" } as never,
      admin: true,
    });

    const body = await (await createTestApp().request("/feed/slides.xml", {}, env(d1))).text();

    expect(body.match(/<entry /g)).toHaveLength(1);
    expect(body).toContain("/slides/a-published");
  });
});
