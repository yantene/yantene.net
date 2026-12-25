import { toString as mdastToString } from "mdast-util-to-string";
import { fullWidthLength } from "./text-width";
import { formOf, isImageParagraph, namedItemsOf } from "./item-forms";
import type { ItemForm, SlideItem } from "./item-forms";
import type {
  Blockquote,
  Code,
  Definition,
  FootnoteDefinition,
  Heading,
  Image,
  Nodes,
  List,
  Paragraph,
  PhrasingContent,
  Root,
  RootContent,
} from "mdast";

/*
 * スライドの原文 (記事と同じ MDAST) をページに切り、意味の語彙に当てる (ADR 0058)。
 *
 * **原文に書いてよいのは意味だけ。** 配置・大きさ・色・トランジションの指定は持たない。
 * どのページにどう置くかは、ここが意味と中身の形から決める。同じ原文からは必ず同じ
 * デッキができる (時計も乱数も読まない)。
 *
 * | Markdown             | スライドでの姿                                         |
 * | -------------------- | ------------------------------------------------------ |
 * | `#`                  | 章の扉                                                 |
 * | `##`                 | 1 ページ。見出しがページの題                           |
 * | 地の文の段落         | 語り (発表者ノート)。スライドには出ない                |
 * | `-` のリスト         | 箇条書き                                               |
 * | `1.` のリスト        | 1 項目ずつ出す                                         |
 * | 画像だけの段落       | 図。置き方は縦横比で決まる                             |
 * | 表・引用・Alert・コード・数式 | そのまま 1 つの塊                             |
 * | 脚注の定義           | 最後の References のページ                             |
 * | `. . .`              | 間。ここで一度止める                                   |
 * | 太字だけの段落       | 見せる一文。頭に書けば題の下、末尾に書けば結論         |
 * | `**名前** 説明` のリスト | カード・列・行・流れ・年表・数字 (`item-forms.ts`) |
 * | 続けて並べた画像     | 画像の並び                                             |
 * | 続けて並べたコード   | 左右の対比 (行が短いとき)                              |
 * | 画像だけの `##`      | 画像を枠いっぱいに                                     |
 *
 * サーバー (同期のときの量の検査、ページの loader) とブラウザの両方から呼ぶので、
 * `app/lib/` に置く。
 */

/**
 * ページの置き方。**書き手は選べない** (中身の形から決まる)。
 *
 * - `statement`: 題と、見せる一文だけ。一言のページ
 * - `bleed`: 題の代わりに画像。枠いっぱいに敷く
 * - `figure`: 図 1 つだけ。残りの高さを図に全部渡す
 * - `figure-over`: 横長の図と、ほかの塊。上下に積む
 * - `figure-beside`: 縦長の図と、ほかの塊。左右に並べる
 * - `gallery`: 画像の並びだけ
 * - `quote`: 短い引用だけ。引用を大きく
 * - `callout`: Alert だけ。枠を外して大きく
 * - `code`: 短いコードだけ。コードを大きく
 * - `code-beside`: 長めのコードと箇条書き。左右に並べる
 * - `table`: 表だけ。表を中央に
 * - `diagram`: 図式 (Mermaid) か数式だけ。真ん中に
 * - `items`: 名前の付いた項目の並びだけ。残りの高さの真ん中に
 * - `body`: それ以外。上から順に並べる
 */
export type SlideLayout =
  | "statement"
  | "bleed"
  | "figure"
  | "figure-over"
  | "figure-beside"
  | "gallery"
  | "quote"
  | "callout"
  | "code"
  | "code-beside"
  | "table"
  | "diagram"
  | "items"
  | "body";

interface BlockBase {
  /** 塊の元になったノード。いくつかを束ねた塊では、その先頭。 */
  readonly node: RootContent;
  /** この塊が出る段。0 はページを開いたときから見えている。 */
  readonly step: number;
  /**
   * 番号付きリストのときだけ、項目ごとの段 (項目の数だけ並ぶ)。
   * 順序のあるものは順に語るので、1 項目ずつ出す。
   */
  readonly itemSteps?: readonly number[];
}

