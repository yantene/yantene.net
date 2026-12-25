import { toString as mdastToString } from "mdast-util-to-string";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import type {
  ContentPage,
  ItemsBlock,
  PlainBlock,
  SlideBlock,
  SlideDeck,
  SlideLine,
  SlidePage as SlidePageModel,
} from "~/lib/slides/deck";
import type { SlideItem } from "~/lib/slides/item-forms";
import type { SlideFigureView } from "./slide-figures";
import type { SlideItemView } from "./slide-items";
import type { Nodes, Paragraph, PhrasingContent, Root, RootContent } from "mdast";
import { SlideFigure, SlideGallery, SlidePair, SlideQuote } from "./slide-figures";
import {
  SlideCards,
  SlideColumns,
  SlideDialogue,
  SlideFlow,
  SlideRows,
  SlideStats,
  SlideTimeline,
  StatValue,
} from "./slide-items";
import { SlideText } from "./slide-text";
import CityscapeSvg from "~/frontend/assets/cityscape.svg?react";
import { Logo } from "~/frontend/components/logo/logo";
import { mapTree } from "~/backend/services/mdast-tree";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import {
  chapterTitleOf,
  figureRatio,
  footnoteNumbers,
  imageOf,
  isAlert,
  splitAttribution,
} from "~/lib/slides/deck";

/** 表紙に出す、発表の場。 */
export interface SlideEventView {
  readonly name: string;
  /** `YYYY-MM-DD`。書いていなければ null。 */
  readonly date: string | null;
  readonly url: string | null;
}

/** デッキ全体で共通の、ページを描くための材料。 */
export interface SlideContext {
  readonly deck: SlideDeck;
  /** デッキの題 (フロントマターの `title`)。表紙に出る。 */
  readonly title: string;
  readonly author: string;
  readonly event: SlideEventView | null;
  readonly linkCards: LinkCardMap;
  readonly siteOrigin?: string;
  /** 中身の言語。UI の言語とは別 (`app/lib/content-language.ts`)。 */
  readonly language: string;
}

export interface SlidePageProps {
  readonly page: SlidePageModel;
  /** 何ページ目か (1 始まり)。 */
  readonly number: number;
  /** いまの段。この段より先の塊は、再生中だけ隠れる。 */
  readonly step: number;
  readonly context: SlideContext;
}

/** 一度に出せる番号付きリストの項目の上限。CSS の段階 (slide.css) と揃える。 */
const MAX_REVEALED_ITEMS = 12;

/**
 * スライドの 1 ページ (ADR 0058)。
 *
 * **置き方は `page.layout` が決めていて、ここは描くだけ。** 書き手が選ぶ見た目は無いので、
 * 可変なのは静的なクラスの段階だけになる (`style` 属性は書かない)。
 *
 * 段 (`step`) より先の塊には `is-pending` を付ける。隠すかどうかは CSS が決め、
 * **再生していない間 (JavaScript が動かない・印刷) は全部見える**。
 */
export function SlidePage({ page, number, step, context }: SlidePageProps): React.JSX.Element {
  const total = context.deck.pages.length;
  return (
    <section
      className={`slide-page slide-page-${page.kind} ${layoutClass(page)}`}
      lang={context.language}
      aria-roledescription="slide"
      aria-label={`${String(number)} / ${String(total)}`}
    >
      {hasSkyline(page, context.deck) && (
        <div className="slide-skyline" aria-hidden="true">
          <CityscapeSvg preserveAspectRatio="xMidYMax slice" />
        </div>
      )}
      <PageBody page={page} step={step} context={context} />
      <div className="slide-foot">
        {page.kind === "content" && <FootNote page={page} context={context} />}
        <p className="slide-folio" aria-hidden="true">
          {number} / {total}
        </p>
      </div>
    </section>
  );
}

/**
 * 街の線画を置くページか。表紙と、**最後の一言のページ** (お礼や締めの言葉)。
 *
 * サイトのページがどれも街で終わるのに合わせる。最後が一言でなければ、中身と重なるので
 * 置かない。
 */
function hasSkyline(page: SlidePageModel, deck: SlideDeck): boolean {
  if (page.kind === "cover") return true;
  if (page.kind !== "content" || page.layout !== "statement") return false;
  const contents = deck.pages.filter((each) => each.kind === "content");
  return contents.length > 1 && contents.at(-1) === page;
}

