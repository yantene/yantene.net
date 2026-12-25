import { useCallback, useEffect, useRef, useState } from "react";
import { SlideNodes, SlidePage } from "./slide-page";
import { FIRST_POSITION, next, previous } from "./slide-navigation";
import { requestFullscreenOf } from "./slide-sync";
import { useSlideKeys } from "./use-slide-keys";
import { useSlideSync } from "./use-slide-sync";
import { formatElapsed, useStopwatch } from "./use-stopwatch";
import type { SlideContext } from "./slide-page";
import type { SlidePosition } from "./slide-navigation";

export interface SlidePresenterLabels {
  readonly previous: string;
  readonly next: string;
  readonly controls: string;
  /** 右上に出す、次の一手の名前。 */
  readonly upNext: string;
  readonly end: string;
  readonly notes: string;
  readonly noNotes: string;
  readonly elapsed: string;
  readonly start: string;
  readonly pause: string;
  readonly reset: string;
  /** 投影する窓を全画面にするボタン。 */
  readonly fullscreen: string;
  readonly fullscreenRefused: string;
  readonly linked: string;
  readonly unlinked: string;
}

export interface SlidePresenterProps {
  readonly slug: string;
  readonly context: SlideContext;
  readonly labels: SlidePresenterLabels;
}

/** 発表者画面ではスクロールするものがノートしか無いので、送るキーをいつでも取る。 */
const always = (): boolean => true;

/**
 * 発表者画面。いまのスライド、次の一手、ノート、経過時間 (ADR 0058)。
 *
 * 投影する窓 (`SlideDeck`) とは別の窓で開き、どちらで送っても同じ場所に居る。
 * 「次」に出すのは次のページではなく**次に送ったときの姿**なので、段のあるページでは、
 * 次に出る項目が見える。
 */
export function SlidePresenter({ slug, context, labels }: SlidePresenterProps): React.JSX.Element {
  const { deck } = context;
  const [position, setPosition] = useState<SlidePosition>(FIRST_POSITION);
  const positionRef = useRef(position);
  useEffect(() => {
    positionRef.current = position;
  }, [position]);
  const watch = useStopwatch();
  const { start } = watch;

  // 表紙から動いたら話し始めたとみなす。計り忘れると、時間の分からない発表になる。
  const apply = useCallback((to: SlidePosition) => {
    positionRef.current = to;
    setPosition(to);
  }, []);
  const [refused, setRefused] = useState(false);
  const onFullscreenRefused = useCallback(() => {
    setRefused(true);
  }, []);
  const { linked, publish } = useSlideSync({
    role: "presenter",
    slug,
    deck,
    positionRef,
    onMove: apply,
    onFullscreenRefused,
  });
  const move = useCallback(
    (to: SlidePosition) => {
      if (isSame(to, positionRef.current)) return;
      start();
      apply(to);
      publish(to);
    },
    [apply, publish, start],
  );
  useSlideKeys({ deck, positionRef, move, isEngaged: always });

  const page = deck.pages[position.page];
  const upcoming = next(deck, position);
  const upcomingPage = isSame(upcoming, position) ? undefined : deck.pages[upcoming.page];
  const notes = page !== undefined && "notes" in page ? page.notes : [];

  return (
    // 段を隠すのは再生中だけ。発表者画面は、投影している姿をそのまま写す。
    <div className="slide-deck slide-presenter" data-playing="">
      <div className="slide-presenter-bar">
        <p className="slide-presenter-elapsed" role="timer" aria-label={labels.elapsed}>
          {formatElapsed(watch.elapsed)}
        </p>
        <button
          type="button"
          className="sheet-pill press-control"
          onClick={watch.running ? watch.pause : watch.start}
        >
          {watch.running ? labels.pause : labels.start}
        </button>
        <button type="button" className="sheet-pill press-control" onClick={watch.reset}>
          {labels.reset}
        </button>
        {linked && (
          <button
            type="button"
            className="sheet-pill press-control"
            onClick={() => {
              setRefused(false);
              const opener: unknown = globalThis.opener;
              if (isWindow(opener)) requestFullscreenOf(opener);
              else setRefused(true);
            }}
          >
            {labels.fullscreen}
          </button>
        )}
        <p
          className="slide-presenter-link"
          role="status"
          data-linked={linked && !refused ? "" : undefined}
        >
          {linkStatus(labels, { linked, refused })}
        </p>
        <p className="slide-presenter-clock">{watch.now === null ? "" : clockOf(watch.now)}</p>
      </div>

      <div className="slide-presenter-now">
        {page !== undefined && (
          <div className="slide-frame is-current">
            <SlidePage
              page={page}
              number={position.page + 1}
              step={position.step}
              context={context}
            />
          </div>
        )}
        <div className="slide-controls" role="group" aria-label={labels.controls}>
          <button
            type="button"
            className="slide-control sheet-pill press-control"
            onClick={() => {
              move(previous(deck, position));
            }}
            disabled={isSame(previous(deck, position), position)}
          >
            {labels.previous}
          </button>
          <p className="slide-position" aria-live="polite">
            {position.page + 1} / {deck.pages.length}
          </p>
          <button
            type="button"
            className="slide-control sheet-pill press-control"
            onClick={() => {
              move(upcoming);
            }}
            disabled={upcomingPage === undefined}
          >
            {labels.next}
          </button>
        </div>
      </div>

      <section className="slide-presenter-next">
        <h2 className="slide-presenter-heading">{labels.upNext}</h2>
        {upcomingPage === undefined ? (
          <p className="slide-presenter-empty">{labels.end}</p>
        ) : (
          <div className="slide-frame is-current">
            <SlidePage
              page={upcomingPage}
              number={upcoming.page + 1}
              step={upcoming.step}
              context={context}
            />
          </div>
        )}
      </section>

      <section className="slide-presenter-notes">
        <h2 className="slide-presenter-heading">{labels.notes}</h2>
        {/* ページが替わったら頭から読めるよう、器ごと作り直してスクロールを戻す。 */}
        <div key={position.page} className="slide-presenter-notes-body">
          {notes.length === 0 ? (
            <p className="slide-presenter-empty">{labels.noNotes}</p>
          ) : (
            <SlideNodes nodes={notes} context={context} />
          )}
        </div>
      </section>
    </div>
  );
}

/** 開いた元の窓が残っているか。URL を直に開いたときや、元の窓を閉じたあとは無い。 */
function isWindow(opener: unknown): opener is Window {
  return typeof opener === "object" && opener !== null && "postMessage" in opener;
}

function linkStatus(
  labels: SlidePresenterLabels,
  { linked, refused }: { readonly linked: boolean; readonly refused: boolean },
): string {
  if (!linked) return labels.unlinked;
  return refused ? labels.fullscreenRefused : labels.linked;
}

function isSame(a: SlidePosition, b: SlidePosition): boolean {
  return a.page === b.page && a.step === b.step;
}

/** 発表者の手元の時計。`14:05` の形。 */
function clockOf(seconds: number): string {
  const date = new Date(seconds * 1000);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
