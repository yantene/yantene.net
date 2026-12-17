import { Link } from "react-router";
import type { ReactNode } from "react";

interface SectionHeadProps {
  /** 欧文の名前 (「Latest」「History」)。場所の名前なので訳さない。 */
  readonly name?: string;
  /**
   * 和文の題。欧文の名前があればその脇に小さく添え、無ければ題そのものとして出す。
   * 欧文の名前だけで足りる節 (「Related articles」) では省ける。どちらかは必ず渡す。
   */
  readonly title?: string;
  /** 頭の右端に置く押しボタン。 */
  readonly action?: ReactNode;
  /** 名前そのものを行き先にするとき (「Works」→ /works) のパス。 */
  readonly nameTo?: string;
}

/**
 * 節の頭。面 (デザインシステム) の上の節は、どのページでもこれで始める。
 *
 * 欧文の名前、和文の題、右端に押しボタン。罫は引かない。欧文の名前と
 * 和文の題は 1 つの見出し (h2) の中に入れるので、読み上げでは「History 来歴」と続けて読まれる。
 *
 * ページごとに組みを書き写さないこと。写すと、同じ役の見出しが場所ごとに違う姿で出る。
 */
export function SectionHead({ name, title, action, nameTo }: SectionHeadProps): React.JSX.Element {
  const nameNode =
    name === undefined ? undefined : (
      <span className="sheet-head-name" lang="en">
        {name}
      </span>
    );

  return (
    <div className="sheet-head">
      <h2 className="sheet-head-heading">
        {nameNode === undefined ? (
          // 欧文の名前が無い節は、題だけを出す。
          <span className="sheet-section-title">{title}</span>
        ) : (
          <>
            {nameTo === undefined ? (
              nameNode
            ) : (
              <Link to={nameTo} className="press-control">
                {nameNode}
              </Link>
            )}
            {title !== undefined && <span className="sheet-head-sub">{title}</span>}
          </>
        )}
      </h2>
      {action}
    </div>
  );
}
