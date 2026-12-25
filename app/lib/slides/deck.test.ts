import { describe, expect, it } from "vitest";
import { footnoteNumbers, paginate, splitAttribution, titleTextOf, transcriptOf } from "./deck";
import { findOverfull } from "./overfull";
import { LAYOUT_SAMPLES, LAYOUT_SAMPLES_MARKDOWN } from "./layout-samples";
import { SAMPLE_SLIDE_MARKDOWN } from "./sample-deck";
import type { ContentPage, SlideDeck, SlidePage } from "./deck";
import type { Blockquote, Image, Root } from "mdast";
import { parseMarkdownBody } from "~/backend/services/markdown-body";
import { mapTree } from "~/backend/services/mdast-tree";

function deckOf(markdown: string): SlideDeck {
  return paginate(parseMarkdownBody(markdown).mdast);
}

/** 同期が画像に埋める寸法を、ここでも埋める (縦横比で置き方が決まるため)。 */
function withImageSize(mdast: Root, width: number, height: number): Root {
  return mapTree(mdast, (node) =>
    node.type === "image"
      ? ({ ...node, data: { hProperties: { width, height } } } satisfies Image)
      : node,
  );
}

function contentPages(deck: SlideDeck): readonly ContentPage[] {
  return deck.pages.filter((page): page is ContentPage => page.kind === "content");
}

function pageTitled(deck: SlideDeck, title: string): ContentPage {
  const page = contentPages(deck).find((each) => titleTextOf(each) === title);
  if (page === undefined) throw new Error(`no page titled ${title}`);
  return page;
}

describe("paginate: 見本のデッキ", () => {
  const deck = deckOf(SAMPLE_SLIDE_MARKDOWN);

  it("cuts the source into a cover, chapters, pages and references", () => {
    expect(deck.pages.map((page: SlidePage) => `${page.kind}:${titleTextOf(page)}`)).toEqual([
      "cover:",
      "chapter:動機",
      "content:なぜ自作するのか",
      "content:自分の言葉を、自分の場所から",
      "chapter:構成",
      "content:全体像",
      "content:同期の流れ",
      "content:置き場所の比較",
      "content:設計の拠り所",
      "content:入口のコード",
      "content:人気順の重み",
      "content:同期のしくみ",
      "content:使っているもの",
      "content:ご清聴ありがとうございました",
      "references:",
    ]);
    expect(deck.chapters).toBe(2);
  });

  /* 地の文は語り。スライドには出さず、そのページの発表者ノートに付ける。 */
  it("keeps narration out of the page and attaches it as notes", () => {
    const [cover, chapter] = deck.pages;
    expect(cover?.kind === "cover" && cover.notes).toHaveLength(1);
    expect(chapter?.kind === "chapter" && chapter.notes).toHaveLength(1);

    const page = pageTitled(deck, "なぜ自作するのか");
    expect(page.blocks.map((block) => block.node.type)).toEqual(["list"]);
    expect(page.notes).toHaveLength(1);
  });

  it("numbers the chapter each page belongs to", () => {
    expect(pageTitled(deck, "なぜ自作するのか").chapter).toBe(1);
    expect(pageTitled(deck, "全体像").chapter).toBe(2);
  });

  it.each([
    ["自分の言葉を、自分の場所から", "statement"],
    ["置き場所の比較", "table"],
    ["設計の拠り所", "quote"],
    ["入口のコード", "code"],
    ["なぜ自作するのか", "body"],
  ])("lays out 「%s」 as %s", (title, layout) => {
    expect(pageTitled(deck, title).layout).toBe(layout);
  });

  /*
   * 番号付きリストは 1 項目ずつ出す。「間」(`. . .`) はその先を 1 段遅らせる。
   * Alert は引用から組んだ別の塊で、大きな引用としては扱わない。
   */
  it("reveals ordered items one by one and pauses at `. . .`", () => {
    const page = pageTitled(deck, "同期の流れ");

    expect(page.blocks.map((block) => [block.node.type, block.step, block.itemSteps])).toEqual([
      ["list", 0, [0, 1, 2]],
      ["blockquote", 3, undefined],
    ]);
    expect(page.lastStep).toBe(3);
    expect(page.layout).toBe("body");
  });

  it("collects footnotes into the references page", () => {
    const references = deck.pages.at(-1);
    expect(references?.kind === "references" && references.footnotes).toHaveLength(1);
  });

  it("returns the same deck for the same source", () => {
    expect(deckOf(SAMPLE_SLIDE_MARKDOWN)).toEqual(deck);
  });
});

