import { toString as mdastToString } from "mdast-util-to-string";
import { figureRatio } from "./deck";
import { fullWidthLength } from "./text-width";
import type { ContentPage, ItemsBlock } from "./deck";
import type { SlideItem } from "./item-forms";
import type { RootContent } from "mdast";

/*
 * 名前の付いた項目の並びが、ページのどれだけの高さを取るかの見積もり (ADR 0058)。
 *
 * 単位は枠の幅に対する百分率 (`cqw`)。⚠️ **数は `slide.css` の写し。** 字の大きさや
 * 余白を変えたら、ここも直すこと。
 */

/** 題を 1 行としたときの、本体に渡る高さ。 */
const BODY_HEIGHT = 38;
const LEAD_HEIGHT = 5;
const TAKEAWAY_HEIGHT = 6.6;
const CONTENT_WIDTH = 87;

const LABEL = { size: 2.7, line: 3.65 };
const BODY = { size: 2.05, line: 3.2 };
const IMAGE_HEIGHT = 12.2;
/** カードが 2 枚だけのときの画像は、これだけ背が高い。 */
const LARGE_IMAGE_EXTRA = 6;

/** 項目の並びが取る高さの、使える高さに対する割合。1 を超えたら入らない。 */
export function itemsHeight(page: ContentPage): number {
  const blocks = page.blocks.filter((block): block is ItemsBlock => "items" in block);
  if (blocks.length === 0) return 0;

  const narrow = page.layout === "figure-beside" || page.layout === "code-beside";
  // 横長の図とコードは、縦長の図より幅を取る。
  const wide = page.figure === null || figureRatio(page.figure.node) >= 1.2;
  const available =
    (BODY_HEIGHT -
      (page.lead === null ? 0 : LEAD_HEIGHT) -
      (page.takeaway === null ? 0 : TAKEAWAY_HEIGHT)) *
    // 横長の図は、少なくとも半分ほどの高さを先に取る。
    (page.layout === "figure-over" ? 0.5 : 1);
  const width = narrow ? (wide ? 41 : 50) : CONTENT_WIDTH;
  return blocks.reduce((total, block) => total + blockHeight(block, width, narrow), 0) / available;
}

function blockHeight(block: ItemsBlock, width: number, narrow: boolean): number {
  const count = block.items.length;
  switch (block.form) {
    case "dialogue": {
      // 少し大きめの台詞と、吹き出しの余白、次との間。
      return sum(block.items, (item) => bodyHeight(item, width * 0.55) * 1.15 + 2.8);
    }
    case "cards": {
      const columns = count === 2 || count === 4 ? 2 : 3;
      const inner = (width - 1.6 * (columns - 1)) / columns - 4;
      return gridHeight(block.items, columns, 1.6, (item) => {
        const extra = count === 2 && item.image !== null ? LARGE_IMAGE_EXTRA : 0;
        return stacked(item, inner) + extra + 3.6;
      });
    }
    case "columns": {
      const columns = Math.min(count, 3);
      const inner = (width - (columns === 2 ? 4 : 5.2)) / columns;
      return gridHeight(block.items, columns, 0, (item) => stacked(item, inner) + 1.6);
    }
    case "flow": {
      const inner = (width - 3.6 * (count - 1)) / count - 2.8;
      return gridHeight(block.items, count, 0, (item) => stacked(item, inner) + 3.6);
    }
    case "stats": {
      const columns = narrow ? 1 : count === 2 || count === 4 ? 2 : 3;
      const inner = (width - 2.4 * (columns - 1)) / columns;
      return gridHeight(block.items, columns, 3, (item) => 8.6 + bodyHeight(item, inner));
    }
    case "timeline": {
      if (!narrow && count <= 5) {
        return gridHeight(block.items, count, 0, (item) => stacked(item, width / count - 2) + 2.6);
      }
      return sum(block.items, (item) =>
        narrow
          ? stacked(item, width - 3) + 1.4
          : Math.max(LABEL.line, bodyHeight(item, width - 24)) + 1.4,
      );
    }
    case "rows": {
      const inner = width - (block.ordered ? 6.7 : 0) - 2.4;
      return sum(block.items, (item) =>
        narrow
          ? stacked(item, inner) + 2.4
          : Math.max(labelHeight(item, inner / 3), bodyHeight(item, (inner * 2) / 3)) + 2.4,
      );
    }
  }
}

/** 格子に並べたときの高さ。段ごとに、いちばん背の高い項目が決める。 */
function gridHeight(
  items: readonly SlideItem[],
  columns: number,
  gap: number,
  heightOf: (item: SlideItem) => number,
): number {
  const rows = Math.ceil(items.length / columns);
  const heights = Array.from({ length: rows }, (_, row) =>
    Math.max(...items.slice(row * columns, (row + 1) * columns).map((item) => heightOf(item))),
  );
  return sum(heights, (height) => height) + gap * (rows - 1);
}

/** 名前の下に説明を置いたときの高さ。 */
function stacked(item: SlideItem, width: number): number {
  const body = bodyHeight(item, width);
  const image = item.image === null ? 0 : IMAGE_HEIGHT;
  return image + labelHeight(item, width) + (body === 0 ? 0 : body + 0.5);
}

function labelHeight(item: SlideItem, width: number): number {
  const text = mdastToString({ type: "paragraph", children: [...item.label] });
  return linesOf(text, width / LABEL.size) * LABEL.line;
}

function bodyHeight(item: SlideItem, width: number): number {
  return sum(item.body, (node) => nodeHeight(node, width));
}

function nodeHeight(node: RootContent, width: number): number {
  if (node.type === "list") {
    // 印のぶん字下げされ、項目ごとに少し間が空く。
    return sum(
      node.children,
      (item) => sum(item.children as RootContent[], (child) => nodeHeight(child, width - 3)) + 0.6,
    );
  }
  // 余白と、字を縮めた行の高さ。
  if (node.type === "code") return node.value.split("\n").length * 2.3 + 3.6;
  return linesOf(mdastToString(node), width / BODY.size) * BODY.line;
}

/** 折り返したあとの行数。 */
function linesOf(text: string, charactersPerLine: number): number {
  return Math.ceil(fullWidthLength(text) / Math.max(1, Math.floor(charactersPerLine)));
}

function sum<T>(values: readonly T[], of: (value: T) => number): number {
  return values.reduce((total, value) => total + of(value), 0);
}