/** 記事と同じ描き方で、そのまま置く塊。 */
export interface PlainBlock extends BlockBase {
  readonly form: "plain";
  /** 文だけが並ぶリストか。項目の印を出さず、文として見せる。 */
  readonly sentences?: boolean;
  /** 短い項目が少しだけ並ぶ、ページに 1 つきりのリストか。字を大きくして余白を埋める。 */
  readonly roomy?: boolean;
}

/** 名前の付いた項目の並び。 */
export interface ItemsBlock extends BlockBase {
  readonly form: ItemForm;
  readonly items: readonly SlideItem[];
  readonly ordered: boolean;
}

/** 続けて並べた画像。 */
export interface GalleryBlock extends BlockBase {
  readonly form: "gallery";
  readonly figures: readonly Paragraph[];
}

/** 左右に並べて比べるコード 2 つ。 */
export interface CodePairBlock extends BlockBase {
  readonly form: "code-pair";
  readonly codes: readonly [Code, Code];
}

/** ページに置く塊 1 つ。`form` が、どの部品で描くかを言う。 */
export type SlideBlock = PlainBlock | ItemsBlock | GalleryBlock | CodePairBlock;

/** 見せる一文 (太字だけの段落)。 */
export interface SlideLine {
  readonly children: readonly PhrasingContent[];
  readonly step: number;
}

export interface CoverPage {
  readonly kind: "cover";
  /** 最初の見出しより前に置いた画像。題の脇に出す。 */
  readonly figure: PlainBlock | null;
  /** 最初の見出しより前に書いた地の文。表紙で話すこと。 */
  readonly notes: readonly RootContent[];
}

export interface ChapterPage {
  readonly kind: "chapter";
  readonly title: readonly PhrasingContent[];
  /** 何番目の章か (1 始まり)。 */
  readonly chapter: number;
  readonly notes: readonly RootContent[];
}

export interface ContentPage {
  readonly kind: "content";
  /** ページの題。最初の見出しより前に塊を書いたときだけ空になる。 */
  readonly title: readonly PhrasingContent[];
  /** 属している章 (1 始まり)。章を切っていないデッキでは 0。 */
  readonly chapter: number;
  readonly layout: SlideLayout;
  /** 題の下に出す一文。最初の塊として書いた太字だけの段落。 */
  readonly lead: SlideLine | null;
  /** 下端に出す結論の一文。最後の塊として書いた太字だけの段落。 */
  readonly takeaway: SlideLine | null;
  /** 置き方が図を別に扱うとき (`bleed` と `figure*`) の図。 */
  readonly figure: PlainBlock | null;
  /** 図をほかの塊より先に置くか。**書いた順**で、左右と上下のどちら側に出るかが決まる。 */
  readonly figureFirst: boolean;
  /** 図を除いた塊。書いた順。 */
  readonly blocks: readonly SlideBlock[];
  /** このページに出る脚注。下端に小さく出す。 */
  readonly sources: readonly FootnoteDefinition[];
  /** 最後の段の番号。0 なら止まるところが無い。 */
  readonly lastStep: number;
  readonly notes: readonly RootContent[];
}

export interface ReferencesPage {
  readonly kind: "references";
  readonly footnotes: readonly FootnoteDefinition[];
}

export type SlidePage = CoverPage | ChapterPage | ContentPage | ReferencesPage;

export interface SlideDeck {
  readonly pages: readonly SlidePage[];
  /** 章の数。扉が「全体の中の位置」を出すのに使う。 */
  readonly chapters: number;
  /**
   * リンクの参照定義 (`[名前]: URL`)。ページごとに描くとき、参照が切れないよう
   * どのページにも添える。
   */
  readonly definitions: readonly Definition[];
}

/** 横長とみなす縦横比 (幅 ÷ 高さ) の下限。これ未満は縦長として左右に並べる。 */
const LANDSCAPE_RATIO = 1.2;