describe("paginate: 図の置き方は縦横比で決まる", () => {
  const withFigure = "## 構成\n\n![構成図](./a.png)\n\n- 1 つ目\n";

  it("stacks a landscape figure over the rest", () => {
    const mdast = withImageSize(parseMarkdownBody(withFigure).mdast, 1600, 900);
    const page = contentPages(paginate(mdast))[0];

    expect(page?.layout).toBe("figure-over");
    expect(page?.figure?.node.type).toBe("paragraph");
    // 図は塊の並びから外れる (置き場所が別なので)。
    expect(page?.blocks.map((block) => block.node.type)).toEqual(["list"]);
  });

  it("puts a portrait figure beside the rest", () => {
    const mdast = withImageSize(parseMarkdownBody(withFigure).mdast, 780, 1688);
    expect(contentPages(paginate(mdast))[0]?.layout).toBe("figure-beside");
  });

  /* 寸法が読めなかった図は横長として扱う (上下に積むほうが収まりやすい)。 */
  it("treats a figure of unknown size as landscape", () => {
    expect(contentPages(deckOf(withFigure))[0]?.layout).toBe("figure-over");
  });

  it("fills the page with a lone figure", () => {
    expect(contentPages(deckOf("## 構成\n\n![構成図](./a.png)\n"))[0]?.layout).toBe("figure");
  });

  /* 続けて並べた図は主役を決めず、1 つの並びに束ねる。 */
  it("gathers consecutive figures into a gallery", () => {
    const page = contentPages(deckOf("## 比べる\n\n![前](./a.png)\n\n![後](./b.png)\n"))[0];
    expect(page?.layout).toBe("gallery");
    expect(page?.figure).toBeNull();
    expect(page?.blocks.map((block) => block.form)).toEqual(["gallery"]);
  });

  /* 画像のほかに字のある段落は図ではなく語り。 */
  it("does not treat a paragraph with text around an image as a figure", () => {
    const page = contentPages(deckOf("## 構成\n\n図は ![構成図](./a.png) のとおり。\n"))[0];
    expect(page?.layout).toBe("statement");
    expect(page?.notes).toHaveLength(1);
  });
});

describe("paginate: 書いたものを黙って捨てない", () => {
  /* 表紙と章の扉は塊を持てない。そこに書いた塊は、題の無いページを起こして載せる。 */
  it("opens an untitled page for blocks written before any page heading", () => {
    const deck = deckOf("- 先に書いた列挙\n\n# 章\n\n- 扉の直後の列挙\n");

    expect(deck.pages.map((page) => page.kind)).toEqual(["cover", "content", "chapter", "content"]);
    expect(contentPages(deck).map((page) => titleTextOf(page))).toEqual(["", ""]);
  });

  /* 生の HTML は見た目の逃げ道になるので運ばない。区切り線はページを切らない。 */
  it("drops raw HTML and thematic breaks", () => {
    const page = contentPages(deckOf("## 題\n\n<div class='big'>x</div>\n\n---\n\n- 列挙\n"))[0];
    expect(page?.blocks.map((block) => block.node.type)).toEqual(["list"]);
  });

  /* `###` より深い見出しはページを切らず、ページの中の小見出しになる。 */
  it("keeps deeper headings inside the page", () => {
    const page = contentPages(deckOf("## 題\n\n### 小見出し\n\n- 列挙\n"))[0];
    expect(page?.blocks.map((block) => block.node.type)).toEqual(["heading", "list"]);
  });

  it("keeps link reference definitions for every page", () => {
    const deck = deckOf("## 題\n\n- [サイト][site]\n\n[site]: https://example.com/\n");
    expect(deck.definitions.map((definition) => definition.url)).toEqual(["https://example.com/"]);
  });
});

