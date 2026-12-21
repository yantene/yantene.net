import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { HiChevronLeft, HiChevronRight } from "react-icons/hi2";
import { CURRENT_ICON_FROM, PAST_ICONS } from "./icon-history";
import CharacterSvg from "~/frontend/assets/yantene-character.svg?react";

interface PeriodProps {
  readonly from: string;
  /** まだ使っているものには無い。 */
  readonly to?: string;
}

function Period({ from, to }: PeriodProps): React.JSX.Element {
  return (
    <>
      <time dateTime={from}>{from}</time>
      {" – "}
      {to !== undefined && <time dateTime={to}>{to}</time>}
    </>
  );
}

/**
 * 歴代のアイコン。左が古く、右の端がいまのアイコン。絵の下に使っていた時期を出す。
 *
 * 器は横に送れる並び (scroll-snap) で、指でもホイールでも送れる。左右のボタンは JavaScript が
 * 動くときの近道。**並びは新しい順に書き、CSS の row-reverse で左右を返す。** こうすると
 * 送りの起点が右端になり、JavaScript を待たずに、いまのアイコンが見えた状態で始まる。
 */
export function IconSlider(): React.JSX.Element {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLUListElement>(null);
  // いまのアイコンから何枚戻ったか。
  const [back, setBack] = useState(0);

  useEffect(() => {
    const track = trackRef.current;
    if (track === null) return;
    const measure = (): void => {
      if (track.clientWidth === 0) return;
      setBack(Math.round(Math.abs(track.scrollLeft) / track.clientWidth));
    };
    measure();
    track.addEventListener("scroll", measure, { passive: true });
    return () => {
      track.removeEventListener("scroll", measure);
    };
  }, []);

  const show = useCallback((next: number): void => {
    const track = trackRef.current;
    // row-reverse の並びでは、左へ戻るほど scrollLeft が負に増える。
    track?.scrollTo({ left: -next * track.clientWidth });
  }, []);

  return (
    <div className="icon-slider" role="group" aria-label={t("about.iconsLabel")}>
      <ul ref={trackRef} className="icon-slider-track">
        <li className="icon-slider-item">
          <div className="icon-slider-window">
            <CharacterSvg
              className="icon-slider-character"
              role="img"
              aria-label={t("about.icons.current")}
            />
          </div>
          <p className="icon-slider-period">
            <Period from={CURRENT_ICON_FROM} />
          </p>
        </li>
        {PAST_ICONS.toReversed().map((icon, index, newestFirst) => (
          <li key={icon.id} className="icon-slider-item">
            <div className="icon-slider-window">
              <img
                src={icon.src}
                alt={t(`about.icons.${icon.id}`)}
                width={552}
                height={552}
                loading="lazy"
                decoding="async"
                className="icon-slider-image"
              />
            </div>
            <p className="icon-slider-period">
              <Period from={icon.from} to={newestFirst[index - 1]?.from ?? CURRENT_ICON_FROM} />
            </p>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="icon-slider-button icon-slider-older press-control"
        aria-label={t("about.olderIcon")}
        disabled={back >= PAST_ICONS.length}
        onClick={() => {
          show(back + 1);
        }}
      >
        <HiChevronLeft aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-slider-button icon-slider-newer press-control"
        aria-label={t("about.newerIcon")}
        disabled={back === 0}
        onClick={() => {
          show(back - 1);
        }}
      >
        <HiChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