/** 寸法の読めない画像に当てる縦横比。上下に積むほうが、どんな図でも収まりやすい。 */
const UNKNOWN_RATIO = 3;

/** 全幅の 1 行に入る字数 (全角)。 */
const FULL_LINE = 30;

/** これより横に長い図は、半分の幅に入れると読めなくなる。必ず上下に積む。 */
const PANORAMIC_RATIO = 2.2;

/** 図の下に積んでも図が小さくならない、字の行数。これを超えたら左右に並べる。 */
const LINES_UNDER_FIGURE = 2;

/** 枠 (16:9) いっぱいに敷いても、ほとんど切れない縦横比の範囲。 */
const FRAME_RATIOS = { min: 1.55, max: 2 };

/** 大きく見せる引用の字数の上限。これより長い引用は、ふつうの字の大きさで読ませる。 */
const SHORT_QUOTE = 100;

/** 字を大きくしてよいリストの上限。どの項目も 1 行に収まる量にする。 */
const ROOMY_LIST = { items: 4, width: 22 };

/** 大きく見せるコードの上限。 */
const LARGE_CODE = { lines: 8, width: 46 };

/** 箇条書きの下に積むより、横に並べたほうがよいコードの行数の下限。 */
const TALL_CODE_LINES = 6;

/** コードを左右に並べてよい、1 行の字数の上限。これより長いと折り返して読めなくなる。 */
const PAIRABLE_CODE_WIDTH = 40;

/** 「間」の印。Pandoc と同じ書き方。 */
const PAUSE_PATTERN = /^\.\s\.\s\.$/;

/** 組み立て途中のページ。 */
interface Draft {
  readonly kind: "cover" | "chapter" | "content";
  readonly title: readonly PhrasingContent[];
  readonly chapter: number;
  readonly blocks: PlainBlock[];
  readonly notes: RootContent[];
  step: number;
}

/**
 * MDAST をデッキに切る。
 *
 * 表紙は必ず 1 枚目に立つ (題と発表の場はフロントマターが持つので、ここでは殻だけ)。
 * 脚注があれば、最後に References のページを 1 枚足す。
 */
export function paginate(mdast: Root): SlideDeck {
  const drafts: Draft[] = [draft("cover", [], 0)];
  const footnotes: FootnoteDefinition[] = [];
  const definitions: Definition[] = [];
  let chapters = 0;

  for (const node of mdast.children) {
    const current = drafts.at(-1) ?? draft("cover", [], 0);
    if (node.type === "heading" && node.depth === 1) {
      chapters += 1;
      drafts.push(draft("chapter", node.children, chapters));
    } else if (node.type === "heading" && node.depth === 2) {
      drafts.push(draft("content", node.children, chapters));
    } else if (node.type === "footnoteDefinition") {
      footnotes.push(node);
    } else if (node.type === "definition") {
      definitions.push(node);
    } else {
      place(node, current, drafts);
    }
  }

  return {
    pages: [
      ...drafts.map((each) => finish(each, footnotes)),
      ...(footnotes.length === 0 ? [] : [{ kind: "references" as const, footnotes }]),
    ],
    chapters,
    definitions,
  };
}

function draft(kind: Draft["kind"], title: readonly PhrasingContent[], chapter: number): Draft {
  return { kind, title, chapter, blocks: [], notes: [], step: 0 };
}

/**
 * 見出しでも定義でもないノードを、いまのページに置く。
 *
 * 表紙と章の扉は塊を持てない。そこに塊を書いたら、題の無いページを 1 枚起こして載せる
 * (捨てない。書いたものが黙って消えるほうが困る)。
 */
function place(node: RootContent, current: Draft, drafts: Draft[]): void {
  if (isNarration(node)) {
    current.notes.push(node);
    return;
  }
  // 生の HTML は見た目の逃げ道になるので運ばない。区切り線はページを切らない (切るのは見出し)。
  if (node.type === "html" || node.type === "thematicBreak") return;

  if (isPause(node)) {
    // 間は、塊の置けるページの中でだけ意味を持つ。表紙や扉の直後に書いた間でページを起こさない。
    if (current.kind === "content") current.step += 1;
    return;
  }

  // 表紙の絵。1 枚目だけを題の脇に置く。
  if (current.kind === "cover" && current.blocks.length === 0 && isImageParagraph(node)) {
    current.blocks.push({ form: "plain", node, step: 0 });
    return;
  }

  const page = current.kind === "content" ? current : draft("content", [], current.chapter);
  if (page !== current) drafts.push(page);
  page.blocks.push(blockOf(node, page));
}