describe("findOverfull", () => {
  const items = (count: number, text = "項目"): string =>
    Array.from({ length: count }, (_, index) => `- ${text} ${String(index)}`).join("\n");
  const code = (lines: number): string =>
    ["```ts", ...Array.from({ length: lines }, () => "const a = 1;"), "```"].join("\n");

  it("finds nothing in the sample deck", () => {
    expect(findOverfull(deckOf(SAMPLE_SLIDE_MARKDOWN))).toEqual([]);
  });

  /* 数は、テーマの字の大きさで実物を測って決めた上限。ちょうどは通り、1 つ超えると出る。 */
  it("reports the page number and what overflows", () => {
    const deck = deckOf(
      `## 入る\n\n${items(7)}\n\n## 列挙が多い\n\n${items(8)}\n\n## 入る\n\n${code(9)}\n\n## コードが長い\n\n${code(10)}\n`,
    );

    expect(findOverfull(deck)).toEqual([
      { page: 3, reason: "8 list items (at most 7)" },
      { page: 5, reason: "10 lines of code (at most 9)" },
    ]);
  });

  /* 項目の数が少なくても、1 項目が長ければ折り返して入らなくなる。行数で見積もる。 */
  it("estimates wrapped lines, not only the number of items", () => {
    const long = "あ".repeat(40);

    expect(findOverfull(deckOf(`## 題\n\n${items(4, long)}\n`))).toEqual([]);
    expect(findOverfull(deckOf(`## 題\n\n${items(5, long)}\n`))).toEqual([
      { page: 2, reason: "10 lines of text (at most 8)" },
    ]);
  });

  /*
   * 横長の図の下に積むページは、下に置く量が増えるほど図が小さくなる。図が読める大きさで
   * 残る量に抑える。縦長の図の横に並べるページは高さを使えるので、もう少し置ける。
   */
  it("is stricter on a page that shares the space with a figure", () => {
    const under = `## 題\n\n![図](./a.png)\n\n${items(4)}\n`;
    expect(findOverfull(deckOf(under))).toEqual([
      { page: 2, reason: "4 list items (at most 3)" },
      { page: 2, reason: "4 lines of text (at most 3)" },
    ]);

    const beside = withImageSize(parseMarkdownBody(under).mdast, 780, 1688);
    expect(findOverfull(paginate(beside))).toEqual([]);
  });

  it("counts nested list items and table size", () => {
    const nested = `- 親\n${Array.from({ length: 7 }, (_, index) => `  - 子 ${String(index)}`).join("\n")}\n`;
    const table = `| a | b | c | d | e | f |\n| - | - | - | - | - | - |\n| 1 | 2 | 3 | 4 | 5 | 6 |\n`;
    const deck = deckOf(`## 入れ子\n\n${nested}\n## 表\n\n${table}`);

    expect(findOverfull(deck)).toEqual([
      { page: 2, reason: "8 list items (at most 7)" },
      { page: 3, reason: "6 table columns (at most 5)" },
    ]);
  });

  it("flags a title too long to stay on two lines", () => {
    expect(findOverfull(deckOf(`## ${"題".repeat(33)}\n\n- 列挙\n`))).toEqual([
      { page: 2, reason: "33 characters in the title (at most 32)" },
    ]);
    // 題だけのページは大きく真ん中に出すので、もっと入る。
    expect(findOverfull(deckOf(`## ${"題".repeat(60)}\n`))).toEqual([]);
    expect(findOverfull(deckOf(`## ${"題".repeat(61)}\n`))).toHaveLength(1);
  });
});

