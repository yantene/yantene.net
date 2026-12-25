import type { SlidePosition } from "./slide-navigation";
import type { SlideDeck } from "~/lib/slides/deck";
import { lastStepOf } from "./slide-navigation";

/*
 * 投影する窓 (deck) と発表者画面 (presenter) の間で交わす合図 (ADR 0058)。
 *
 * 同じブラウザの窓どうしを BroadcastChannel で直に繋ぐ。サーバーは通らない。
 *
 * **相手の役が違う合図だけを聞く。** 役を分けないと、同じスライドを 2 つのタブで読んでいる
 * だけの人の画面まで一緒に動く。
 */
export type SlideRole = "deck" | "presenter";

export type SlideMessage =
  /** 開いた。相手が居れば、いまの位置を返してもらう。 */
  | { readonly from: SlideRole; readonly kind: "hello" }
  /** 閉じる。 */
  | { readonly from: SlideRole; readonly kind: "bye" }
  /** 頼まれた全画面にできなかった。投影する窓だけが送る。 */
  | { readonly from: "deck"; readonly kind: "fullscreen-refused" }
  | { readonly from: SlideRole; readonly kind: "position"; readonly position: SlidePosition };

export function channelNameOf(slug: string): string {
  return `slides:${slug}`;
}

/**
 * 届いたものを、相手からの合図として読む。自分と同じ役の合図と、形の違うものは null。
 *
 * 位置はデッキの範囲に収まるものだけを通す。片方の窓だけが古いまま (原文を直して一方を
 * 読み直したとき) だと、無いページを指した合図が届く。
 */
export function readMessage(
  data: unknown,
  { role, deck }: { readonly role: SlideRole; readonly deck: SlideDeck },
): SlideMessage | null {
  if (!isRecord(data)) return null;
  const from: SlideRole = role === "deck" ? "presenter" : "deck";
  if (data.from !== from) return null;
  if (data.kind === "hello" || data.kind === "bye") return { from, kind: data.kind };
  if (from === "deck" && data.kind === "fullscreen-refused") return { from, kind: data.kind };
  if (data.kind !== "position" || !isRecord(data.position)) return null;

  const { page, step } = data.position;
  if (!isIndex(page) || !isIndex(step)) return null;
  if (page >= deck.pages.length || step > lastStepOf(deck.pages[page])) return null;
  return { from, kind: "position", position: { page, step } };
}

/**
 * 発表者画面から、投影する窓に全画面を頼む合図。
 *
 * 全画面は、押された窓でしか始められない。**押した事実を相手の窓へ譲る** (Capability
 * Delegation) ために、BroadcastChannel ではなく `window.postMessage` で送る。
 */
export const FULLSCREEN_REQUEST = "slide:fullscreen";

export function requestFullscreenOf(target: Window): void {
  const options: WindowPostMessageOptions & { readonly delegate: string } = {
    targetOrigin: globalThis.location.origin,
    delegate: "fullscreen",
  };
  target.postMessage(FULLSCREEN_REQUEST, options);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isIndex(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}
