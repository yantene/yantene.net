import { useEffect, useState } from "react";
import type { TocHeading } from "~/backend/handlers/articles/toc-headings";

/** 読んでいる行とみなす高さ。ビューポートの上から 20% の線を越えた見出しの節を「いま読んでいる」とする。 */
const READING_LINE = 0.2;

/** 末尾まで来たとみなす余り (px)。端数で 1 px 足りないことがあるので少し見込む。 */
const BOTTOM_SLACK = 2;

export interface HeadingPosition {
  readonly id: string;
  /** ビューポートの上端から見出しの上端までの距離 (getBoundingClientRect().top)。 */
  readonly top: number;
}

export interface Viewport {
  readonly height: number;
  /** ページの末尾までスクロールしきったか。 */
  readonly atBottom: boolean;
}

/**
 * 見出しの位置 (本文の並び順) から、いま読んでいる節の見出しを選ぶ。
 *
 * 読んでいる行を越えた見出しのうち最後のもの。どれも越えていなければ (書き出しを読んでいる
 * 間は) 空。末尾までスクロールしきったら、画面に出ている最後の見出しにする。末尾の節が短いと、
 * その見出しは読んでいる行まで上がってこられないため。
 */
export function pickActiveHeading(
  positions: readonly HeadingPosition[],
  viewport: Viewport,
): string {
  if (viewport.atBottom) {
    const lastShown = positions.findLast((position) => position.top < viewport.height);
    if (lastShown !== undefined) return lastShown.id;
  }
  const line = viewport.height * READING_LINE;
  return positions.findLast((position) => position.top <= line)?.id ?? "";
}

function currentViewport(): Viewport {
  const { scrollHeight } = document.documentElement;
  const height = window.innerHeight;
  // スクロールできないページ (中身が画面に収まる) は、末尾にいるとは言わない。
  const atBottom = scrollHeight > height && window.scrollY + height >= scrollHeight - BOTTOM_SLACK;
  return { height, atBottom };
}

/**
 * 本文の見出しの位置を見て、いま読んでいる節の見出しの id を返す。
 *
 * 帯に「入った」瞬間を拾う方式 (IntersectionObserver) は採らない。途中の位置で開いたとき、
 * 目次で飛んだとき、速くスクロールして帯を飛び越えたときに、どの見出しも帯に入らないので
 * 現在地が付かない。ここではスクロールのたびに見出しの位置を測り直す (見出しは多くて数十)。
 *
 * 右カラムの目次 (table-of-contents.tsx) と、上端の節名バー (current-section) が共有する。
 * 2 つが別々に見張ると、同じ画面で違う見出しを現在地と呼びうる。
 */
export function useActiveHeading(headings: readonly TocHeading[]): string {
  const [activeId, setActiveId] = useState("");

  /*
   * 記事を移ったら現在地を捨てる。持ち越すと、次の記事に同じ綴りの見出し (「はじめに」
   * などは重なりやすい) があったときに、読み始める前からそこが光る。
   *
   * 捨てるのは描画中で、effect の中ではない (use-entered-body.ts と同じ理由)。
   */
  const [watched, setWatched] = useState(headings);
  if (watched !== headings) {
    setWatched(headings);
    setActiveId("");
  }

  useEffect(() => {
    if (headings.length === 0) return;
    const ids = new Set(headings.map((heading) => heading.id));
    const elements = [
      ...document.querySelectorAll<HTMLElement>(".mdast-prose h2, .mdast-prose h3"),
    ].filter((element) => ids.has(element.id));
    if (elements.length === 0) return;

    const update = (): void => {
      const positions = elements.map((element) => ({
        id: element.id,
        top: element.getBoundingClientRect().top,
      }));
      setActiveId(pickActiveHeading(positions, currentViewport()));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [headings]);

  return activeId;
}
