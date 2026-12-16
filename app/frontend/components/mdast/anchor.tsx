import { Children } from "react";
import { HiArrowUp } from "react-icons/hi2";
import { Link } from "react-router";

/** 脚注から本文へ戻るリンクに、toHast が既定で入れる字。 */
const BACK_REFERENCE_MARK = "↩";

/**
 * 脚注の戻りリンクの「↩」を上向きの小さな矢印に差し替える。
 *
 * 「↩」は多くの環境で色付きの絵文字として描かれ、本文の字から浮く。同じ参照を 2 度
 * 以上しているときは `↩<sup>2</sup>` になるので、字だけを差し替えて番号は残す。
 * 読み上げは toHast が付ける aria-label (「Back to reference 1」) が受け持つので、
 * 絵は読み上げから隠す。
 */
function withBackReferenceIcon(children: React.ReactNode): React.ReactNode {
  return Children.map(children, (child) =>
    child === BACK_REFERENCE_MARK ? (
      <HiArrowUp className="footnote-backref-icon" aria-hidden="true" />
    ) : (
      child
    ),
  );
}

/**
 * a 要素: ページ内アンカーだけ React Router の Link に通す。
 *
 * 素の `<a href="#...">` は `<ScrollRestoration>` がブラウザのハッシュジャンプを
 * 打ち消すためスクロールしない (目次が Link を使っているのと同じ理由)。本文で
 * ページ内アンカーになるのは脚注の行き来なので、これが無いと注へ飛べない。
 *
 * 外部・内部リンクは素の `<a>` のまま返す。Router の文脈を要らない場所でも
 * 描けるようにしておくため。
 */
export function Anchor({
  href,
  children,
  ...rest
}: Readonly<React.ComponentPropsWithoutRef<"a">>): React.JSX.Element {
  if (href === undefined || !href.startsWith("#")) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  const isBackReference = "data-footnote-backref" in rest;
  return (
    <Link to={href} {...rest}>
      {isBackReference ? withBackReferenceIcon(children) : children}
    </Link>
  );
}