/** 塊にし、番号付きリストなら項目ごとに段を進める。 */
function blockOf(node: RootContent, page: Draft): PlainBlock {
  if (!isOrderedList(node)) return { form: "plain", node, step: page.step };

  const first = page.step;
  const itemSteps = node.children.map((_, index) => first + index);
  page.step = itemSteps.at(-1) ?? first;
  return { form: "plain", node, step: first, itemSteps };
}

function finish(page: Draft, footnotes: readonly FootnoteDefinition[]): SlidePage {
  if (page.kind === "cover") {
    return { kind: "cover", figure: page.blocks[0] ?? null, notes: page.notes };
  }
  if (page.kind === "chapter") {
    return { kind: "chapter", title: page.title, chapter: page.chapter, notes: page.notes };
  }

  const { lead, takeaway, rest } = takeLines(page.blocks);
  const bleed = titleFigureOf(page.title);
  const figures = rest.filter((block) => isImageParagraph(block.node));
  const figure = bleed ?? (figures.length === 1 ? (figures[0] ?? null) : null);
  const others = rest.filter((block) => block !== figure);
  const layoutWithFigure = figure === null ? null : figureLayoutOf(figure, others, bleed !== null);
  const codeBeside = figure === null && isCodeBesideList(others);
  const narrow = layoutWithFigure === "figure-beside" || codeBeside;
  const blocks = enlarged(formed(others, { narrow }), figure === null);
  // 題の代わりの画像を収めて見せるときは、一文を画像の下に添える (上に置くと題に見える)。
  const captioned = bleed !== null && layoutWithFigure === "figure" && takeaway === null;

  return {
    kind: "content",
    // 題が画像だけなら、画像は図として扱い、題は空にする (同じ画像を 2 度出さない)。
    title: bleed === null ? page.title : [],
    chapter: page.chapter,
    layout: codeBeside ? "code-beside" : (layoutWithFigure ?? layoutOf(blocks)),
    lead: captioned ? null : lead,
    takeaway: captioned ? lead : takeaway,
    figure,
    figureFirst: figure !== null && (figure === bleed || figure === rest[0]),
    blocks,
    sources: sourcesOf(page, footnotes),
    // 最後の塊が出る段まで。ページの末尾に書いた間で、何も出ない空送りを作らない。
    lastStep: Math.max(0, ...page.blocks.map((block) => block.itemSteps?.at(-1) ?? block.step)),
    notes: page.notes,
  };
}

/** ページに出る字が参照している脚注。語りの中の参照は、スライドに番号が出ないので数えない。 */
function sourcesOf(
  page: Draft,
  footnotes: readonly FootnoteDefinition[],
): readonly FootnoteDefinition[] {
  const shown: Nodes[] = [...page.title, ...page.blocks.map((block) => block.node)];
  const referenced = new Set(shown.flatMap((node) => footnoteReferencesIn(node)));
  return footnotes.filter((footnote) => referenced.has(footnote.identifier));
}

function footnoteReferencesIn(node: Nodes): readonly string[] {
  if (node.type === "footnoteReference") return [node.identifier];
  return "children" in node ? node.children.flatMap((child) => footnoteReferencesIn(child)) : [];
}

/**
 * 見せる一文を、ページの頭と末尾から取り分ける。
 *
 * 役は書いた場所で決まる。最初の塊なら題に続く一文、最後の塊なら結論。間に挟まった
 * ものは取り分けず、書いた場所にそのまま出す。
 */
