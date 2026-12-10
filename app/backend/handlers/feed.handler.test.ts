import { Temporal } from "@js-temporal/polyfill";
import { describe, expect, it } from "vitest";
import type { IUnpersisted } from "~/backend/domain/shared";
import { Article, ArticleSlug, ArticleTitle } from "~/backend/domain/article";
import { Profile, ProfileName, Tagline } from "~/backend/domain/profile";
import {
  D1ArticleCommandRepository,
  D1ProfileCommandRepository,
} from "~/backend/infra/d1/repositories";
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
   * **Notes と Slides はまだ中身が無い** (#412 / #415)。記事が漏れて入ると、種別で
   * 分けた意味が無くなるどころか、同じものが 3 本のフィードから届く。
   */
  it.each(["/feed/notes.xml", "/feed/slides.xml"])("%s は記事を載せない", async (path) => {
    const d1 = createTestD1();
    await new D1ArticleCommandRepository(d1).upsert(
      unpersistedArticle({ slug: "hello-world", title: "Hello" }),
    );
    const res = await createTestApp().request(path, {}, env(d1));
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).not.toContain("<entry>");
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
