import type { ReactNode } from "react";

/** 画像 1 枚と、その説明。 */
export interface SlideFigureView {
  /** 並びの中での身元。 */
  readonly id: number;
  readonly image: ReactNode;
  /** 下に出す説明 (画像の title)。無ければ null。 */
  readonly caption: string | null;
}

/** 画像 1 枚。渡された場所に、縦横比を保って収める。 */
export function SlideFigure({
  figure,
  pending,
}: {
  readonly figure: SlideFigureView;
  readonly pending: boolean;
}): React.JSX.Element {
  return (
    <figure className={pending ? "slide-figure is-pending" : "slide-figure"}>
      <div className="slide-figure-image">{figure.image}</div>
      {figure.caption !== null && (
        <figcaption className="slide-figure-caption">{figure.caption}</figcaption>
      )}
    </figure>
  );
}

/** 画像の並び。枚数から列の数が決まる。 */
export function SlideGallery({
  figures,
}: {
  readonly figures: readonly SlideFigureView[];
}): React.JSX.Element {
  return (
    <div className="slide-gallery" data-count={figures.length}>
      {figures.map((figure) => (
        <SlideFigure key={figure.id} figure={figure} pending={false} />
      ))}
    </div>
  );
}

/** 引用。誰の言葉かを、下に分けて出す。 */
export function SlideQuote({
  children,
  attribution,
}: {
  readonly children: ReactNode;
  readonly attribution: string;
}): React.JSX.Element {
  return (
    <figure className="slide-quote">
      {children}
      <figcaption className="slide-quote-attribution">{attribution}</figcaption>
    </figure>
  );
}

/** 2 つのものを左右に並べて比べる。 */
export function SlidePair({
  left,
  right,
}: {
  readonly left: ReactNode;
  readonly right: ReactNode;
}): React.JSX.Element {
  return (
    <div className="slide-pair">
      <div>{left}</div>
      <div>{right}</div>
    </div>
  );
}