describe("transcriptOf / footnoteNumbers", () => {
  /* 間はスライドの時間の話。読み物に `. . .` を字として出さない。 */
  it("drops pause markers for the reading view and keeps everything else", () => {
    const mdast = parseMarkdownBody("## 題\n\n- 前\n\n. . .\n\n- 後\n\n語り。\n").mdast;
    const reading = transcriptOf(mdast);

    expect(reading.children.map((node) => node.type)).toEqual([
      "heading",
      "list",
      "list",
      "paragraph",
    ]);
    // 題 (h1) がページに在るので、原文の見出しは 1 段下げる。
    expect(reading.children[0]).toMatchObject({ depth: 3 });
    // 元の木は変えない。
    expect(mdast.children).toHaveLength(5);
  });

  it("numbers footnotes in the order of the references page", () => {
    const deck = deckOf("## 題\n\n- 一[^b]\n- 二[^a]\n\n[^a]: A\n[^b]: B\n");
    expect([...footnoteNumbers(deck)]).toEqual([
      ["a", 1],
      ["b", 2],
    ]);
  });
});

describe("間 (`. . .`) の置き場所", () => {
  /* 表紙や章の扉の直後に書いた間で、題も中身も無いページを起こさない。 */
  it("does not open a page for a pause written before any page", () => {
    const deck = deckOf(". . .\n\n# 章\n\n. . .\n\n## 題\n\n- 列挙\n");
    expect(deck.pages.map((page) => page.kind)).toEqual(["cover", "chapter", "content"]);
  });

  /* ページの末尾に書いた間は、その先に出すものが無い。何も出ない空送りを作らない。 */
  it("does not add an empty step for a trailing pause", () => {
    const page = contentPages(deckOf("## 題\n\n- 前\n\n. . .\n\n- 後\n\n. . .\n"))[0];
    expect(page?.blocks.map((block) => block.step)).toEqual([0, 1]);
    expect(page?.lastStep).toBe(1);
  });
});

describe("findOverfull: 置き方ごとの目安", () => {
  /* 引用だけのページは字を大きく出すので、入る量が少ない。 */
  it("is stricter on a page that shows a lone quote in large type", () => {
    const quote = (characters: number): string => `## 題\n\n> ${"あ".repeat(characters)}\n`;

    expect(findOverfull(deckOf(quote(100)))).toEqual([]);
    // 長い引用は、ふつうの字の大きさに落として読ませる。
    expect(findOverfull(deckOf(quote(101)))).toEqual([]);
    expect(contentPages(deckOf(quote(101)))[0]?.layout).toBe("body");
    expect(findOverfull(deckOf(quote(241)))).toEqual([
      { page: 2, reason: "9 lines of text (at most 8)" },
    ]);
  });

  /* Mermaid は図に組まれる。ソースの行数をコードの行数として数えない。 */
  it("does not count the source lines of a diagram as code", () => {
    const source = Array.from({ length: 20 }, (_, index) => `  a${String(index)} --> b`).join("\n");
    expect(
      findOverfull(deckOf(`## 図\n\n\`\`\`mermaid\nflowchart LR\n${source}\n\`\`\`\n`)),
    ).toEqual([]);
  });
});

describe("paginate: 見せる一文 (太字だけの段落)", () => {
  function first(markdown: string): ContentPage {
    const page = contentPages(deckOf(markdown))[0];
    if (page === undefined) throw new Error("no content page");
    return page;
  }

  /* 役は書いた場所で決まる。頭なら題に続く一文、末尾なら結論。 */
  it("reads the first line as the lead and the last as the takeaway", () => {
    const page = first("## 題\n\n**頭の一文**\n\n- 列挙\n\n**結論**\n");
    expect(page.lead?.children).toMatchObject([{ value: "頭の一文" }]);
    expect(page.takeaway?.children).toMatchObject([{ value: "結論" }]);
    expect(page.blocks.map((block) => block.node.type)).toEqual(["list"]);
  });

  it("keeps a page with only shown lines a statement", () => {
    const page = first("## 題\n\n**補足**\n");
    expect(page.layout).toBe("statement");
    expect(page.lead).not.toBeNull();
  });

  /* 間の先に書いた結論は、送るまで出ない。 */
  it("reveals the takeaway after a pause", () => {
    const page = first("## 題\n\n- 列挙\n\n. . .\n\n**結論**\n");
    expect(page.takeaway?.step).toBe(1);
    expect(page.lastStep).toBe(1);
  });

  /* 太字を含むだけの段落は、これまでどおり語り。 */
  it("still treats a paragraph with other text as narration", () => {
    const page = first("## 題\n\n**ここ**が大事です。\n");
    expect(page.lead).toBeNull();
    expect(page.notes).toHaveLength(1);
  });
});

