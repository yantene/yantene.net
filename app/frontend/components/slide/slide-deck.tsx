import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { SlidePage, numbered } from "./slide-page";
import { INTERACTIVE, useSlideKeys } from "./use-slide-keys";
import { FULLSCREEN_REQUEST } from "./slide-sync";
import { useSlideSync } from "./use-slide-sync";
import {
  FIRST_POSITION,
  crossesChapter,
  hashOf,
  next,
  positionFromHash,
  previous,
} from "./slide-navigation";
import type { SlideContext } from "./slide-page";
import type { SlidePosition } from "./slide-navigation";

export interface SlideDeckLabels {
  readonly previous: string;
  readonly next: string;
  readonly fullscreen: string;
  /** 発表者画面を開くボタン。 */
  readonly presenter: string;
  /** 印刷のダイアログを開くボタン。PDF にするのもここから。 */
  readonly print: string;
  /** 操作の並びの名前 (読み上げ用)。 */
  readonly controls: string;
}

export interface SlideDeckProps {
  readonly context: SlideContext;
  readonly labels: SlideDeckLabels;
  /** 発表者画面。渡さなければ、開くボタンを出さず、繋ぎもしない。 */
  readonly presenter?: {
    readonly slug: string;
    readonly href: string;
  };
}

/** 指で払ったとみなす、横の動きの下限 (px)。 */
const SWIPE_THRESHOLD = 40;

/**
 * スライドを再生する (ADR 0058)。
 *
 * **サーバーは全ページを縦に並べて描く。** JavaScript が動き出したら `data-playing` を
 * 立て、そこから先は 1 ページずつ見せる。動かない環境・クローラー・印刷には、縦に
 * 並んだ全ページがそのまま届く (出力は 1 つで、出し分けは CSS)。
 *
 * 現在地は URL のハッシュ (`#3`) に持つ。サーバーはハッシュを見られないので、最初の
 * 描画は必ず 1 ページ目で、ハッシュを読むのは描いたあと (hydration で食い違わせない)。
 */
