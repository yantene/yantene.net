import type { Root } from "mdast";
import { describe, expect, it } from "vitest";
import { loadAboutPage, loadAboutSubPage, loadAboutSubPaths, loadProfile } from "./pages.handler";
import {
  HistoryDate,
  HistoryEntry,
  Profile,
  ProfileIdentity,
  ProfileName,
  SocialAccount,
  Tagline,
} from "~/backend/domain/profile";
import { D1ProfileCommandRepository } from "~/backend/infra/d1/repositories";
import { createTestD1 } from "~/backend/infra/d1/test-helper";
import { FALLBACK_PROFILE_NAME, PROFILE_PHOTO } from "~/lib/profile-fallback";
import { R2ProfileContentCache } from "~/backend/infra/r2/r2-profile-content-cache";
import { createTestR2 } from "~/backend/infra/r2/test-helper";

const ORIGIN = "https://yantene.net";
const BODY: Root = {
  type: "root",
  children: [{ type: "paragraph", children: [{ type: "text", value: "長い自己紹介。" }] }],
};

function envWith(d1: D1Database, bucket: R2Bucket): Env {
  return { BASIC_AUTH: "off", D1: d1, R2: bucket } as unknown as Env;
}

async function seedProfile(d1: D1Database): Promise<void> {
  await new D1ProfileCommandRepository(d1).upsert(
    Profile.create({
      name: ProfileName.create("やんてね"),
      tagline: Tagline.create("東京で Web 開発者をやっています。"),
      socials: [
        SocialAccount.create({ platform: "github", url: "https://github.com/yantene", isMe: true }),
        SocialAccount.create({ platform: "x", url: "https://x.com/yantene", isMe: false }),
        /*
         * メールも `isMe: true` で入れておく。**入れないと下の sameAs の検査が
         * 素通りする** (混ざりようがない状態で「混ざっていない」を確かめても意味が無い)。
         */
        SocialAccount.create({
          platform: "email",
          url: "mailto:contact@example.com",
          isMe: true,
        }),
      ],
      sourceHash: "h1",
    }),
    /*
     * 章が離れて書かれた並び。**畳み直しが「現れた順」であることを見るために
     * わざとこの順で置いてある** (高校 → 大学 → 高校)。年で並べ直さないことも
     * ここで一緒に見える。
     */
    [
      HistoryEntry.create({ chapter: "高校", date: HistoryDate.create("2012-03"), text: "卒業" }),
      HistoryEntry.create({
        chapter: "大学",
        date: HistoryDate.create("2012-04-01"),
        until: HistoryDate.create("2012-04-05"),
        text: "入学",
        url: "https://example.com/",
        note: "補足",
      }),
      HistoryEntry.create({ chapter: "高校", date: HistoryDate.create(2011), text: "入学" }),
    ],
  );
}