/** 下端の左。出典があれば出典を、無ければいまの章の名前を出す。 */
function FootNote({
  page,
  context,
}: {
  readonly page: ContentPage;
  readonly context: SlideContext;
}): React.JSX.Element | null {
  if (page.sources.length > 0) {
    const numbers = footnoteNumbers(context.deck);
    return (
      <ul className="slide-sources">
        {page.sources.map((source) => (
          <li key={source.identifier}>
            <sup>{numbers.get(source.identifier)}</sup>{" "}
            <SlideText nodes={source.children.flatMap((node) => inlineOf(node))} />
          </li>
        ))}
      </ul>
    );
  }
  const chapter = chapterTitleOf(context.deck, page.chapter);
  if (chapter.length === 0) return null;
  return (
    <p className="slide-running-title" aria-hidden="true">
      <SlideText nodes={chapter} />
    </p>
  );
}

/** 出典の塊を 1 行に並べる字にほどく。別行立ての数式も、文中の数式として続ける。 */
function inlineOf(node: RootContent): readonly PhrasingContent[] {
  if (node.type === "paragraph") return node.children;
  if (node.type === "math") return [{ ...node, type: "inlineMath" }];
  return [{ type: "text", value: mdastToString(node) }];
}

/** 並びに 1 始まりの番号を添える。並べ替わらない並びの、要素の身元になる。 */
export function numbered<T>(items: readonly T[]): readonly { item: T; number: number }[] {
  return items.map((item, index) => ({ item, number: index + 1 }));
}

function layoutClass(page: SlidePageModel): string {
  if (page.kind === "cover" && page.figure !== null) {
    return isWide(page.figure) ? "has-wide-figure" : "has-figure";
  }
  if (page.kind !== "content") return "";
  const wide = page.figure !== null && isWide(page.figure) ? "is-wide-figure" : "";
  return `slide-layout-${page.layout} ${wide} ${page.figureFirst ? "" : "is-figure-last"}`;
}

/** 横長の図か。並べるときに、縦長の図より幅を渡す。 */
function isWide(figure: PlainBlock): boolean {
  return figureRatio(figure.node) >= 1.2;
}

function PageBody({
  page,
  step,
  context,
}: Pick<SlidePageProps, "page" | "step" | "context">): React.JSX.Element {
  switch (page.kind) {
    case "cover": {
      return <Cover figure={page.figure} context={context} />;
    }
    case "chapter": {
      return (
        <>
          <p className="slide-chapter-position">
            {String(page.chapter).padStart(2, "0")} /{" "}
            {String(context.deck.chapters).padStart(2, "0")}
          </p>
          <h2 className="slide-title">
            <SlideText nodes={page.title} />
          </h2>
        </>
      );
    }
    case "references": {
      return (
        <>
          <h2 className="slide-title">References</h2>
          <ol className="slide-references">
            {page.footnotes.map((footnote) => (
              <li key={footnote.identifier}>
                <SlideNodes nodes={footnote.children} context={context} />
              </li>
            ))}
          </ol>
        </>
      );
    }
    case "content": {
      return <Content page={page} step={step} context={context} />;
    }
  }
}

function Cover({
  figure,
  context,
}: {
  readonly figure: PlainBlock | null;
  readonly context: SlideContext;
}): React.JSX.Element {
  const { event } = context;
  return (
    <>
      {figure !== null && (
        <SlideFigure figure={figureView(figure.node, 1, context)} pending={false} />
      )}
      <Logo className="slide-cover-logo" />
      <h2 className="slide-title">{context.title}</h2>
      <p className="slide-cover-author">{context.author}</p>
      {event !== null && (
        <p className="slide-cover-event">
          {event.name}
          {event.date !== null && <time dateTime={event.date}>{event.date}</time>}
        </p>
      )}
    </>
  );
}

