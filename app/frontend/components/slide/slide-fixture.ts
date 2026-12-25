import type { SlideContext } from "./slide-page";
import type { Image, Root } from "mdast";
import { parseMarkdownBody } from "~/backend/services/markdown-body";
import { mapTree } from "~/backend/services/mdast-tree";
import { paginate } from "~/lib/slides/deck";
import { SAMPLE_SLIDE_MARKDOWN } from "~/lib/slides/sample-deck";

/*
 * 見本のデッキを、描ける形にしたもの。stories とテストが同じものを使う。
 * 原文は `app/lib/slides/sample-deck.ts` (意味の語彙を 1 回ずつ使ってある)。
 */
export function sampleSlideContext(markdown: string = SAMPLE_SLIDE_MARKDOWN): SlideContext {
  return {
    deck: paginate(withSampleImageSizes(parseMarkdownBody(markdown).mdast)),
    title: "Workers で作る個人サイト",
    author: "吉田 周平 (Shuhei YOSHIDA)",
    event: {
      name: "Cloudflare Meetup Tokyo",
      date: "2026-12-10",
      url: "https://example.com/events/1",
    },
    linkCards: {},
    siteOrigin: "https://yantene.net",
    language: "ja",
  };
}

/** 見本の画像の寸法。本番では同期が画像に埋める (縦横比で置き方が決まるため)。 */
const SAMPLE_IMAGE_SIZES: Readonly<Record<string, { width: number; height: number }>> = {
  "/slide-samples/landscape.svg": { width: 1600, height: 900 },
  "/slide-samples/portrait.svg": { width: 780, height: 1080 },
};

export function withSampleImageSizes(mdast: Root): Root {
  return mapTree(mdast, (node) => {
    const size = node.type === "image" ? SAMPLE_IMAGE_SIZES[node.url] : undefined;
    return node.type === "image" && size !== undefined
      ? ({ ...node, data: { ...node.data, hProperties: size } } satisfies Image)
      : node;
  });
}

export const sampleSlideLabels = {
  previous: "前へ",
  next: "次へ",
  seek: "ページを選ぶ",
  fullscreen: "全画面",
  presenter: "発表者画面",
  print: "印刷 / PDF",
  controls: "スライドの操作",
};

export const samplePresenterLabels = {
  previous: "前へ",
  next: "次へ",
  controls: "スライドの操作",
  upNext: "次",
  end: "これで終わりです。",
  notes: "ノート",
  noNotes: "このページにノートはありません。",
  elapsed: "経過時間",
  start: "計測を始める",
  pause: "止める",
  reset: "0 に戻す",
  fullscreen: "スライドを全画面にする",
  fullscreenRefused: "全画面にできませんでした。スライドの窓のボタンを押してください。",
  linked: "スライドとつながっています。",
  unlinked: "スライドの画面が見つかりません。",
};
