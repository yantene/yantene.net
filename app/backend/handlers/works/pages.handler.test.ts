import type { Root } from "mdast";
import { describe, expect, it } from "vitest";
import { loadWorks, loadWorksPage } from "./pages.handler";
import type { ArticleStatus } from "~/backend/domain/article";
import { Temporal } from "@js-temporal/polyfill";
import { Article, ArticleSlug, ArticleTitle } from "~/backend/domain/article";
import { Work, WorkName, WorkSlug, WorkSummary, WorkUrl } from "~/backend/domain/work";
import {
  D1ArticleCommandRepository,
  D1WorkCommandRepository,
} from "~/backend/infra/d1/repositories";
import { createTestD1 } from "~/backend/infra/d1/test-helper";
import { R2WorkContentCache } from "~/backend/infra/r2/r2-work-content-cache";
import { createTestR2 } from "~/backend/infra/r2/test-helper";

const ORIGIN = "https://yantene.net";

const BODY: Root = {
  type: "root",
  children: [{ type: "paragraph", children: [{ type: "text", value: "詳しい説明。" }] }],
};

function envWith(d1: D1Database, bucket: R2Bucket): Env {
  return { BASIC_AUTH: "off", D1: d1, R2: bucket } as unknown as Env;
}

async function seedWork(
  d1: D1Database,
  params: {
    slug?: string;
    name?: string;
    url?: string;
    position?: number;
    articleSlugs?: readonly string[];
  } = {},
): Promise<void> {
  await new D1WorkCommandRepository(d1).upsert(
    Work.create({
      slug: WorkSlug.create(params.slug ?? "infoholick"),
      name: WorkName.create(params.name ?? "infoholick"),
      summary: WorkSummary.create("読んだものを覚えておくやつ。"),
      url: params.url === undefined ? undefined : WorkUrl.create(params.url),
      position: params.position ?? 0,
      articleSlugs: (params.articleSlugs ?? []).map((slug) => ArticleSlug.create(slug)),
      sourceHash: "h1",
    }),
  );
}

async function seedArticle(d1: D1Database, slug: string, status: ArticleStatus): Promise<void> {
  await new D1ArticleCommandRepository(d1).upsert(
    Article.create({
      slug: ArticleSlug.create(slug),
      title: ArticleTitle.create(`題 ${slug}`),
      summary: "要約。",
      publishedOn: Temporal.PlainDate.from("2026-01-15"),
      lastModifiedOn: Temporal.PlainDate.from("2026-01-16"),
      status,
      sourceHash: "h1",
    }),
  );
}

/** 作品を 1 件、本文つきで置いて `/works` を引く。 */
async function loadPage(
  d1: D1Database,
  work: Parameters<typeof seedWork>[1],
): ReturnType<typeof loadWorksPage> {
  const { bucket } = createTestR2();
  await seedWork(d1, work);
  await new R2WorkContentCache(bucket).putMdast(WorkSlug.create("infoholick"), BODY);
  return loadWorksPage(envWith(d1, bucket), ORIGIN);
}

describe("loadWorks", () => {
  it("returns nothing before the first sync", async () => {
    expect(await loadWorks(envWith(createTestD1(), createTestR2().bucket))).toEqual([]);
  });

  /** 切らずに全件返す。作品は書き手が手で選んで置くもの (ADR 0042)。 */
  it("returns every work in the written order", async () => {
    const d1 = createTestD1();
    await seedWork(d1, { slug: "arerd", position: 2 });
    await seedWork(d1, { slug: "infoholick", position: 0 });
    await seedWork(d1, { slug: "openapi-sorbet-rails", position: 1 });

    const works = await loadWorks(envWith(d1, createTestR2().bucket));
    expect(works.map((work) => work.slug)).toEqual(["infoholick", "openapi-sorbet-rails", "arerd"]);
  });

  it("exposes a missing url as null", async () => {
    const d1 = createTestD1();
    await seedWork(d1);
    expect((await loadWorks(envWith(d1, createTestR2().bucket)))[0]?.url).toBeNull();
  });
});

