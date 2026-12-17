import { describe, expect, it } from "vitest";
import { HistoryDate, HistoryEntry, Profile, ProfileName, Tagline } from "~/backend/domain/profile";
import { Work, WorkName, WorkSlug, WorkSummary } from "~/backend/domain/work";
import {
  D1ProfileCommandRepository,
  D1WorkCommandRepository,
} from "~/backend/infra/d1/repositories";
import { createTestD1 } from "~/backend/infra/d1/test-helper";
import { R2ProfileContentCache } from "~/backend/infra/r2/r2-profile-content-cache";
import { createTestR2 } from "~/backend/infra/r2/test-helper";
import { createTestApp } from "~/backend/test-app";

function envFor(options: { readonly private: boolean }): Env {
  return {
    D1: createTestD1(),
    APP_ENV: "test",
    ...(options.private
      ? { BASIC_AUTH: "required", BASIC_AUTH_USER: "user", BASIC_AUTH_PASS: "pass" }
      : { BASIC_AUTH: "off" }),
  } as unknown as Env;
}

describe("GET /robots.txt", () => {
  it("公開環境では sitemap を案内し、ログインの入口だけ断る", async () => {
    const response = await createTestApp().request(
      "https://yantene.net/robots.txt",
      {},
      envFor({ private: false }),
    );
    const body = await response.text();

    expect(body).toContain("Allow: /");
    expect(body).toContain("Disallow: /sign-in");
    expect(body).toContain("Sitemap: https://yantene.net/sitemap.xml");
  });

  /*
   * staging は BASIC 認証が有効 = 非公開環境。存在ベースで確実にクロールを止める。
   */
  it("非公開環境では丸ごと断る", async () => {
    const response = await createTestApp().request(
      "https://staging.yantene.net/robots.txt",
      { headers: { authorization: `Basic ${btoa("user:pass")}` } },
      envFor({ private: true }),
    );
    const body = await response.text();

    expect(body).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("GET /sitemap.xml", () => {
  /** ログインの入口は中身ではないので、そもそも載せない。 */
  it("ログインの入口は載せない", async () => {
    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      envFor({ private: false }),
    );

    expect(await response.text()).not.toContain("/sign-in");
  });

  /*
   * `/about` はプロフィールが同期されるまで `noindex` の「準備中」になる。載せたまま
   * `noindex` を出すと、Search Console が「sitemap に出した URL が noindex」と言ってくる。
   * 同じ理由で `/notes` と `/slides` も載せていない。
   */
  it("プロフィールが同期されるまで /about は載せない", async () => {
    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      envFor({ private: false }),
    );

    expect(await response.text()).not.toContain("/about");
  });

  it("プロフィールが入れば /about を載せる", async () => {
    const d1 = createTestD1();
    await new D1ProfileCommandRepository(d1).upsert(
      Profile.create({
        name: ProfileName.create("やんてね"),
        tagline: Tagline.create("短い自己紹介。"),
        socials: [],
        sourceHash: "h1",
      }),
      [],
    );
    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      {
        BASIC_AUTH: "off",
        D1: d1,
        R2: createTestR2().bucket,
        APP_ENV: "test",
      },
    );
    const body = await response.text();

    expect(body).toContain("<loc>https://yantene.net/about</loc>");
    // 経歴を書いていなければ年表は「準備中」(`noindex`) なので載せない。
    expect(body).not.toContain("/about/history");
  });

  /*
   * `/about` の下。経歴の年表と、`profile/<slug>.md` から来る下層ページ。載せる条件は
   * `/about` と同じで、プロフィールが同期されていること。
   */
  it("経歴と下層ページがあれば /about の下も載せる", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await new D1ProfileCommandRepository(d1).upsert(
      Profile.create({
        name: ProfileName.create("やんてね"),
        tagline: Tagline.create("短い自己紹介。"),
        socials: [],
        sourceHash: "h1",
      }),
      [HistoryEntry.create({ chapter: "高校", date: HistoryDate.create(2012), text: "卒業" })],
    );
    await new R2ProfileContentCache(bucket).putPage("gear", {
      title: "Gear",
      mdast: { type: "root", children: [] },
    });

    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      { BASIC_AUTH: "off", D1: d1, R2: bucket, APP_ENV: "test" },
    );
    const body = await response.text();

    expect(body).toContain("<loc>https://yantene.net/about/history</loc>");
    expect(body).toContain("<loc>https://yantene.net/about/gear</loc>");
  });

  /*
   * 同期が下層ページの書き込みまで進んで D1 の手前で落ちると、行の無いページが R2 に残る。
   * そのページは 404 を返すので、sitemap にも載せない。
   */
  it("プロフィールが無ければ、R2 に残った下層ページは載せない", async () => {
    const { bucket } = createTestR2();
    await new R2ProfileContentCache(bucket).putPage("gear", {
      title: "Gear",
      mdast: { type: "root", children: [] },
    });

    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      { D1: createTestD1(), R2: bucket, APP_ENV: "test" },
    );

    expect(await response.text()).not.toContain("/about");
  });

  /** `/works` も 1 件も無ければ `noindex` の「準備中」になる。`/about` と同じ扱い。 */
  it("作品が 1 件も無ければ /works は載せない", async () => {
    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      envFor({ private: false }),
    );

    expect(await response.text()).not.toContain("/works");
  });

  it("作品が入れば /works を載せる。作品ごとの URL は無い (ADR 0056)", async () => {
    const d1 = createTestD1();
    await new D1WorkCommandRepository(d1).upsert(
      Work.create({
        slug: WorkSlug.create("infoholick"),
        name: WorkName.create("infoholick"),
        summary: WorkSummary.create("読んだものを覚えておくやつ。"),
        position: 0,
        sourceHash: "h1",
      }),
    );
    const response = await createTestApp().request(
      "https://yantene.net/sitemap.xml",
      {},
      { BASIC_AUTH: "off", D1: d1, APP_ENV: "test" },
    );
    const body = await response.text();

    expect(body).toContain("<loc>https://yantene.net/works</loc>");
    expect(body).not.toContain("/works/infoholick");
  });
});