describe("loadAboutPage", () => {
  /*
   * ナビが常に指している行き先なので、初回同期の前に「そんなページは無い」と答えない。
   * ページ側が「準備中」に倒れる。
   */
  it("returns an empty page before the first sync", async () => {
    const { bucket } = createTestR2();
    const data = await loadAboutPage(envWith(createTestD1(), bucket), ORIGIN);

    expect(data.profile).toBeNull();
    expect(data.mdast).toBeNull();
    // 「準備中」のあいだも、ここが書き手のページだとは名乗る (ADR 0048)。書き手は殻だけ。
    expect(data.jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${ORIGIN}/about`,
      isPartOf: { "@id": `${ORIGIN}/#website` },
      mainEntity: {
        "@type": "Person",
        "@id": `${ORIGIN}/#person`,
        name: FALLBACK_PROFILE_NAME,
        url: `${ORIGIN}/about`,
        image: `${ORIGIN}${PROFILE_PHOTO}`,
      },
    });
  });

  it("returns the profile and its body", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.profile?.name).toBe("やんてね");
    // 英語名を書いていなければ、画面に出す名前は本名そのまま。
    expect(data.profile?.displayName).toBe("やんてね");
    expect(data.profile?.tagline).toEqual(["東京で Web 開発者をやっています。"]);
    expect(data.mdast).toEqual(BODY);
  });

  /*
   * 英語名があれば、画面に出す名前は本名の後ろに括弧で添える。**機械に名乗る名前
   * (JSON-LD の `name`) は本名だけ**で、英語名は `alternateName` へ回る。
   */
  it("shows the English name beside the real name but names the Person by the real name", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await new D1ProfileCommandRepository(d1).upsert(
      Profile.create({
        name: ProfileName.create("吉田 周平"),
        identity: ProfileIdentity.create({
          nameEn: "Shuhei YOSHIDA",
          alternateNames: ["やんてね", "yantene"],
        }),
        tagline: Tagline.create("あいさつ"),
        socials: [],
        sourceHash: "h1",
      }),
      [],
    );
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.profile?.name).toBe("吉田 周平");
    expect(data.profile?.displayName).toBe("吉田 周平 (Shuhei YOSHIDA)");
    expect(data.jsonLd).toMatchObject({
      mainEntity: {
        name: "吉田 周平",
        alternateName: ["Shuhei YOSHIDA", "やんてね", "yantene"],
      },
    });
  });

  /**
   * sameAs に並べるのは、自分のものだと主張できる先だけ (h-card の rel="me" と同じ線引き)。
   *
   * **メールは `isMe: true` でもここに入らない。** sameAs は schema.org の定義で
   * 「その項目の身元を一意に示す参照 Web ページ」であって、連絡先の置き場ではない。
   * `mailto:` を混ぜると、sameAs をプロフィールページとして辿る読み手が開けない URL を
   * 掴む。Person の `email` 欄のほうへ回す。
   */
  it("builds Person JSON-LD with only the reciprocal links", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const { jsonLd } = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(jsonLd?.mainEntity).toMatchObject({
      "@type": "Person",
      name: "やんてね",
      url: `${ORIGIN}/about`,
      image: `${ORIGIN}${PROFILE_PHOTO}`,
      sameAs: ["https://github.com/yantene"],
      /* `mailto:` を剥いだアドレス。画面に出ているものと同じで、増やしていない。 */
      email: "contact@example.com",
    });
  });

  /**
   * ページを `ProfilePage` として名乗り、主題に書き手を置く (ADR 0048)。
   *
   * 書き手の `@id` は `/#person`。記事とトップが同じ綴りで指してくるので、
   * ここがずれると「同じ名前の人が 2 人いる」状態に戻る。
   */
  it("wraps the Person in a ProfilePage under the shared @id", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const { jsonLd } = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(jsonLd).toMatchObject({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${ORIGIN}/about`,
      mainEntity: { "@type": "Person", "@id": `${ORIGIN}/#person` },
    });
  });

  /*
   * 経歴は運ばない。どの画面も出さないので、`/about` の応答にも載せない (ADR 0057)。
   * 経歴は `/about` の本文の地の文で語る。
   */
  it("does not carry the history", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data).not.toHaveProperty("history");
    expect(JSON.stringify(data)).not.toContain("卒業");
  });

  /**
   * ⚠️ **経歴は JSON-LD に出さない** (ADR 0044)。
   *
   * 経歴は読み物として画面に出すもので、機械に名乗る身元の一部ではない。生年月日と
   * 出身地を機械が読む形で持たないこと (#508) と同じ線引きなので、`alumniOf` や
   * `award` を足すとその線引きが経歴の側から崩れる。
   */
  it("keeps the history out of the Person JSON-LD", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    const { jsonLd } = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    // 包みの側にも欄を足させない。経歴を `ProfilePage` の欄として出す抜け道を塞ぐ。
    expect(Object.keys(jsonLd ?? {}).toSorted()).toEqual([
      "@context",
      "@type",
      "inLanguage",
      "isPartOf",
      "mainEntity",
      "url",
    ]);
    expect(Object.keys(jsonLd?.mainEntity ?? {}).toSorted()).toEqual([
      "@id",
      "@type",
      "description",
      "email",
      "image",
      "name",
      "sameAs",
      "url",
    ]);
    expect(JSON.stringify(jsonLd)).not.toContain("卒業");
  });

  /* 経歴は引かないので、保存されている経歴の行が読めなくてもページは出る。 */
  it("renders the page even when a stored history row is unreadable", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);
    await d1
      .prepare("UPDATE profile_history SET year = ? WHERE profile_id = ?")
      .bind(11, "profile")
      .run();

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.profile?.name).toBe("やんてね");
  });

  /** プロフィールそのものが読めないときは、ページごと「準備中」に倒す (500 にしない)。 */
  it("falls back to the coming-soon page when the profile itself is unreadable", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);
    await d1
      .prepare("UPDATE profile_socials SET platform = ? WHERE profile_id = ?")
      .bind("retired-platform", "profile")
      .run();

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.profile).toBeNull();
    // 読めない行から拾った名前や出ていく先を、機械にだけ名乗らない。殻に倒す。
    expect(data.jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: `${ORIGIN}/about`,
      isPartOf: { "@id": `${ORIGIN}/#website` },
      mainEntity: {
        "@type": "Person",
        "@id": `${ORIGIN}/#person`,
        name: FALLBACK_PROFILE_NAME,
        url: `${ORIGIN}/about`,
        image: `${ORIGIN}${PROFILE_PHOTO}`,
      },
    });
  });

  /* `/about` から下層ページへ張るための一覧。slug の昇順。 */
  it("lists the sub pages by slug", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    const cache = new R2ProfileContentCache(bucket);
    await cache.putMdast(BODY);
    await cache.putPage("gear", { title: "機材", mdast: BODY });
    await cache.putPage("desk", { title: "Desk", mdast: BODY });

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.subPages).toEqual([
      { slug: "desk", title: "Desk" },
      { slug: "gear", title: "機材" },
    ]);
  });

  it("returns no sub pages when none are synced", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);

    expect((await loadAboutPage(envWith(d1, bucket), ORIGIN)).subPages).toEqual([]);
  });

  /* プロフィールが無ければ下層ページは 404。R2 に残っていても導線は返さない。 */
  it("returns no sub pages while the profile is missing", async () => {
    const { bucket } = createTestR2();
    await new R2ProfileContentCache(bucket).putPage("gear", { title: "機材", mdast: BODY });

    expect((await loadAboutPage(envWith(createTestD1(), bucket), ORIGIN)).subPages).toEqual([]);
  });

  it("fails loudly when the body is missing from R2", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);

    await expect(loadAboutPage(envWith(d1, bucket), ORIGIN)).rejects.toThrow("missing from R2");
  });
});

