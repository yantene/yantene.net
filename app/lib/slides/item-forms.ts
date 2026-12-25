import { toString as mdastToString } from "mdast-util-to-string";
import type { List, ListItem, Paragraph, PhrasingContent, RootContent } from "mdast";

/*
 * 「太字の名前 + 説明」が並ぶリストを、どの形で見せるかを決める (ADR 0058)。
 *
 * ```md
 * - **D1** メタデータを持つ
 * - **R2** 本文と画像を持つ
 * ```
 *
 * 記事としてはふつうの箇条書きのまま読める。スライドでは項目に名前があるので、
 * カードや列に組める。**どの形にするかは書き手が選ばず、中身から決まる。**
 *
 * | 中身                                       | 形         |
 * | ------------------------------------------ | ---------- |
 * | 説明がすべて台詞 (「」で囲んである)       | `dialogue` |
 * | 名前がすべて日付・時刻                     | `timeline` |
 * | 名前がすべて数値                           | `stats`    |
 * | 番号付きで、説明が短い                     | `flow`     |
 * | 番号なしで、説明が短い (画像があってもよい) | `cards`    |
 * | 番号なしで、説明に列挙やコードを持つ       | `columns`  |
 * | 上に当てはまらない (数が多い、説明が長い)  | `rows`     |
 */

export type ItemForm = "dialogue" | "cards" | "columns" | "rows" | "flow" | "timeline" | "stats";

/** 名前の付いた項目 1 つ。 */
export interface SlideItem {
  /** 名前 (項目の頭の太字)。 */
  readonly label: readonly PhrasingContent[];
  /** 名前に続く説明。無ければ空。 */
  readonly body: readonly RootContent[];
  /** 項目に添えた画像。最初の 1 枚だけを別に扱う (残りは説明の中に出る)。 */
  readonly image: Paragraph | null;
}

/** 説明が「短い」とみなす字数の上限。カードの幅で 4 行ほどに収まる量。 */
const SHORT_BODY = 48;

const NARROW_BODY = 36;

const MAX_CARDS = 6;
const MAX_COLUMNS = 3;
const MAX_FLOW = 5;
/** 流れに組める説明の量。項目が増えるほど 1 つの幅が狭まるので、数との積で見る。 */
const FLOW_CAPACITY = 120;
const MAX_STATS = 6;

/** 名前と説明の間に書かれがちな区切り。形にすると要らなくなるので落とす。 */
const LEADING_SEPARATOR = /^[\s:：、,–—-]+/u;

/**
 * リストの全項目が名前を持つなら、その並びを返す。1 つでも欠ければ null (ふつうの箇条書き)。
 *
 * 番号なしのリストでは説明も要る。名前だけの項目は「強調した箇条書き」と見分けが付かない。
 * 番号付きなら名前だけでもよい (「聞く → 作る → 確かめる」は、それで手順になっている)。
 */
export function namedItemsOf(list: List): readonly SlideItem[] | null {
  if (list.children.length < 2) return null;

  const items = list.children.map((item) => namedItemOf(item));
  const named = items.filter((item) => item !== null);
  if (named.length !== items.length) return null;
  if (list.ordered !== true && named.some((item) => isBare(item))) return null;
  return named;
}

function isBare(item: SlideItem): boolean {
  return item.body.length === 0 && item.image === null;
}

function namedItemOf(item: ListItem): SlideItem | null {
  const [first, ...others] = item.children;
  // チェックボックスの付いた項目は「済んだかどうか」を言っている。形を変えると印が消える。
  if (first?.type !== "paragraph" || typeof item.checked === "boolean") return null;

  const [label, ...rest] = first.children;
  if (label?.type !== "strong") return null;

  const opening = withoutLeadingSeparator(rest);
  const body: readonly RootContent[] = [
    ...(opening.length === 0 ? [] : [{ type: "paragraph" as const, children: [...opening] }]),
    ...others,
  ];
  const image = body.find((node): node is Paragraph => isImageParagraph(node)) ?? null;
  return { label: label.children, body: body.filter((node) => node !== image), image };
}

function withoutLeadingSeparator(nodes: readonly PhrasingContent[]): readonly PhrasingContent[] {
  const [head, ...tail] = nodes;
  if (head === undefined) return [];
  if (head.type === "break") return withoutLeadingSeparator(tail);
  if (head.type !== "text") return nodes;

  const value = head.value.replace(LEADING_SEPARATOR, "");
  return value === "" ? withoutLeadingSeparator(tail) : [{ ...head, value }, ...tail];
}