describe("loadWorksPage", () => {
  it("returns nothing before the first sync", async () => {
    const data = await loadWorksPage(envWith(createTestD1(), createTestR2().bucket), ORIGIN);
    expect(data.entries).toEqual([]);
  });

  /* 作品ごとのページは持たない (ADR 0056)。本文も一覧に載せる。 */
  it("carries each work with its body", async () => {
    const data = await loadPage(createTestD1(), { url: "https://github.com/yantene/infoholick" });

    expect(data.entries).toEqual([
      {
        work: {
          slug: "infoholick",
          name: "infoholick",
          summary: "読んだものを覚えておくやつ。",
          url: "https://github.com/yantene/infoholick",
          stack: [],
          period: null,
          role: null,
          featured: false,
          screenshots: [],
          language: "ja",
        },
        description: BODY,
        articles: [],
      },
    ]);
  });

  it("keeps the written order", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    const cache = new R2WorkContentCache(bucket);
    for (const [slug, position] of [
      ["arerd", 2],
      ["infoholick", 0],
      ["openapi-sorbet-rails", 1],
    ] as const) {
      await seedWork(d1, { slug, position });
      await cache.putMdast(WorkSlug.create(slug), BODY);
    }

    const { entries } = await loadWorksPage(envWith(d1, bucket), ORIGIN);
    expect(entries.map((entry) => entry.work.slug)).toEqual([
      "infoholick",
      "openapi-sorbet-rails",
      "arerd",
    ]);
  });

  /** D1 に行があるのに本文が無いのは同期の壊れ方。説明の欠けた札を黙って出さない。 */
  it("fails loudly when a body is missing from R2", async () => {
    const d1 = createTestD1();
    await seedWork(d1);

    await expect(loadWorksPage(envWith(d1, createTestR2().bucket), ORIGIN)).rejects.toThrow(
      "MDAST cache is missing",
    );
  });
});

describe("loadWorksPage: この作品について書いた記事", () => {
  it("returns the published articles in the order the writer chose", async () => {
    const d1 = createTestD1();
    await seedArticle(d1, "alpha", "published");
    await seedArticle(d1, "zulu", "published");

    const { entries } = await loadPage(d1, { articleSlugs: ["zulu", "alpha"] });
    expect(entries[0]?.articles.map((article) => article.slug)).toEqual(["zulu", "alpha"]);
  });

  /*
   * 読み手に見えない記事は黙って外す。**限定公開 (`unlisted`) も外す** — URL を知っていれば
   * 読める記事だが、ここは記事を並べる経路で、並べた時点で「一覧に出ない」が破れる。
   * まだ無い記事の slug も同じ扱い。応答のどこにも slug を残さない (slug だけでも、
   * 書きかけの記事が在ることが漏れる)。
   */
  it.each(["unlisted", "withdrawn", "draft", "idea"] as const)(
    "leaves out an article that is %s",
    async (status) => {
      const d1 = createTestD1();
      await seedArticle(d1, "shown", "published");
      await seedArticle(d1, "hidden", status);

      const data = await loadPage(d1, { articleSlugs: ["hidden", "shown", "not-yet-written"] });
      expect(data.entries[0]?.articles.map((article) => article.slug)).toEqual(["shown"]);
      expect(JSON.stringify(data)).not.toContain("hidden");
      expect(JSON.stringify(data)).not.toContain("not-yet-written");
    },
  );

  it("returns no articles for a work that lists none", async () => {
    const { entries } = await loadPage(createTestD1(), {});
    expect(entries[0]?.articles).toEqual([]);
  });
});

/*
 * 一覧は `CollectionPage` として名乗り、サイトの一部だと言う (ADR 0048)。
 */
describe("loadWorksPage の JSON-LD (ADR 0048)", () => {
  it("作品があれば、サイトの一部である一覧として名乗る", async () => {
    const { jsonLd } = await loadPage(createTestD1(), {});

    expect(jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      url: `${ORIGIN}/works`,
      isPartOf: { "@id": `${ORIGIN}/#website` },
    });
  });

  /*
   * 作品が無いあいだ (「準備中」+ noindex) も同じものを名乗る。この場所が在ることは置き
   * 終わる前から言ってよく、検索結果に出すかどうかは noindex が別に決める。
   */
  it("作品が 1 つも無くても同じ一覧として名乗る", async () => {
    const { jsonLd } = await loadWorksPage(envWith(createTestD1(), createTestR2().bucket), ORIGIN);

    expect(jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      url: `${ORIGIN}/works`,
      isPartOf: { "@id": `${ORIGIN}/#website` },
    });
  });
});