function Content({
  page,
  step,
  context,
}: {
  readonly page: ContentPage;
  readonly step: number;
  readonly context: SlideContext;
}): React.JSX.Element {
  const { title, lead, takeaway, figure, blocks, layout } = page;
  const narrow = layout === "figure-beside" || layout === "code-beside";
  const shownFigure = figure !== null && (
    <SlideFigure figure={figureView(figure.node, 1, context)} pending={figure.step > step} />
  );
  return (
    <>
      {title.length > 0 && (
        <h2 className="slide-title">
          <SlideText nodes={title} />
        </h2>
      )}
      {lead !== null && <Line line={lead} step={step} place="lead" />}
      {(figure !== null || blocks.length > 0) && (
        <div className="slide-body">
          {page.figureFirst && shownFigure}
          {blocks.length > 0 && (
            <div className="slide-blocks">
              {numbered(blocks).map(({ item: block, number }) => (
                // 塊は並べ替わらないので、ページの中の順番がそのまま身元になる。
                <Block key={number} block={block} step={step} narrow={narrow} context={context} />
              ))}
            </div>
          )}
          {!page.figureFirst && shownFigure}
        </div>
      )}
      {takeaway !== null && <Line line={takeaway} step={step} place="takeaway" />}
    </>
  );
}

/** 見せる一文。題の下 (`lead`) か、下端の結論 (`takeaway`)。 */
function Line({
  line,
  step,
  place,
}: {
  readonly line: SlideLine;
  readonly step: number;
  readonly place: "lead" | "takeaway";
}): React.JSX.Element {
  return (
    <p className={`slide-${place} ${line.step > step ? "is-pending" : ""}`}>
      <SlideText nodes={line.children} />
    </p>
  );
}

interface BlockProps<T extends SlideBlock> {
  readonly block: T;
  readonly step: number;
  /** 図と幅を分け合うページか。 */
  readonly narrow: boolean;
  readonly context: SlideContext;
}

/** 塊を、その形の部品で描く。 */
function Block({ block, step, narrow, context }: BlockProps<SlideBlock>): React.JSX.Element {
  switch (block.form) {
    case "plain": {
      return <PlainContent block={block} step={step} context={context} />;
    }
    case "gallery": {
      return (
        <div className={`slide-block slide-block-gallery ${pendingClass(block, step)}`}>
          <SlideGallery
            figures={numbered(block.figures).map(({ item, number }) =>
              figureView(item, number, context),
            )}
          />
        </div>
      );
    }
    case "code-pair": {
      const [left, right] = block.codes;
      return (
        <div className={`slide-block slide-block-code-pair ${pendingClass(block, step)}`}>
          <SlidePair
            left={<SlideNodes nodes={[left]} context={context} />}
            right={<SlideNodes nodes={[right]} context={context} />}
          />
        </div>
      );
    }
    default: {
      return (
        <div className={`slide-block slide-block-items ${pendingClass(block, step)}`}>
          <Items block={block} step={step} narrow={narrow} context={context} />
        </div>
      );
    }
  }
}

/** 名前の付いた項目の並びを、決まった形の部品に渡す。 */
function Items({ block, step, narrow, context }: BlockProps<ItemsBlock>): React.JSX.Element {
  const items = numbered(block.items).map(({ item, number }) =>
    itemView(item, number, (block.itemSteps?.[number - 1] ?? block.step) > step, block, context),
  );
  switch (block.form) {
    case "dialogue": {
      const speakers = block.items.map((item) =>
        mdastToString({ type: "paragraph", children: [...item.label] }),
      );
      return <SlideDialogue items={items} speakers={speakers} />;
    }
    case "cards": {
      return <SlideCards items={items} />;
    }
    case "columns": {
      return <SlideColumns items={items} />;
    }
    case "rows": {
      return <SlideRows items={items} ordered={block.ordered} />;
    }
    case "flow": {
      return <SlideFlow items={items} />;
    }
    case "timeline": {
      return <SlideTimeline items={items} narrow={narrow} />;
    }
    case "stats": {
      return <SlideStats items={items} />;
    }
  }
}

function itemView(
  item: SlideItem,
  id: number,
  pending: boolean,
  block: ItemsBlock,
  context: SlideContext,
): SlideItemView {
  return {
    id,
    label:
      block.form === "stats" ? (
        <StatValue text={mdastToString({ type: "paragraph", children: [...item.label] })} />
      ) : (
        <SlideText nodes={item.label} />
      ),
    body: item.body.length === 0 ? null : <SlideNodes nodes={item.body} context={context} />,
    image: item.image === null ? null : <SlideNodes nodes={[item.image]} context={context} />,
    pending,
  };
}

