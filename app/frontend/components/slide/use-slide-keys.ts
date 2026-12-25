import { useEffect } from "react";
import { targetForKey } from "./slide-navigation";
import type { SlidePosition } from "./slide-navigation";
import type { SlideDeck } from "~/lib/slides/deck";

/** 焦点のある要素を働かせるキー。押せる要素に焦点がある間は、送るのに使わない。 */
const ACTIVATION_KEYS = new Set(["Enter", " "]);

/** 押したときにページを送らない場所。そこ自身の働き (リンク・拡大・コピー) を優先する。 */
export const INTERACTIVE = "a, button, summary, input, textarea, select, [role='dialog']";

interface SlideKeysOptions {
  readonly deck: SlideDeck;
  readonly positionRef: React.RefObject<SlidePosition>;
  readonly move: (to: SlidePosition) => void;
  /** スクロールにも使うキーを取ってよいか (`targetForKey` の `engaged`)。 */
  readonly isEngaged: () => boolean;
}

/** キーでスライドを送る。投影する窓と発表者画面が同じものを使う。 */
export function useSlideKeys({ deck, positionRef, move, isEngaged }: SlideKeysOptions): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (isTyping(event) || hasModifier(event)) return;
      // リンクやボタンに焦点があるときの Enter / Space は、その要素のもの。
      if (ACTIVATION_KEYS.has(event.key) && isOnControl(event)) return;

      const target = targetForKey(deck, positionRef.current, event.key, isEngaged());
      if (target === undefined) return;
      event.preventDefault();
      move(target);
    }
    globalThis.addEventListener("keydown", onKeyDown);
    return () => {
      globalThis.removeEventListener("keydown", onKeyDown);
    };
  }, [deck, positionRef, move, isEngaged]);
}

/** 字を打っている最中か、何かが前に開いているか。そのときはキーを奪わない。 */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.target;
  if (target instanceof HTMLElement) {
    if (target.isContentEditable) return true;
    if (target.closest("input, textarea, select, [role='dialog'], dialog") !== null) return true;
  }
  return document.querySelector("dialog[open], [role='dialog']") !== null;
}

/** 修飾キーと一緒か。Shift + 矢印は字を選ぶ範囲を伸ばすキーなので、これも奪わない。 */
function hasModifier(event: KeyboardEvent): boolean {
  return event.metaKey || event.ctrlKey || event.altKey || event.shiftKey;
}

/** 押せる要素 (リンク・ボタン) に焦点があるか。 */
function isOnControl(event: KeyboardEvent): boolean {
  return event.target instanceof Element && event.target.closest(INTERACTIVE) !== null;
}