describe("paginate: 画像だけの題とコードの対比", () => {
  it("fills the frame with an image written as the heading", () => {
    const mdast = parseMarkdownBody("## ![夜空](./a.png)\n\n**見に行こう**\n").mdast;
    const page = contentPages(paginate(withImageSize(mdast, 1600, 900)))[0];
    expect(page?.layout).toBe("bleed");
    expect(page?.title).toEqual([]);
    expect(page?.lead).not.toBeNull();
  });

  const fence = (line: string): string => `\`\`\`js\n${line}\n\`\`\`\n\n`;

  it("pairs two short code blocks, and leaves long ones stacked", () => {
    const forms = (line: string): readonly string[] | undefined =>
      contentPages(deckOf(`## 題\n\n${fence(line)}${fence(line)}`))[0]?.blocks.map(
        (block) => block.form,
      );
    expect(forms("a".repeat(40))).toEqual(["code-pair"]);
    expect(forms("a".repeat(41))).toEqual(["plain", "plain"]);
  });
});

describe("置き方の見本", () => {
  const pages = contentPages(deckOf(LAYOUT_SAMPLES_MARKDOWN));

  it("has one page per sample", () => {
    expect(pages).toHaveLength(LAYOUT_SAMPLES.length);
  });

  /* 形を足したのに見本へ足し忘れると、カタログに載らず書き手が気づけない。 */
  it("shows every form at least once", () => {
    expect(new Set(pages.flatMap((page) => page.blocks.map((block) => block.form)))).toEqual(
      new Set([
        "plain",
        "dialogue",
        "gallery",
        "code-pair",
        "cards",
        "columns",
        "rows",
        "flow",
        "timeline",
        "stats",
      ]),
    );
  });

  it("fits every sample on its page", () => {
    expect(findOverfull(deckOf(LAYOUT_SAMPLES_MARKDOWN))).toEqual([]);
  });

  it("warns when named items need more height than the page has", () => {
    const rows = Array.from({ length: 9 }, () => `- **名前** ${"あ".repeat(60)}`).join("\n");
    expect(findOverfull(deckOf(`## 題\n\n${rows}\n`))[0]?.reason).toMatch(/named items take \d+%/u);
  });
});

describe("paginate: 書いた順で置き場所が決まる", () => {
  const items = "- 1 つ目\n- 2 つ目\n- 3 つ目\n";
  const pageOf = (markdown: string, width: number, height: number): ContentPage | undefined =>
    contentPages(paginate(withImageSize(parseMarkdownBody(markdown).mdast, width, height)))[0];

  it("remembers whether the figure came first", () => {
    expect(pageOf(`## 題\n\n![図](./a.png)\n\n${items}`, 780, 1080)?.figureFirst).toBe(true);
    expect(pageOf(`## 題\n\n${items}\n![図](./a.png)\n`, 780, 1080)?.figureFirst).toBe(false);
  });

  /* 横長の図も、字が多ければ横へ逃がす。下に積むと図が潰れる。 */
  it("moves the text beside a landscape figure when there is a lot of it", () => {
    expect(pageOf(`## 題\n\n${items}\n![図](./a.png)\n`, 1600, 900)?.layout).toBe("figure-beside");
    expect(pageOf("## 題\n\n- 1 つ\n\n![図](./a.png)\n", 1600, 900)?.layout).toBe("figure-over");
    expect(pageOf(`## 題\n\n${items}\n![図](./a.png)\n`, 3000, 900)?.layout).toBe("figure-over");
  });

  /* 枠と形の違う画像を敷くと大きく切れる。収めて、一文を下に添える。 */
  it("does not crop a heading image that does not match the frame", () => {
    const portrait = pageOf("## ![絵](./a.png)\n\n**一文**\n", 780, 1080);
    expect([portrait?.layout, portrait?.lead, portrait?.takeaway === null]).toEqual([
      "figure",
      null,
      false,
    ]);
    expect(pageOf("## ![絵](./a.png)\n", 1600, 900)?.layout).toBe("bleed");
  });

  it("puts an image written before any heading on the cover", () => {
    const deck = deckOf("![絵](./a.png)\n\n## 題\n");
    expect(deck.pages.map((page) => page.kind)).toEqual(["cover", "content"]);
    expect(deck.pages[0]?.kind === "cover" && deck.pages[0].figure).not.toBeNull();
  });
});

