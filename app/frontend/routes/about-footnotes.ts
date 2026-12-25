import type { FootnoteDefinition, Nodes, Root, RootContent } from "mdast";

/*
 * `/about` の脚注をページ通しに揃える。
 *
 * `/about` は本文を節ごと、札の前後ごとに小分けにして描く。脚注は描いた木の中でしか
 * 解決されないので、そのままでは番号が塊ごとに 1 から振り直しになり、定義だけを置いた
 * 塊 (参照が 1 つも無い) では中身ごと捨てられる。記事ページは本文を 1 回で描くので
 * 起きない。
 *
 * そこで、番号は本文全体で参照が初めて出てくる順に振り、各塊にはその塊が参照する
 * 定義だけを添えて描く (触ったときのチップはこれで出る)。一覧は末尾で 1 回だけ描く。
 */

/** 脚注の識別子を、toHast が使う形 (大文字) に揃える。 */
export function footnoteKey(identifier: string): string {
  return identifier.toUpperCase();
}

export interface PageFootnotes {
  /** 識別子 (大文字) → ページ通しの番号。参照が初めて出てくる順に 1 から。 */
  readonly numbers: ReadonlyMap<string, number>;
  /** 識別子 (大文字) → 定義。 */
  readonly definitions: ReadonlyMap<string, FootnoteDefinition>;
}

/** 木を出てくる順にたどり、脚注の参照の識別子 (大文字) を並べる。重複は残す。 */
function referencesIn(node: Nodes): readonly string[] {
  if (node.type === "footnoteReference") return [footnoteKey(node.identifier)];
  if (!("children" in node)) return [];
  const children: readonly Nodes[] = node.children;
  return children.flatMap((child) => referencesIn(child));
}

/**
 * 本文全体から、通しの番号と定義を集める。
 *
 * 定義の無い参照には番号を振らない (toHast も素の文字に戻す)。定義の中から参照している
 * 脚注は数えない (記事ページの描き方と同じく、一覧の中で解決させない)。
 */
export function collectPageFootnotes(root: Root): PageFootnotes {
  const definitions = new Map(
    root.children
      .filter((node): node is FootnoteDefinition => node.type === "footnoteDefinition")
      .map((node) => [footnoteKey(node.identifier), node] as const),
  );
  const ordered = [
    ...new Set(
      root.children
        .filter((node) => node.type !== "footnoteDefinition")
        .flatMap((node) => referencesIn(node)),
    ),
  ].filter((key) => definitions.has(key));
  return {
    numbers: new Map(ordered.map((key, index) => [key, index + 1] as const)),
    definitions,
  };
}

/** 脚注の定義を除く。定義は本文の塊ではなく、末尾の一覧に出す。 */
export function withoutFootnoteDefinitions(nodes: readonly RootContent[]): readonly RootContent[] {
  return nodes.filter((node) => node.type !== "footnoteDefinition");
}

/** 塊の木に、その塊が参照する脚注の定義を添える。 */
export function withReferencedDefinitions(root: Root, footnotes: PageFootnotes): Root {
  const used = [...new Set(referencesIn(root))].flatMap((key) => {
    const definition = footnotes.definitions.get(key);
    return definition === undefined ? [] : [definition];
  });
  return used.length === 0 ? root : { ...root, children: [...root.children, ...used] };
}

/**
 * 末尾の一覧を描くための木。参照を通しの番号の順に 1 段落に並べ、定義をすべて添える。
 *
 * 段落そのものは描かない (`MdastRenderer` の `footnotePart: "list"` が一覧だけを残す)。
 * 参照を並べるのは、toHast が一覧に載せるのが参照された定義だけで、並びも参照の順に
 * なるため。
 */
export function footnoteListRoot(footnotes: PageFootnotes): Root | null {
  const keys = [...footnotes.numbers.entries()]
    .toSorted(([, a], [, b]) => a - b)
    .map(([key]) => key);
  const definitions = keys.flatMap((key) => {
    const definition = footnotes.definitions.get(key);
    return definition === undefined ? [] : [definition];
  });
  if (definitions.length === 0) return null;
  return {
    type: "root",
    children: [
      {
        type: "paragraph",
        children: definitions.map((definition) => ({
          type: "footnoteReference" as const,
          identifier: definition.identifier,
          label: definition.label,
        })),
      },
      ...definitions,
    ],
  };
}