function takeLines(blocks: readonly PlainBlock[]): {
  readonly lead: SlideLine | null;
  readonly takeaway: SlideLine | null;
  readonly rest: readonly PlainBlock[];
} {
  const lead = lineOf(blocks[0]);
  const afterLead = lead === null ? blocks : blocks.slice(1);
  const takeaway = lineOf(afterLead.at(-1));
  return { lead, takeaway, rest: takeaway === null ? afterLead : afterLead.slice(0, -1) };
}

function lineOf(block: PlainBlock | undefined): SlideLine | null {
  if (block === undefined || !isShownLine(block.node)) return null;
  const children = block.node.children.flatMap((child) =>
    child.type === "strong" ? child.children : [child],
  );
  return { children, step: block.step };
}

/** 題が画像 1 つだけなら、その画像を図の塊にする。 */
function titleFigureOf(title: readonly PhrasingContent[]): PlainBlock | null {
  const node: Paragraph = { type: "paragraph", children: [...title] };
  return isImageParagraph(node) ? { form: "plain", node, step: 0 } : null;
}

/** 塊に形を当てる。続けて並んだ画像とコードは 1 つに束ねる。 */
function formed(
  blocks: readonly PlainBlock[],
  { narrow }: { readonly narrow: boolean },
): readonly SlideBlock[] {
  const done: SlideBlock[] = [];
  for (const block of blocks) {
    const previous = done.at(-1);
    const merged = previous === undefined || narrow ? null : merge(previous, block);
    if (merged === null) done.push(itemsBlockOf(block, narrow) ?? withSentences(block));
    else done[done.length - 1] = merged;
  }
  return done;
}

/** 項目がどれも 1 つの文 (「。」などで終わる) なら、箇条書きではなく文の並びとして見せる。 */
function withSentences(block: PlainBlock): PlainBlock {
  const { node } = block;
  if (node.type !== "list" || node.ordered === true) return block;
  const sentences = node.children.every(
    (item) =>
      item.children.length === 1 &&
      item.children[0]?.type === "paragraph" &&
      typeof item.checked !== "boolean" &&
      /[。．.!?！？」』”]$/u.test(mdastToString(item).trim()),
  );
  return sentences ? { ...block, sentences } : block;
}

/** ページに 1 つきりの短いリストに、字を大きくする印を付ける。 */
function enlarged(blocks: readonly SlideBlock[], hasWholePage: boolean): readonly SlideBlock[] {
  const [only] = blocks;
  if (!hasWholePage || blocks.length !== 1 || only?.form !== "plain") return blocks;
  if (only.node.type !== "list" || only.node.children.length > ROOMY_LIST.items) return blocks;
  const short = only.node.children.every(
    (item) =>
      item.children.length === 1 && fullWidthLength(mdastToString(item)) <= ROOMY_LIST.width,
  );
  return short ? [{ ...only, roomy: true }] : blocks;
}

/** 長めのコード 1 つと箇条書き 1 つだけか。積むと入らないので、左右に並べる。 */
function isCodeBesideList(blocks: readonly PlainBlock[]): boolean {
  const code = blocks.find((block) => isPairableCode(block.node))?.node;
  return (
    blocks.length === 2 &&
    blocks.some((block) => block.node.type === "list") &&
    code?.type === "code" &&
    code.value.split("\n").length >= TALL_CODE_LINES
  );
}

/** 同じ段で隣り合う画像どうし・コードどうしを束ねる。束ねられなければ null。 */
function merge(previous: SlideBlock, block: PlainBlock): SlideBlock | null {
  if (previous.step !== block.step) return null;
  if (isImageParagraph(block.node)) {
    if (previous.form === "gallery") {
      return { ...previous, figures: [...previous.figures, block.node] };
    }
    if (previous.form === "plain" && isImageParagraph(previous.node)) {
      return { ...previous, form: "gallery", figures: [previous.node, block.node] };
    }
    return null;
  }
  if (previous.form === "plain" && isPairableCode(previous.node) && isPairableCode(block.node)) {
    return { ...previous, form: "code-pair", codes: [previous.node, block.node] };
  }
  return null;
}

