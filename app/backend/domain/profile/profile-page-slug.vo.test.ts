import { describe, expect, it } from "vitest";
import {
  InvalidProfilePageSlugError,
  ProfilePageSlug,
  profilePagePath,
} from "./profile-page-slug.vo";

describe("ProfilePageSlug", () => {
  it("accepts kebab-case", () => {
    expect(ProfilePageSlug.create("gear").toString()).toBe("gear");
    expect(ProfilePageSlug.create("desk-setup-2026").toJSON()).toBe("desk-setup-2026");
  });

  it.each([
    ["空", ""],
    ["ハイフン始まり", "-x"],
    ["ハイフン終わり", "x-"],
    ["ハイフンの連続", "a--b"],
    ["スラッシュ", "a/b"],
    ["日本語", "機材"],
    ["アンダースコア", "desk_setup"],
    ["前後の空白", " gear "],
  ])("%s は弾く", (_label, raw) => {
    expect(() => ProfilePageSlug.create(raw)).toThrow(InvalidProfilePageSlugError);
  });

  /*
   * ファイル名がそのまま URL になるので、大文字を小文字に寄せない。寄せると `Gear.md` と
   * `gear.md` が 1 つの URL を取り合う。
   */
  it("rejects uppercase instead of folding it", () => {
    expect(() => ProfilePageSlug.create("Gear")).toThrow(InvalidProfilePageSlugError);
  });

  it("rejects a slug longer than 200 characters", () => {
    expect(() => ProfilePageSlug.create("a".repeat(201))).toThrow(InvalidProfilePageSlugError);
  });

  /* `/about/history` は経歴の年表の場所。同じ URL に 2 つの出どころを作らない。 */
  it("rejects the reserved slug", () => {
    expect(() => ProfilePageSlug.create("history")).toThrow("reserved");
  });

  it("parse returns undefined for an unreadable slug", () => {
    expect(ProfilePageSlug.parse("a--b")).toBeUndefined();
    expect(ProfilePageSlug.parse("history")).toBeUndefined();
    expect(ProfilePageSlug.parse("gear")?.toString()).toBe("gear");
  });

  it("equals compares by value", () => {
    expect(ProfilePageSlug.create("gear").equals(ProfilePageSlug.create("gear"))).toBe(true);
    expect(ProfilePageSlug.create("gear").equals(ProfilePageSlug.create("desk"))).toBe(false);
  });

  it("builds the page path", () => {
    expect(profilePagePath("gear")).toBe("/about/gear");
  });
});
