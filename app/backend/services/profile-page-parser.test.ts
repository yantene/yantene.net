import { describe, expect, it } from "vitest";
import { ProfileContentError } from "./profile-content-parser";
import { parseProfilePageContent } from "./profile-page-parser";

describe("parseProfilePageContent", () => {
  it("reads the title, the description and the body", () => {
    const page = parseProfilePageContent(
      "---\ntitle: Gear\ndescription: 使ってきた機材の遍歴。\n---\n\n## 2012\n\nThinkPad。\n",
    );

    expect(page.title).toBe("Gear");
    expect(page.description).toBe("使ってきた機材の遍歴。");
    expect(page.mdast.children.map((node) => node.type)).toEqual(["heading", "paragraph"]);
  });

  it("holds no description when none is written", () => {
    const page = parseProfilePageContent("---\ntitle: Gear\n---\n\n本文。\n");

    expect(page.description).toBeUndefined();
  });

  it.each([
    ["フロントマターが無い", "本文だけ。\n"],
    ["題が無い", "---\ndescription: 説明。\n---\n"],
    ["空の題", '---\ntitle: ""\n---\n'],
    ["文字列でない題", "---\ntitle: 42\n---\n"],
    ["空の説明", '---\ntitle: Gear\ndescription: ""\n---\n'],
    ["文字列でない説明", "---\ntitle: Gear\ndescription: [a]\n---\n"],
    /*
     * 欄は 2 つだけ。知らない欄を黙って捨てると、`descripton` のような書き損じが
     * 「説明の無いページ」として静かに通る。
     */
    ["知らない欄", "---\ntitle: Gear\ndescripton: 説明。\n---\n"],
    ["読めない数式", "---\ntitle: Gear\n---\n\n$\\frac{a$\n"],
  ])("%s は弾く", (_label, markdown) => {
    expect(() => parseProfilePageContent(markdown)).toThrow(ProfileContentError);
  });

  it("names the unknown field", () => {
    expect(() => parseProfilePageContent("---\ntitle: Gear\ndraft: true\n---\n")).toThrow("draft");
  });
});