function isDiagram(node: RootContent): boolean {
  return node.type === "math" || (node.type === "code" && node.lang === "mermaid");
}

function isLargeCode(node: RootContent): boolean {
  if (node.type !== "code" || node.lang === "mermaid") return false;
  const lines = node.value.split("\n");
  return lines.length <= LARGE_CODE.lines && lines.every((line) => line.length <= LARGE_CODE.width);
}

function isPairableCode(node: RootContent): node is Code {
  return (
    node.type === "code" &&
    node.lang !== "mermaid" &&
    node.value.split("\n").every((line) => line.length <= PAIRABLE_CODE_WIDTH)
  );
}

function itemsBlockOf(block: PlainBlock, narrow: boolean): ItemsBlock | null {
  if (block.node.type !== "list") return null;
  const items = namedItemsOf(block.node);
  if (items === null) return null;
  const ordered = isOrderedList(block.node);
  return { ...block, form: formOf(items, { ordered, narrow }), items, ordered };
}

/** 図を主役にするページの置き方。ほかの塊との並べ方は縦横比で決める。 */
function figureLayoutOf(
  figure: PlainBlock,
  others: readonly PlainBlock[],
  isTitle: boolean,
): SlideLayout {
  const ratio = figureRatio(figure.node);
  if (others.length === 0) {
    const fillsFrame = ratio >= FRAME_RATIOS.min && ratio <= FRAME_RATIOS.max;
    return isTitle && fillsFrame ? "bleed" : "figure";
  }
  if (ratio < LANDSCAPE_RATIO) return "figure-beside";
  // 表やコードは幅が要る。字だけなら、多いときに左右へ逃がす。
  const lines = others.reduce((total, { node }) => total + linesBeside(node), 0);
  return ratio <= PANORAMIC_RATIO && lines > LINES_UNDER_FIGURE ? "figure-beside" : "figure-over";
}

/** 図の横に置ける塊が取る、おおよその行数。幅の要る塊は並べないので 0。 */
function linesBeside(node: RootContent): number {
  if (node.type === "blockquote") return LINES_UNDER_FIGURE + 1;
  if (node.type !== "list") return 0;
  return node.children.reduce(
    (total, item) => total + item.children.reduce((lines, child) => lines + linesOf(child), 0),
    0,
  );
}

/** 図の下に全幅で積んだときに取る行数。 */
function linesOf(node: RootContent): number {
  if (node.type === "list") return linesBeside(node);
  return Math.ceil(fullWidthLength(mdastToString(node)) / FULL_LINE);
}

/** 図を主役にしないページの置き方。 */
function layoutOf(blocks: readonly SlideBlock[]): SlideLayout {
  if (blocks.length === 0) return "statement";
  if (blocks.every((block) => "items" in block)) return "items";

  const only = blocks.length === 1 ? blocks[0] : undefined;
  if (only?.form === "gallery") return "gallery";
  if (only?.node.type === "blockquote") {
    if (isAlert(only.node)) return "callout";
    return mdastToString(only.node).length <= SHORT_QUOTE ? "quote" : "body";
  }
  if (only !== undefined && isLargeCode(only.node)) return "code";
  if (only?.node.type === "table") return "table";
  if (only !== undefined && isDiagram(only.node)) return "diagram";
  return "body";
}

/** 地の文の段落。図だけの段落と「間」と、見せる一文は語りではない。 */
function isNarration(node: RootContent): node is Paragraph {
  return (
    node.type === "paragraph" && !isImageParagraph(node) && !isPause(node) && !isShownLine(node)
  );
}

/** 太字だけでできた段落。「ここは声だけでなく字でも見せる」という書き手の合図。 */
function isShownLine(node: RootContent): node is Paragraph {
  return (
    node.type === "paragraph" &&
    node.children.some((child) => child.type === "strong") &&
    node.children.every(
      (child) =>
        child.type === "strong" ||
        child.type === "break" ||
        child.type === "footnoteReference" ||
        (child.type === "text" && child.value.trim() === ""),
    )
  );
}

