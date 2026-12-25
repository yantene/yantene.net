import type { ReactNode } from "react";

/*
 * 名前の付いた項目の並びを見せる部品 (ADR 0058)。
 *
 * **Markdown のことは知らない。** 受け取るのは描ける形になった名前と説明だけで、どの部品を
 * 使うかは `app/lib/slides/item-forms.ts` が中身から決める。
 */

/** 項目 1 つ。 */
export interface SlideItemView {
  /** 並びの中での身元。 */
  readonly id: number;
  readonly label: ReactNode;
  /** 説明。無ければ null (名前だけの項目)。 */
  readonly body: ReactNode;
  /** 添えた画像。無ければ null。 */
  readonly image: ReactNode;
  /** まだ出していない項目か。隠すのは CSS で、再生中だけ。 */
  readonly pending: boolean;
}

interface SlideItemsProps {
  readonly items: readonly SlideItemView[];
}

function itemClass(item: SlideItemView): string {
  return item.pending ? "slide-item is-pending" : "slide-item";
}

/** 名前と説明。どの形でも中身の組み方は同じで、並べ方だけが違う。 */
function ItemContent({ item }: { readonly item: SlideItemView }): React.JSX.Element {
  return (
    <>
      {item.image !== null && <div className="slide-item-image">{item.image}</div>}
      <p className="slide-item-label">{item.label}</p>
      {item.body !== null && <div className="slide-item-body">{item.body}</div>}
    </>
  );
}

/** 会話。最初に話した人を左に、ほかの人を右に置く。 */
export function SlideDialogue({
  items,
  speakers,
}: SlideItemsProps & {
  /** 項目ごとの話し手。同じ字なら同じ人として、同じ側に置く。 */
  readonly speakers: readonly string[];
}): React.JSX.Element {
  return (
    <ol className="slide-dialogue">
      {items.map((item, index) => (
        <li
          key={item.id}
          className={itemClass(item)}
          data-side={speakers[index] === speakers[0] ? "start" : "end"}
        >
          <ItemContent item={item} />
        </li>
      ))}
    </ol>
  );
}

/** カード。対等なものを 2 〜 6 個並べる。 */
export function SlideCards({ items }: SlideItemsProps): React.JSX.Element {
  return (
    <ul className="slide-cards" data-count={items.length}>
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </ul>
  );
}

/** 列。中身の多いものを 2 〜 3 個、横に並べて比べる。 */
export function SlideColumns({ items }: SlideItemsProps): React.JSX.Element {
  return (
    <ul className="slide-columns" data-count={items.length}>
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </ul>
  );
}

/** 行。左に名前、右に説明。順序があれば番号を添える。 */
export function SlideRows({
  items,
  ordered,
}: SlideItemsProps & { readonly ordered: boolean }): React.JSX.Element {
  const List = ordered ? "ol" : "ul";
  return (
    <List className="slide-rows" data-ordered={ordered ? "" : undefined}>
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </List>
  );
}

/** 流れ。左から右へ矢印で繋ぐ。 */
export function SlideFlow({ items }: SlideItemsProps): React.JSX.Element {
  return (
    <ol className="slide-flow">
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </ol>
  );
}

/** 横に並べる年表の、出来事の上限。これを超えたら縦に積む。 */
const MAX_ACROSS = 5;

/** 年表。1 本の線の上に出来事を置く。 */
export function SlideTimeline({
  items,
  narrow,
}: SlideItemsProps & { readonly narrow: boolean }): React.JSX.Element {
  const direction = narrow || items.length > MAX_ACROSS ? "down" : "across";
  return (
    <ol className="slide-timeline" data-direction={direction}>
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </ol>
  );
}

/** 大きな数字。数を主役にして、説明を下に小さく添える。 */
export function SlideStats({ items }: SlideItemsProps): React.JSX.Element {
  return (
    <ul className="slide-stats" data-count={items.length}>
      {items.map((item) => (
        <li key={item.id} className={itemClass(item)}>
          <ItemContent item={item} />
        </li>
      ))}
    </ul>
  );
}

/** 数と単位を分ける。単位は小さく添え、数だけを大きく見せる。 */
export function StatValue({ text }: { readonly text: string }): React.JSX.Element {
  const [, prefix = "", value = text, unit = ""] =
    /^([^\d+\-−±]*)([+\-−±]?(?:\d.*\d|\d))(\D*)$/u.exec(text) ?? [];
  return (
    <>
      {prefix !== "" && <span className="slide-stat-unit">{prefix.trim()}</span>}
      {value}
      {unit !== "" && <span className="slide-stat-unit">{unit.trim()}</span>}
    </>
  );
}