/** 画像 1 つだけでできた段落。 */
export function isImageParagraph(node: RootContent): node is Paragraph {
  if (node.type !== "paragraph") return false;
  const meaningful = node.children.filter(
    (child) => !(child.type === "text" && child.value.trim() === ""),
  );
  return meaningful.length === 1 && meaningful[0]?.type === "image";
}

export interface FormConditions {
  readonly ordered: boolean;
  /** 図と幅を分け合うページか。横に並べる形は字が割れるので使わない。 */
  readonly narrow: boolean;
}

/** 項目の並びから形を決める。同じ中身からは必ず同じ形になる。 */
export function formOf(items: readonly SlideItem[], { ordered, narrow }: FormConditions): ItemForm {
  if (items.every((item) => isSpeech(textOf(item.body)))) return "dialogue";
  const labels = items.map((item) => textOf(item.label));
  // 日付を先に見る。「2026」は数値でもあるので、逆にすると年表が数字の並びになる。
  if (labels.every((label) => isDateLike(label))) return "timeline";
  if (labels.every((label) => isQuantity(label)) && items.length <= MAX_STATS) return "stats";
  if (narrow) return "rows";

  const rich = items.some((item) => item.body.some((node) => node.type !== "paragraph"));
  const longest = Math.max(...items.map((item) => textOf(item.body).length));
  if (ordered) {
    const fits = items.length <= MAX_FLOW && longest * items.length <= FLOW_CAPACITY;
    return !rich && fits ? "flow" : "rows";
  }
  // 3 列に組むと 1 枚が狭い。2 列で済む数なら、もう少し長くてよい。
  const long = longest > (items.length === 2 || items.length === 4 ? SHORT_BODY : NARROW_BODY);
  if (rich || long) return items.length <= MAX_COLUMNS ? "columns" : "rows";
  return items.length <= MAX_CARDS ? "cards" : "rows";
}

function textOf(nodes: readonly (PhrasingContent | RootContent)[]): string {
  return nodes
    .map((node) => mdastToString(node))
    .join("")
    .trim();
}

function isSpeech(text: string): boolean {
  return /^[「『“"].*[」』”"]$/su.test(text);
}

const DATE_PARTS = [
  // 2026 / 2026年 / 2026-12 / 2026/12/25 / 2026年12月25日
  String.raw`(?:19|20)\d{2}(?:\s*年)?(?:[-/.]?\s*\d{1,2}(?:\s*月)?(?:[-/.]?\s*\d{1,2}(?:\s*日)?)?)?(?:\s*[上中下]旬)?`,
  // 12月 / 12月25日 / 12/25
  String.raw`\d{1,2}\s*月(?:\s*\d{1,2}\s*日|\s*[上中下]旬)?`,
  String.raw`\d{1,2}/\d{1,2}`,
  // 10:30
  String.raw`\d{1,2}:\d{2}`,
  // 1 日目 / 3 年目
  String.raw`\d+\s*(?:日|週|[かヶケ]月|年)目`,
].join("|");

// 前後を固定した選択だけで、繰り返しが入れ子にならない (長い入力でも遅くならない)。
const DATE_LIKE = new RegExp(
  String.raw`^(?:${DATE_PARTS})(?:\s*[〜~–-]\s*(?:${DATE_PARTS})?)?$`,
  "u",
);

function isDateLike(label: string): boolean {
  // 「2026」に続けて桁を並べただけの数 (「202612」) は日付と読まない。
  return DATE_LIKE.test(label) && !/^\d{5,}$/u.test(label);
}

/**
 * 数値と、短い単位だけでできた名前 (`2.37 秒`、`約 270 億`、`1% → 9%`、`+30%`)。
 *
 * 単位にひらがなを許さないのは、「3 つの理由」「2 回目」のような**数で始まる言葉**を
 * 拾わないため。
 */
const QUANTITY =
  /^(?:約|およそ|最大|最小)?\s*[+\-−±×$¥€£]?\d[\d,.]*\s*[%％]?(?:\s*(?:[〜~–-]|→)\s*\d[\d,.]*)?\s*(?:[%％‰+]|[\p{Script=Han}\p{Script=Katakana}ー]{1,5}|[A-Za-zµ/]{1,8}|つ)?$/u;

function isQuantity(label: string): boolean {
  return QUANTITY.test(label) && !/[目章節]$/u.test(label);
}
