import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import CityscapeSvg from "~/frontend/assets/cityscape.svg?react";
import type { PublicSlide } from "~/backend/handlers/slides/slide-view";

interface SlideShelfProps {
  /** 新しい順。先頭の 1 本を大きく出す。 */
  readonly slides: readonly PublicSlide[];
}

/** 街の線画の素材の viewBox (cityscape.svg)。素材を描き直したら合わせる。 */
const CITY_VIEW_BOX = "0 0 407.1932 59.2666";
const CITY_ID = "slide-shelf-city";

/**
 * スライドの一覧。**表紙をそのまま小さく描いて並べる。**
 *
 * 字も余白も枠の幅に対する比で組んであるので、枠を小さくするだけで縮図になる
 * (`slide.css`)。画像を別に用意しなくてよく、テーマを直せば一覧の表紙も一緒に変わる。
 * 題は表紙の中に書いてあるので、下には繰り返さない (`/works` の方眼の板と同じ)。
 */
export function SlideShelf({ slides }: SlideShelfProps): React.JSX.Element {
  const { t } = useTranslation();
  return (
    <ul className="slide-shelf h-feed">
      {slides.map((slide, index) => (
        <li key={slide.slug} className="slide-shelf-item h-entry">
          <div className="slide-frame is-current">
            <div className="slide-page slide-page-cover">
              <div className="slide-skyline" aria-hidden="true">
                <City isSource={index === 0} />
              </div>
              <h2 className="slide-title" lang={slide.language}>
                <Link to={`/slides/${slide.slug}`} className="slide-shelf-link p-name u-url">
                  {slide.title}
                </Link>
              </h2>
            </div>
          </div>
          <div className="slide-shelf-body">
            <p className="slide-shelf-meta">
              <time className="dt-published" dateTime={slide.publishedOn}>
                {slide.publishedOn}
              </time>
              {slide.event !== null && <span>{slide.event.name}</span>}
              <span>{t("slides.pages", { count: slide.pageCount })}</span>
            </p>
            {slide.summary !== "" && (
              <p className="slide-shelf-summary p-summary" lang={slide.language}>
                {slide.summary}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 街の線画。34KB あるので、描くのは 1 枚目だけにして、残りはそれを参照する。 */
function City({ isSource }: { readonly isSource: boolean }): React.JSX.Element {
  if (isSource) return <CityscapeSvg id={CITY_ID} />;
  return (
    <svg viewBox={CITY_VIEW_BOX}>
      <use href={`#${CITY_ID}`} />
    </svg>
  );
}
