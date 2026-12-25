import { useCallback, useEffect, useRef, useState } from "react";
import { channelNameOf, readMessage } from "./slide-sync";
import type { SlidePosition } from "./slide-navigation";
import type { SlideMessage, SlideRole } from "./slide-sync";
import type { SlideDeck } from "~/lib/slides/deck";

interface SlideSyncOptions {
  readonly role: SlideRole;
  /** どのスライドか。渡さなければ繋がない。 */
  readonly slug: string | undefined;
  readonly deck: SlideDeck;
  /** いまの位置。相手が開いたときに返す。 */
  readonly positionRef: React.RefObject<SlidePosition>;
  /** 相手が送ったとき。**ここから送り返さないこと** (2 つの窓が互いを引き戻し合う)。 */
  readonly onMove: (to: SlidePosition) => void;
  /** 頼んだ全画面を断られたとき (発表者画面だけ)。 */
  readonly onFullscreenRefused?: () => void;
}

interface SlideSync {
  /** 相手の窓が居るか。 */
  readonly linked: boolean;
  /** 自分が送ったことを相手に伝える。相手の合図で動いたときは呼ばない。 */
  readonly publish: (position: SlidePosition) => void;
  /** 頼まれた全画面にできなかったことを伝える (投影する窓だけ)。 */
  readonly refuseFullscreen: () => void;
}

/** 投影する窓と発表者画面を繋ぐ。 */
export function useSlideSync({
  role,
  slug,
  deck,
  positionRef,
  onMove,
  onFullscreenRefused,
}: SlideSyncOptions): SlideSync {
  const [linked, setLinked] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (slug === undefined || typeof BroadcastChannel !== "function") return;
    const channel = new BroadcastChannel(channelNameOf(slug));
    channelRef.current = channel;
    const send = (message: SlideMessage): void => {
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- window ではなく BroadcastChannel。同じ生成元にしか届かず、宛先の引数も無い
      channel.postMessage(message);
    };

    channel.addEventListener("message", (event: MessageEvent<unknown>) => {
      const message = readMessage(event.data, { role, deck });
      if (message === null) return;
      setLinked(message.kind !== "bye");
      if (message.kind === "hello") {
        send({ from: role, kind: "position", position: positionRef.current });
      }
      if (message.kind === "position") onMove(message.position);
      if (message.kind === "fullscreen-refused") onFullscreenRefused?.();
    });
    const sayBye = (): void => {
      send({ from: role, kind: "bye" });
    };
    globalThis.addEventListener("pagehide", sayBye);
    send({ from: role, kind: "hello" });

    return () => {
      globalThis.removeEventListener("pagehide", sayBye);
      sayBye();
      channel.close();
      channelRef.current = null;
    };
  }, [role, slug, deck, positionRef, onMove, onFullscreenRefused]);

  const publish = useCallback(
    (position: SlidePosition) => {
      channelRef.current?.postMessage({ from: role, kind: "position", position });
    },
    [role],
  );
  const refuseFullscreen = useCallback(() => {
    channelRef.current?.postMessage({ from: "deck", kind: "fullscreen-refused" });
  }, []);
  return { linked, publish, refuseFullscreen };
}
