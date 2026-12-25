import { HiArrowLeft } from "react-icons/hi2";
import { Link } from "react-router";
import type { ReactNode } from "react";

interface PageHeadProps {
  /** 欧文の名前 (「Articles」「History」)。場所の名前なので訳さない。ドットの書体で出す。 */
  readonly name?: string;
  /**
   * 和文の題。欧文の名前があればその脇に小さく添え、無ければ題そのもの (h1) として出す。
   * 欧文の名前と同じ字なら添えない (英語の表示で同じ語が 2 つ並ぶ)。
   */
  readonly title?: string;
  /** 題の言語。書き手が付けた題 (コンテンツ) のときに渡す。 */
  readonly titleLang?: string;
  /** 題 (h1) に足すクラス。microformats2 の `p-name` のように、題に意味を付けるとき。 */
  readonly titleClassName?: string;
  /** 一つ上の場所へ戻る丸い矢印。行き先と、読み上げ用の名前。 */
  readonly back?: { readonly to: string; readonly label: string };
  /** 題に続く一文。この場所に何があるかを言う。 */
  readonly children?: ReactNode;
}

/**
 * ページの頭。面 (デザインシステム) の上の、一覧と下層のページはこれで始める
 * (トップのヒーローと /about の名乗りは別。あの 2 つはそのページだけの頭)。
 *
 * 左に戻る丸い矢印 (あれば)、題、下にインクの罫、その下に一文。場所の名前はドットの欧文、
 * 書き手が付けた題は本文の書体。戻る導線は文字のリンクにしない。
 */
export function PageHead({
  name,
  title,
  titleLang,
  titleClassName,
  back,
  children,
}: PageHeadProps): React.JSX.Element {
  const sub = name !== undefined && title !== undefined && title !== name ? title : undefined;

  return (
    <header className="sheet-page-head">
      <div className="sheet-page-head-row">
        {back !== undefined && (
          <Link
            to={back.to}
            className="sheet-go press-control"
            aria-label={back.label}
            title={back.label}
          >
            <HiArrowLeft aria-hidden="true" />
          </Link>
        )}
        {name === undefined ? (
          <h1
            className={`sheet-page-head-title ${titleClassName ?? ""}`.trimEnd()}
            lang={titleLang}
          >
            {title}
          </h1>
        ) : (
          <h1 className="sheet-page-head-title sheet-page-head-name" lang="en">
            {name}
          </h1>
        )}
        {sub !== undefined && <span className="sheet-head-sub">{sub}</span>}
      </div>
      {children !== undefined && <p className="sheet-page-head-lead">{children}</p>}
    </header>
  );
}