function isPause(node: RootContent): boolean {
  return node.type === "paragraph" && PAUSE_PATTERN.test(mdastToString(node).trim());
}

/** 図の段落から画像を取り出す。画像のほかに字があれば図ではない。 */
export function imageOf(node: Paragraph): Image | undefined {
  const meaningful = node.children.filter(
    (child) => !(child.type === "text" && child.value.trim() === ""),
  );
  const only = meaningful.length === 1 ? meaningful[0] : undefined;
  return only?.type === "image" ? only : undefined;
}

function isOrderedList(node: RootContent): node is List {
  return node.type === "list" && node.ordered === true;
}

/** Alert (`> [!NOTE]`) は引用から組んだ別の塊。大きな引用としては扱わない。 */
export function isAlert(node: RootContent): boolean {
  return node.data !== undefined && "hName" in node.data;
}

/**
 * 図の縦横比 (幅 ÷ 高さ)。寸法は同期のときに画像へ埋めてある (記事の画像と同じ処理)。
 */
export function figureRatio(node: RootContent): number {
  if (node.type !== "paragraph") return UNKNOWN_RATIO;
  const properties: unknown = imageOf(node)?.data?.hProperties;
  if (typeof properties !== "object" || properties === null) return UNKNOWN_RATIO;

  const { width, height } = properties as { width?: unknown; height?: unknown };
  if (typeof width !== "number" || typeof height !== "number" || height <= 0) return UNKNOWN_RATIO;
  return width / height;
}

/** 引用の最後の段落が「— 名前」なら、誰の言葉かとして取り分ける。 */
export function splitAttribution(quote: Blockquote): {
  readonly body: Blockquote;
  readonly attribution: string | null;
} {
  const last = quote.children.at(-1);
  const text = last?.type === "paragraph" ? mdastToString(last).trim() : "";
  if (quote.children.length < 2 || !/^[—–―]/u.test(text)) return { body: quote, attribution: null };
  return {
    body: { ...quote, children: quote.children.slice(0, -1) },
    attribution: text.replace(/^[—–―\s]+/u, ""),
  };
}

/** 章の題。章を切っていないページ (0) では空。 */
export function chapterTitleOf(deck: SlideDeck, chapter: number): readonly PhrasingContent[] {
  const found = deck.pages.find((page) => page.kind === "chapter" && page.chapter === chapter);
  return found?.kind === "chapter" ? found.title : [];
}

/** ページの題を素の字にする。一覧や `<title>`、読み上げ用。 */
export function titleTextOf(page: SlidePage): string {
  if (page.kind === "cover" || page.kind === "references") return "";
  return mdastToString({ type: "paragraph", children: [...page.title] });
}

/**
 * 読み物として描くための原文。スライドの下に置く。
 *
 * - 「間」の印 (`. . .`) を除く。間はスライドの時間の話で、上から下へ読む文章には意味が無い。
 *   残すと `. . .` が字としてそのまま出る
 * - 見出しを 1 段下げる。原文の `#` は章だが、ページの中には題 (h1) が既に在る。そのまま
 *   描くと、題より大きな見出しが何度も出て、見出しの階層も壊れる
 */
export function transcriptOf(mdast: Root): Root {
  return {
    ...mdast,
    children: mdast.children
      .filter((node) => !isPause(node))
      .map((node) => (node.type === "heading" ? demoted(node) : node)),
  };
}

function demoted(heading: Heading): Heading {
  const depth = Math.min(heading.depth + 1, 6) as Heading["depth"];
  return { ...heading, depth };
}

/**
 * 脚注の番号。References のページに並ぶ順 (定義を書いた順) で 1 から振る。
 * スライドの中の参照を、リンクではなく番号だけで出すために使う。
 */
export function footnoteNumbers(deck: SlideDeck): ReadonlyMap<string, number> {
  const references = deck.pages.find((page) => page.kind === "references");
  const footnotes = references?.kind === "references" ? references.footnotes : [];
  return new Map(footnotes.map((footnote, index) => [footnote.identifier, index + 1]));
}
