import { describe, expect, it } from "vitest";
import { R2ProfileContentCache } from "./r2-profile-content-cache";
import { createTestR2 } from "./test-helper";

const MDAST = { type: "root", children: [] };

describe("R2ProfileContentCache の下層ページ", () => {
  it("題・説明・本文を 1 つの写しで往復する", async () => {
    const { bucket, store } = createTestR2();
    const cache = new R2ProfileContentCache(bucket);

    await cache.putPage("gear", { title: "Gear", description: "機材。", mdast: MDAST });

    expect(await cache.getPage("gear")).toEqual({
      title: "Gear",
      description: "機材。",
      mdast: MDAST,
    });
    // アセット API が読む `profile/assets/` の下には置かない (生では配らない)。
    expect([...store.keys()]).toEqual(["profile/pages/gear.json"]);
  });

  it("説明の無いページは説明を持たない", async () => {
    const cache = new R2ProfileContentCache(createTestR2().bucket);

    await cache.putPage("gear", { title: "Gear", mdast: MDAST });

    expect(await cache.getPage("gear")).toEqual({ title: "Gear", mdast: MDAST });
  });

  it("無いページは undefined", async () => {
    expect(await new R2ProfileContentCache(createTestR2().bucket).getPage("gear")).toBeUndefined();
  });

  /* 題の無い写しは壊れている。それらしい値で埋めずに落とす。 */
  it("形の違う写しは読まずに落とす", async () => {
    const { bucket } = createTestR2();
    await bucket.put("profile/pages/gear.json", JSON.stringify({ mdast: MDAST }));

    await expect(new R2ProfileContentCache(bucket).getPage("gear")).rejects.toThrow("unreadable");
  });

  /* 列挙は頁に分かれて返るので cursor を辿る。 */
  it("slug を頁をまたいで列挙する", async () => {
    const cache = new R2ProfileContentCache(createTestR2(1).bucket);
    await cache.putPage("gear", { title: "Gear", mdast: MDAST });
    await cache.putPage("desk", { title: "Desk", mdast: MDAST });
    await cache.putAsset("pages.png", { bytes: new Uint8Array([1]), contentType: "image/png" });

    expect(await cache.listPageSlugs()).toEqual(["desk", "gear"]);
  });

  /*
   * R2 はキー (`<slug>.json`) の順で返す。`-` は `.` より前なので、そのままだと
   * `desk-setup` が `desk` より先に来る。slug の順に並べ直して返す。
   */
  it("キーの順ではなく slug の順で返す", async () => {
    const cache = new R2ProfileContentCache(createTestR2().bucket);
    await cache.putPage("desk-setup", { title: "Desk setup", mdast: MDAST });
    await cache.putPage("desk", { title: "Desk", mdast: MDAST });

    expect(await cache.listPageSlugs()).toEqual(["desk", "desk-setup"]);
  });

  it("keep に無いページだけを消し、アセットと本文には触らない", async () => {
    const { bucket, store } = createTestR2();
    const cache = new R2ProfileContentCache(bucket);
    await cache.putPage("gear", { title: "Gear", mdast: MDAST });
    await cache.putPage("desk", { title: "Desk", mdast: MDAST });
    await cache.putMdast(MDAST);
    await cache.putAsset("a.png", { bytes: new Uint8Array([1]), contentType: "image/png" });

    await cache.prunePages(new Set(["gear"]));

    expect([...store.keys()].toSorted()).toEqual([
      "profile/assets/a.png",
      "profile/mdast.json",
      "profile/pages/gear.json",
    ]);
  });

  it("プロフィールを消すと下層ページも消える", async () => {
    const { bucket, store } = createTestR2();
    const cache = new R2ProfileContentCache(bucket);
    await cache.putPage("gear", { title: "Gear", mdast: MDAST });

    await cache.deleteProfile();

    expect(store.size).toBe(0);
  });
});