describe("paginate: 人気のデッキにあって足りなかった形", () => {
  const first = (markdown: string): ContentPage | undefined => contentPages(deckOf(markdown))[0];
  const code = (lines: number): string =>
    `\`\`\`js\n${Array.from({ length: lines }, () => "a();").join("\n")}\n\`\`\`\n`;

  it("shows a list of sentences without markers", () => {
    const sentences = (markdown: string): unknown => {
      const block = first(markdown)?.blocks[0];
      return block?.form === "plain" && block.sentences;
    };
    expect(sentences("## 題\n\n- 文です。\n- これも文？\n")).toBe(true);
    expect(sentences("## 題\n\n- 文です。\n- 項目\n")).toBeUndefined();
  });

  it("puts tall code beside a list, and enlarges short code alone", () => {
    expect(first(`## 題\n\n- 説明\n\n${code(6)}`)?.layout).toBe("code-beside");
    expect(first(`## 題\n\n- 説明\n\n${code(5)}`)?.layout).toBe("body");
    expect(first(`## 題\n\n${code(8)}`)?.layout).toBe("code");
    expect(first(`## 題\n\n${code(9)}`)?.layout).toBe("body");
  });

  it("gives a lone alert the whole page", () => {
    expect(first("## 題\n\n> [!NOTE]\n> 注意\n")?.layout).toBe("callout");
  });

  /* 語りの中の参照は、スライドに番号が出ない。出典だけ出しても行き場が無い。 */
  it("lists only the footnotes shown on the page", () => {
    const page = first("## 題\n\n**結論**[^a]\n\n語り。[^b]\n\n[^a]: 甲\n\n[^b]: 乙\n");
    expect(page?.sources.map((source) => source.identifier)).toEqual(["a"]);
  });

  it("separates who said a quote from the quote", () => {
    const quoteOf = (markdown: string): Blockquote => {
      const node = first(markdown)?.blocks[0]?.node;
      if (node?.type !== "blockquote") throw new Error("not a quote");
      return node;
    };
    const { body, attribution } = splitAttribution(quoteOf("## 題\n\n> 言葉\n>\n> — 誰か\n"));
    expect([body.children.length, attribution]).toEqual([1, "誰か"]);
    expect(splitAttribution(quoteOf("## 題\n\n> 言葉\n")).attribution).toBeNull();
  });
});

describe("paginate: 短いリストだけのページ", () => {
  const roomyIn = (markdown: string): unknown => {
    const block = contentPages(deckOf(markdown))[0]?.blocks[0];
    return block?.form === "plain" && block.roomy;
  };

  it("enlarges a few short items, but not many, long or accompanied ones", () => {
    expect(roomyIn("## 題\n\n- 甲\n- 乙\n")).toBe(true);
    expect(roomyIn("## 題\n\n- 甲\n- 乙\n- 丙\n- 丁\n- 戊\n")).toBeUndefined();
    expect(roomyIn(`## 題\n\n- ${"あ".repeat(23)}\n`)).toBeUndefined();
    expect(roomyIn("## 題\n\n- 甲\n\n![図](./a.png)\n")).toBeUndefined();
  });
});
