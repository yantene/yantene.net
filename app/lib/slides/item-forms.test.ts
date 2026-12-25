import { describe, expect, it } from "vitest";
import { formOf, namedItemsOf } from "./item-forms";
import type { ItemForm } from "./item-forms";
import type { List } from "mdast";
import { parseMarkdownBody } from "~/backend/services/markdown-body";

function listOf(markdown: string): List {
  const node = parseMarkdownBody(markdown).mdast.children[0];
  if (node?.type !== "list") throw new Error("the first block is not a list");
  return node;
}

function formFor(markdown: string, narrow = false): ItemForm | null {
  const list = listOf(markdown);
  const items = namedItemsOf(list);
  return items === null ? null : formOf(items, { ordered: list.ordered === true, narrow });
}

const repeat = (count: number, line: string): string =>
  Array.from({ length: count }, () => line).join("\n");

describe("namedItemsOf", () => {
  it.each([
    ["1 つでも名前の無い項目がある", "- **A** 説明\n- 説明だけ"],
    ["項目が 1 つしか無い", "- **A** 説明"],
    ["番号なしで説明の無い項目がある", "- **A**\n- **B** 説明"],
    ["チェックボックスがある", "- [ ] **A** 説明\n- [x] **B** 説明"],
  ])("%s なら、ふつうの箇条書きのまま", (_, markdown) => {
    expect(namedItemsOf(listOf(markdown))).toBeNull();
  });

  it("名前と説明の間の区切りを落とす", () => {
    const items = namedItemsOf(listOf("- **A**: 説明\n- **B** — 説明"));
    expect(items?.map((item) => item.body)).toMatchObject([
      [{ children: [{ value: "説明" }] }],
      [{ children: [{ value: "説明" }] }],
    ]);
  });

  it("項目に添えた画像を説明から取り分ける", () => {
    const items = namedItemsOf(listOf("- **A** 説明\n\n  ![絵](./a.png)\n\n- **B** 説明"));
    expect(items?.[0]?.image).not.toBeNull();
    expect(items?.[0]?.body).toHaveLength(1);
    expect(items?.[1]?.image).toBeNull();
  });
});

describe("formOf", () => {
  it.each<[ItemForm, string]>([
    ["cards", "- **D1** 索引\n- **R2** 本文"],
    ["columns", "- **前**\n  - 遅い\n- **後**\n  - 速い"],
    ["columns", `- **前** ${"あ".repeat(49)}\n- **後** 短い`],
    ["rows", repeat(7, "- **名前** 説明")],
    ["flow", "1. **聞く**\n2. **作る**\n3. **確かめる**"],
    ["rows", "1. **聞く**\n   - 事実\n2. **作る**\n   - 小さく"],
    ["rows", repeat(5, `1. **名前** ${"あ".repeat(25)}`)],
    ["timeline", "- **2019** 開発\n- **2024年6月** 公開"],
    ["timeline", "- **18:30** 開場\n- **19:00** 開会"],
    ["timeline", "- **2025年10月中旬** 応募\n- **2025年11月** 面談"],
    ["dialogue", "- **上司**「困ったね」\n- **自分**「そうですね」"],
    ["dialogue", "1. **A** “hi”\n2. **B** “hello”"],
    ["stats", "- **2.37 秒** 生成\n- **約 270 億** 行\n- **1% → 9%** 割合\n- **-75%** 遅延"],
    ["cards", "- **3 つの理由** 説明\n- **2 回目の挑戦** 説明"],
    ["cards", "- **第 1 章** 説明\n- **第 2 章** 説明"],
  ])("%s: %j", (form, markdown) => {
    expect(formFor(markdown)).toBe(form);
  });

  /* 図の横では幅が足りない。横に並べる形は使わない。 */
  it("図の横では行に積む", () => {
    expect(formFor("- **D1** 索引\n- **R2** 本文", true)).toBe("rows");
  });
});
