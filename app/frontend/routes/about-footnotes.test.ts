import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import {
  collectPageFootnotes,
  footnoteListRoot,
  withoutFootnoteDefinitions,
  withReferencedDefinitions,
} from "./about-footnotes";
import type { Root } from "mdast";

function md(markdown: string): Root {
  return unified().use(remarkParse).use(remarkGfm).parse(markdown);
}

const page = md(
  [
    "## 一つ目",
    "前[^b]と後[^a]。",
    "## 二つ目",
    "もう一度[^b]。定義の無い参照[^none]。",
    "[^a]: 注 A。",
    "[^b]: 注 B。",
    "[^unused]: 誰も参照しない注。",
  ].join("\n\n"),
);

describe("collectPageFootnotes", () => {
  it("節をまたいで、参照が初めて出てくる順に 1 から番号を振る", () => {
    const { numbers } = collectPageFootnotes(page);

    expect([...numbers]).toEqual([
      ["B", 1],
      ["A", 2],
    ]);
  });

  it("定義の無い参照と、参照されない定義には番号を振らない", () => {
    const { numbers } = collectPageFootnotes(page);

    expect(numbers.has("NONE")).toBe(false);
    expect(numbers.has("UNUSED")).toBe(false);
  });
});

describe("withReferencedDefinitions", () => {
  it("塊が参照する定義だけを、塊の末尾に添える", () => {
    const footnotes = collectPageFootnotes(page);
    // 二つ目の節の段落。定義の無い Markdown を解析すると `[^b]` は参照にならないので、
    // ページの木から抜いて塊にする。
    const paragraph = page.children[3];
    if (paragraph?.type !== "paragraph") throw new Error("二つ目の節の段落が無い");
    const block: Root = { type: "root", children: [paragraph] };

    const children = withReferencedDefinitions(block, footnotes).children;

    expect(children.map((node) => node.type)).toEqual(["paragraph", "footnoteDefinition"]);
    expect(children.at(-1)).toMatchObject({ identifier: "b" });
  });

  it("参照の無い塊はそのまま返す", () => {
    const footnotes = collectPageFootnotes(page);
    const block = md("脚注の無い段落。");

    expect(withReferencedDefinitions(block, footnotes)).toBe(block);
  });
});

describe("withoutFootnoteDefinitions", () => {
  it("本文から定義を抜く", () => {
    expect(withoutFootnoteDefinitions(page.children).map((node) => node.type)).not.toContain(
      "footnoteDefinition",
    );
  });
});

describe("footnoteListRoot", () => {
  it("番号の順に参照を並べ、その定義を添える", () => {
    const root = footnoteListRoot(collectPageFootnotes(page));

    expect(root?.children.map((node) => node.type)).toEqual([
      "paragraph",
      "footnoteDefinition",
      "footnoteDefinition",
    ]);
    expect(root?.children.slice(1)).toMatchObject([{ identifier: "b" }, { identifier: "a" }]);
  });

  it("脚注が 1 つも無ければ描かない", () => {
    expect(footnoteListRoot(collectPageFootnotes(md("本文だけ。")))).toBeNull();
  });
});