export function SlideDeck({ context, labels, presenter }: SlideDeckProps): React.JSX.Element {
  const { deck } = context;
  const [position, setPosition] = useState<SlidePosition>(FIRST_POSITION);
  // サーバーでは偽、ブラウザで動き出したら真。再生に切り替える合図になる。
  const playing = useSyncExternalStore(subscribeToNothing, isInBrowser, isOnServer);
  const stageRef = useRef<HTMLDivElement>(null);
  /*
   * いまの現在地を、キーやクリックのハンドラから読むための写し。state を依存に入れると、
   * 1 つ送るたびに window のリスナーを付け直すことになる。
   */
  const positionRef = useRef(position);
  useEffect(() => {
    positionRef.current = position;
  }, [position]);

  /** 位置を移す。自分で送ったときも、発表者画面が送ったときも通る。 */
  const apply = useCallback(
    (to: SlidePosition) => {
      const from = positionRef.current;
      if (to.page === from.page && to.step === from.step) return;
      const update = (): void => {
        setPosition(to);
      };
      // 段を送るだけならページは替わらない。動かすのは CSS の transition で足りる。
      if (to.page === from.page) {
        update();
        return;
      }
      transition(update, crossesChapter(deck, from, to) ? "slide-chapter" : "slide-page");
    },
    [deck],
  );
  const { publish, refuseFullscreen } = useSlideSync({
    role: "deck",
    slug: presenter?.slug,
    deck,
    positionRef,
    onMove: apply,
  });
  /** 自分で送る。発表者画面が開いていれば、そちらも連れて行く。 */
  const move = useCallback(
    (to: SlidePosition) => {
      apply(to);
      publish(to);
    },
    [apply, publish],
  );

  /*
   * 動き出したら、ハッシュが指すページへ移る。**最初の描画には使わない** (サーバーは
   * ハッシュを見られないので、描いたあとに読む)。あとからハッシュが変わったときも従う。
   */
  useEffect(() => {
    function followHash(): void {
      const target = positionFromHash(deck, globalThis.location.hash);
      if (target !== undefined) move(target);
    }
    followHash();
    globalThis.addEventListener("hashchange", followHash);
    return () => {
      globalThis.removeEventListener("hashchange", followHash);
    };
  }, [deck, move]);

  // 現在地を URL に写す。履歴は積まない (戻るボタンでページを 1 枚ずつ戻らせない)。
  useEffect(() => {
    if (!playing) return;
    /*
     * ページ番号でないハッシュ (読み物の見出しや脚注への行き先) で開いたときは、最初の
     * ページに居る間は書き換えない。書き換えると、その行き先へ飛べなくなる。
     */
    const isAnchor = !/^#?\d*$/.test(globalThis.location.hash);
    if (isAnchor && position.page === 0 && position.step === 0) return;
    const hash = hashOf(position);
    if (globalThis.location.hash !== hash) globalThis.history.replaceState(null, "", hash);
  }, [playing, position]);

  /*
   * 読み手がスライドに向き合っているか。最後に押した場所がスライドの中なら真。
   * スクロールにも使うキー (Space、PageDown、上下の矢印、Home / End) を取ってよいかを
   * これで決める。いつでも取ると、下の読み物へキーボードで降りられなくなる。
   */
  const deckRef = useRef<HTMLDivElement>(null);
  const engagedRef = useRef(false);
  useEffect(() => {
    function onPointerDownAnywhere(event: PointerEvent): void {
      engagedRef.current =
        event.target instanceof Node && deckRef.current?.contains(event.target) === true;
    }
    document.addEventListener("pointerdown", onPointerDownAnywhere);
    return () => {
      document.removeEventListener("pointerdown", onPointerDownAnywhere);
    };
  }, []);

  const isEngaged = useCallback(
    () => engagedRef.current || document.fullscreenElement !== null,
    [],
  );
  useSlideKeys({ deck, positionRef, move, isEngaged });

  const goNext = useCallback(() => {
    move(next(deck, positionRef.current));
  }, [deck, move]);
  const goPrevious = useCallback(() => {
    move(previous(deck, positionRef.current));
  }, [deck, move]);

  const swipeStart = useRef<number | null>(null);
  const onPointerDown = (event: React.PointerEvent): void => {
    swipeStart.current = event.pointerType === "touch" ? event.clientX : null;
  };
  const onPointerUp = (event: React.PointerEvent): void => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (start === null) return;
    const moved = event.clientX - start;
    if (moved <= -SWIPE_THRESHOLD) goNext();
    if (moved >= SWIPE_THRESHOLD) goPrevious();
  };
  // マウスで押したら送る。指は払って送るので、押しただけでは送らない (誤って送らせない)。
  const onClick = (event: React.MouseEvent): void => {
    if (!playing || (event.nativeEvent as PointerEvent).pointerType === "touch") return;
    if ((event.target as Element).closest(INTERACTIVE) !== null) return;
    if ((globalThis.getSelection()?.toString() ?? "") !== "") return;
    goNext();
  };

  /*
   * 発表者画面からの全画面の頼み。押したのは向こうの窓なので、押した事実を譲り受けて始める。
   * 譲り受けに対応しないブラウザでは断られるので、そのことを返す。
   */
  useEffect(() => {
    function onMessage(event: MessageEvent<unknown>): void {
      if (event.origin !== globalThis.location.origin || event.data !== FULLSCREEN_REQUEST) return;
      stageRef.current?.requestFullscreen().catch(refuseFullscreen);
    }
    globalThis.addEventListener("message", onMessage);
    return () => {
      globalThis.removeEventListener("message", onMessage);
    };
  }, [refuseFullscreen]);

  /*
   * 動き出したら、隠れているページの画像もすべて読む。遅延読み込みのままだと、送った先で
   * 絵が一拍遅れて出て、印刷では空のまま刷られる。会場の回線が途中で切れても困らない。
   *
   * 描くたびに見直す。Mermaid やページの差し替えで、画像があとから増えることがあるため。
   */
  useEffect(() => {
    for (const image of stageRef.current?.querySelectorAll("img") ?? []) image.loading = "eager";
  });

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen();
      return;
    }
    void stageRef.current?.requestFullscreen();
  }, []);

  return (
    <div ref={deckRef} className="slide-deck" data-playing={playing ? "" : undefined}>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- 同じ働きはキー (window の keydown) と下の操作の並びが持つ */}
      <div
        ref={stageRef}
        className="slide-stage"
        onClick={onClick}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        {numbered(deck.pages).map(({ item: page, number }) => (
          // ページは並べ替わらないので、ページ番号がそのまま身元になる。
          <div
            key={number}
            className={`slide-frame ${number === position.page + 1 ? "is-current" : ""}`}
          >
            <SlidePage
              page={page}
              number={number}
              // 見ていないページは全部出した姿で持つ (戻ったときと、再生していないとき)。
              step={number === position.page + 1 ? position.step : Number.POSITIVE_INFINITY}
              context={context}
            />
          </div>
        ))}
      </div>

      <div className="slide-controls" role="group" aria-label={labels.controls}>
        <button
          type="button"
          className="slide-control sheet-pill press-control"
          onClick={goPrevious}
          disabled={position.page === 0 && position.step === 0}
        >
          {labels.previous}
        </button>
        <p className="slide-position" aria-live="polite">
          {position.page + 1} / {deck.pages.length}
        </p>
        <button
          type="button"
          className="slide-control sheet-pill press-control"
          onClick={goNext}
          disabled={isAtEnd(context, position)}
        >
          {labels.next}
        </button>
        <button
          type="button"
          className="slide-control sheet-pill press-control"
          onClick={toggleFullscreen}
        >
          {labels.fullscreen}
        </button>
        {presenter !== undefined && (
          <button
            type="button"
            className="slide-control sheet-pill press-control"
            onClick={() => {
              // 名前を付けて開くので、もう一度押しても窓は増えない。
              globalThis.open(presenter.href, "slide-presenter", "popup,width=1280,height=800");
            }}
          >
            {labels.presenter}
          </button>
        )}
        <button
          type="button"
          className="slide-control sheet-pill press-control"
          onClick={() => {
            globalThis.print();
          }}
        >
          {labels.print}
        </button>
      </div>
    </div>
  );
}

function subscribeToNothing(): () => void {
  return () => {};
}

function isInBrowser(): boolean {
  return true;
}

function isOnServer(): boolean {
  return false;
}

function isAtEnd(context: SlideContext, position: SlidePosition): boolean {
  const end = next(context.deck, position);
  return end.page === position.page && end.step === position.step;
}

/**
 * ページの入れ替えを、ブラウザの View Transitions に載せる。
 *
 * 使えないブラウザと、動きを減らす設定の読み手には、そのまま入れ替える。
 * 種類 (`slide-page` / `slide-chapter`) は CSS が読み、章をまたぐときだけ動きを変える。
 */
function transition(update: () => void, type: string): void {
  const reduced = globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof document.startViewTransition !== "function") {
    update();
    return;
  }
  const run = (): void => {
    flushSync(update);
  };
  try {
    document.startViewTransition({ update: run, types: [type] });
  } catch {
    // 種類を受け取らない実装 (古い Chrome)。動きは既定のものになる。
    document.startViewTransition(run);
  }
}