describe("loadAboutSubPage", () => {
  const GEAR: Root = {
    type: "root",
    children: [{ type: "paragraph", children: [{ type: "text", value: "機材の遍歴。" }] }],
  };

  it("returns the page with its title, description and body", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putPage("gear", {
      title: "Gear",
      description: "使ってきた機材。",
      mdast: GEAR,
    });

    const data = await loadAboutSubPage(envWith(d1, bucket), ORIGIN, "gear");

    expect(data.page).toEqual({
      slug: "gear",
      title: "Gear",
      description: "使ってきた機材。",
      language: "ja",
    });
    expect(data.mdast).toEqual(GEAR);
    expect(data.linkCards).toEqual({});
    // `<title>` に名前を出すために書き手も運ぶ。
    expect(data.profile?.name).toBe("やんてね");
    expect(data.jsonLd).toEqual({
      "@context": "https://schema.org",
      "@type": "WebPage",
      url: `${ORIGIN}/about/gear`,
      isPartOf: { "@id": `${ORIGIN}/#website` },
      inLanguage: "ja",
      about: {
        "@type": "Person",
        "@id": `${ORIGIN}/#person`,
        name: "やんてね",
        url: `${ORIGIN}/about`,
      },
    });
  });

  it("returns a null description when none is written", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putPage("gear", { title: "Gear", mdast: GEAR });

    const data = await loadAboutSubPage(envWith(d1, bucket), ORIGIN, "gear");

    expect(data.page?.description).toBeNull();
  });

  /* 無い slug は 404 の状態。throw しない。見つからないページは構造化データも名乗らない。 */
  it("returns the not-found state for a slug that does not exist", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);

    const data = await loadAboutSubPage(envWith(d1, bucket), ORIGIN, "nope");

    expect(data).toEqual({ profile: null, page: null, mdast: null, linkCards: {}, jsonLd: null });
  });

  /* slug として読めない字は、R2 にも D1 にも触らずに 404。 */
  it.each(["a--b", "Gear", "../mdast"])(
    "answers %s as not found without touching storage",
    async (slug) => {
      const data = await loadAboutSubPage({} as unknown as Env, ORIGIN, slug);

      expect(data.page).toBeNull();
    },
  );

  /*
   * ⚠️ R2 に在ることを配信の条件にしない。同期が下層ページの書き込みまで進んで D1 の
   * 手前で落ちると、行の無いページが R2 に残る (アセットと同じ。#316)。
   */
  it("answers as not found while the profile is not synced, even if R2 has the page", async () => {
    const { bucket } = createTestR2();
    await new R2ProfileContentCache(bucket).putPage("gear", { title: "Gear", mdast: GEAR });

    const data = await loadAboutSubPage(envWith(createTestD1(), bucket), ORIGIN, "gear");

    expect(data.page).toBeNull();
    expect(data.jsonLd).toBeNull();
  });

  /* 保存されている行が読めないときも 500 にしない。名前を出せないので 404 に倒す。 */
  it("answers as not found when the stored profile is unreadable", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putPage("gear", { title: "Gear", mdast: GEAR });
    await d1
      .prepare("UPDATE profile_socials SET platform = ? WHERE profile_id = ?")
      .bind("retired-platform", "profile")
      .run();

    const data = await loadAboutSubPage(envWith(d1, bucket), ORIGIN, "gear");

    expect(data.page).toBeNull();
  });
});

