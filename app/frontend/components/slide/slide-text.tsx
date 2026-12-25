import { Fragment } from "react";
import { toString as mdastToString } from "mdast-util-to-string";
import type { PhrasingContent } from "mdast";
import { InlineMath } from "~/frontend/components/mdast/mdast-renderer";

interface SlideTextProps {
  readonly nodes: readonly PhrasingContent[];
}

/**
 * 題・見せる一文・項目の名前に出す字。強調とコードと数式だけを残す。
 *
 * 本文の描画 (`MdastRenderer`) は段落の器ごと出すので、見出しの中には置けない。
 * **リンクは字だけにする。** 題を押すとページが送られるので、押し場所が重なる。
 * 脚注の参照も落とす (番号は本文の側に出る)。
 */
export function SlideText({ nodes }: SlideTextProps): React.JSX.Element {
  return (
    <>
      {nodes.map((node, index) => (
        // 並べ替わらない字の並びなので、順番がそのまま身元になる。
        // oxlint-disable-next-line react/no-array-index-key
        <Fragment key={index}>{renderNode(node)}</Fragment>
      ))}
    </>
  );
}

function renderNode(node: PhrasingContent): React.ReactNode {
  switch (node.type) {
    case "text": {
      return node.value;
    }
    case "strong": {
      return (
        <strong>
          <SlideText nodes={node.children} />
        </strong>
      );
    }
    case "delete": {
      return (
        <del>
          <SlideText nodes={node.children} />
        </del>
      );
    }
    case "emphasis":
    case "link":
    case "linkReference": {
      return <SlideText nodes={node.children} />;
    }
    case "inlineCode": {
      return <code>{node.value}</code>;
    }
    case "inlineMath": {
      return <InlineMath node={node} />;
    }
    case "break": {
      return <br />;
    }
    case "footnoteReference": {
      return null;
    }
    default: {
      return mdastToString(node);
    }
  }
}
