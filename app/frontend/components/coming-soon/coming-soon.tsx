import { useTranslation } from "react-i18next";

interface ComingSoonProps {
  /** ページの名前。ヘッダーのナビに出ている字と揃える。 */
  readonly heading: string;
  /** ここに何が置かれるのか。空手で帰さないための一文。 */
  readonly description: string;
}

/**
 * まだ中身の無いページ。
 *
 * ヘッダーのナビには `/about` `/slides` `/works` を並べてある。行き先が 404 だと
 * 「壊れている」に見えるので、**何が置かれる場所なのか**だけを置いておく。
 * ナビに並べていない `/notes` も同じ姿で出す (URL は実在するので 404 にはしない)。
 *
 * 「戻る」導線はここに持たない。ヘッダーが全ページに出ていて、そこから行ける先は
 * この文章のすぐ上に並んでいる。同じものを二度出すと、行き止まりに見える。
 */
export function ComingSoon({ heading, description }: ComingSoonProps): React.JSX.Element {
  const { t } = useTranslation();

  return (
    <div className="coming-soon">
      <p className="coming-soon-badge">{t("comingSoon.badge")}</p>
      <h1 className="coming-soon-heading" lang="en">
        {heading}
      </h1>
      <p className="coming-soon-text">{description}</p>
    </div>
  );
}