describe("loadAboutSubPaths", () => {
  /* 経歴が書いてあっても年表のページは載せない (ADR 0057)。 */
  it("lists every sub page, without a history page", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    const cache = new R2ProfileContentCache(bucket);
    await cache.putPage("gear", { title: "Gear", mdast: BODY });
    await cache.putPage("desk", { title: "Desk", mdast: BODY });

    expect(await loadAboutSubPaths(envWith(d1, bucket))).toEqual(["/about/desk", "/about/gear"]);
  });

  it("lists nothing when no sub page is synced", async () => {
    const { bucket } = createTestR2();

    expect(await loadAboutSubPaths(envWith(createTestD1(), bucket))).toEqual([]);
  });
});

describe("loadProfile", () => {
  it("returns null before the first sync", async () => {
    const { bucket } = createTestR2();
    expect(await loadProfile(envWith(createTestD1(), bucket))).toBeNull();
  });

  it("returns the short profile", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);

    const profile = await loadProfile(envWith(d1, bucket));
    expect(profile?.name).toBe("やんてね");
    expect(profile?.socials.map((social) => social.platform)).toEqual(["github", "x", "email"]);
  });

  /*
   * 保存されている行が読めなくなる筋がある。`social-platforms.ts` から先を 1 つ落とせば、
   * その先を持つ既存の行は VO に戻せない。しかも同期は読めないフロントマターを弾いて
   * 旧行を残すので、コンテンツ側を直しても消えない。ここで投げると、プロフィールを
   * 読むだけのトップと**全記事ページ**が巻き添えで 500 になる。
   */
  it("falls back to null when a stored row can no longer be read", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await d1
      .prepare("UPDATE profile_socials SET platform = ? WHERE profile_id = ?")
      .bind("retired-platform", "profile")
      .run();

    expect(await loadProfile(envWith(d1, bucket))).toBeNull();
  });

  /*
   * ⚠️ **経歴が読めなくても巻き添えにしない。**
   *
   * 読む口を分けてあるので (`find` は経歴を読まない)、壊れた経歴の行はここに届かない。
   * 届いていた頃は、**経歴を出していない全記事ページから h-card が消えていた** (#519)。
   */
  it("keeps the h-card when only a stored history row is unreadable", async () => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await d1
      .prepare("UPDATE profile_history SET year = ? WHERE profile_id = ?")
      .bind(11, "profile")
      .run();

    expect((await loadProfile(envWith(d1, bucket)))?.name).toBe("やんてね");
  });

  /** D1 そのものの障害は握りつぶさない (静かに「プロフィールが無い」ことにしない)。 */
  it("rethrows when D1 itself fails", async () => {
    const failing = {
      prepare: () => {
        throw new Error("D1_ERROR: no such table");
      },
    } as unknown as D1Database;
    const { bucket } = createTestR2();

    await expect(loadProfile(envWith(failing, bucket))).rejects.toThrow("D1_ERROR");
  });
});

/*
 * 別名の列は JSON の文字列の配列。**壊れた値を空の並びに倒さず、500 にもしない。**
 * 読めないプロフィールとして、ページごと「準備中」に倒す (ほかの読めない行と同じ)。
 */
describe("読めない別名の列", () => {
  it.each([
    ["JSON として壊れている", "{broken"],
    ["配列でない", '{"a":1}'],
    ["文字列でない要素が混ざる", '["yantene",1,null]'],
  ])("%s ときは準備中のページに倒れる", async (_label, stored) => {
    const d1 = createTestD1();
    const { bucket } = createTestR2();
    await seedProfile(d1);
    await new R2ProfileContentCache(bucket).putMdast(BODY);
    await d1.prepare("UPDATE profile SET alternate_names = ?").bind(stored).run();

    const data = await loadAboutPage(envWith(d1, bucket), ORIGIN);

    expect(data.profile).toBeNull();
    expect(JSON.stringify(data.jsonLd)).not.toContain("alternateName");
  });
});