function figureView(node: RootContent, id: number, context: SlideContext): SlideFigureView {
  const image = node.type === "paragraph" ? imageOf(node) : undefined;
  return {
    id,
    image: <SlideNodes nodes={[withoutImageTitle(node)]} context={context} />,
    caption: image?.title ?? null,
  };
}

/** 説明は下に字で出すので、カーソルを載せたときの吹き出し (title 属性) には出さない。 */
function withoutImageTitle(node: RootContent): RootContent {
  if (node.type !== "paragraph") return node;
  return {
    ...node,
    children: node.children.map((child) =>
      child.type === "image" ? { ...child, title: null } : child,
    ),
  } satisfies Paragraph;
}

function PlainContent({
  block,
  step,
  context,
}: Omit<BlockProps<PlainBlock>, "narrow">): React.JSX.Element {
  return (
    <div
      className={`slide-block slide-block-${block.node.type} ${block.sentences === true ? "is-sentences" : ""} ${block.roomy === true ? "is-roomy" : ""} ${pendingClass(block, step)}`}
      // 番号付きリストは 1 項目ずつ出す。いくつ目まで出すかを段階で渡し、隠すのは CSS。
      data-revealed={revealedItems(block, step)}
    >
      <PlainNode node={block.node} context={context} />
    </div>
  );
}

function PlainNode({
  node,
  context,
}: {
  readonly node: RootContent;
  readonly context: SlideContext;
}): React.JSX.Element {
  if (node.type === "blockquote" && !isAlert(node)) {
    const { body, attribution } = splitAttribution(node);
    if (attribution !== null) {
      return (
        <SlideQuote attribution={attribution}>
          <SlideNodes nodes={[body]} context={context} />
        </SlideQuote>
      );
    }
  }
  return <SlideNodes nodes={[node]} context={context} />;
}

function pendingClass(block: SlideBlock, step: number): string {
  return block.step > step ? "is-pending" : "";
}

/** いまの段までに出ている項目の数。番号付きリストでなければ付けない。 */
function revealedItems(block: SlideBlock, step: number): number | undefined {
  if (block.itemSteps === undefined) return undefined;
  const revealed = block.itemSteps.filter((itemStep) => itemStep <= step).length;
  return Math.min(revealed, MAX_REVEALED_ITEMS);
}

/**
 * MDAST の塊を、記事と同じ経路で描く。数式・コード・Mermaid・リンクカード・Alert・
 * アセットの扱いが記事と同じになる (経路を 2 本にしない)。
 *
 * リンクの参照定義はページをまたいで効くので、どの塊にも添える。
 */
export function SlideNodes({
  nodes,
  context,
}: {
  readonly nodes: readonly RootContent[];
  readonly context: SlideContext;
}): React.JSX.Element {
  const numbers = footnoteNumbers(context.deck);
  const root: Root = {
    type: "root",
    children: [
      ...nodes.map((node) => withPlainFootnotes(node, numbers)),
      ...context.deck.definitions,
    ],
  };
  return (
    <MdastRenderer
      node={root}
      lang={context.language}
      linkCards={context.linkCards}
      // 同じ見出しを下の読み物も描く。id と、見出しへのリンクは、そちらだけが持つ。
      headingAnchors={false}
      {...(context.siteOrigin === undefined ? {} : { siteOrigin: context.siteOrigin })}
    />
  );
}

/**
 * 脚注の参照を、番号だけの上付きの字に替える。
 *
 * **リンクにしない。** 同じ原文を下の読み物も描いていて、そちらが脚注の id を持つ。
 * スライドの側も同じ id を出すと 1 つのページに id が 2 つ並び、読み物の「参照へ戻る」が
 * 隠れているスライドに当たる。行き先は最後の References のページが持つ。
 */
function withPlainFootnotes<T extends Nodes>(node: T, numbers: ReadonlyMap<string, number>): T {
  return mapTree(node, (child) => {
    if (child.type !== "footnoteReference") return child;
    const number = numbers.get(child.identifier);
    return {
      type: "emphasis",
      data: { hName: "sup" },
      children: [{ type: "text", value: number === undefined ? "*" : String(number) }],
    };
  });
}
