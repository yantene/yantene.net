import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, it } from "vitest";
import { MdastRenderer } from "./mdast-renderer";
import type { FootnotePart } from "./mdast-renderer";
import type { Root as MdastRoot } from "mdast";

/*
 * 本文を小分けにして描くページ (`/about`) のための口。番号をページ通しにし、本文と
 * 脚注の一覧を別々に描けること。渡さなければ今までどおり (記事ページ)。
 */
function md(markdown: string): MdastRoot {
  return unified().use(remarkParse).use(remarkGfm).parse(markdown);
}

const block = md(["本文[^x]。", "[^x]: 注の中身。"].join("\n\n"));

function ssr(props: {
  readonly footnoteNumbers?: ReadonlyMap<string, number>;
  readonly footnotePart?: FootnotePart;
}): Document {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={["/about"]}>
      <MdastRenderer lang="ja" node={block} {...props} />
    </MemoryRouter>,
  );
  return new DOMParser().parseFromString(html, "text/html");
}

describe("MdastRenderer: 脚注の番号と描く部分", () => {
  it("渡さなければ、木の中の順で番号を振り、本文と一覧の両方を描く", () => {
    const document = ssr({});

    expect(document.querySelector("a[data-footnote-ref]")?.textContent).toBe("1");
    expect(document.querySelector("section[data-footnotes]")).not.toBeNull();
  });

  it("番号の表を渡すと、参照にその番号を振る。id と行き先は識別子のまま", () => {
    const document = ssr({ footnoteNumbers: new Map([["X", 4]]) });
    const reference = document.querySelector("a[data-footnote-ref]");

    expect(reference?.textContent).toBe("4");
    expect(reference?.getAttribute("href")).toBe("/about#user-content-fn-x");
  });

  it("body では一覧を描かない", () => {
    const document = ssr({ footnotePart: "body" });

    expect(document.querySelector("a[data-footnote-ref]")).not.toBeNull();
    expect(document.querySelector("section[data-footnotes]")).toBeNull();
  });

  it("list では一覧だけを描く", () => {
    const document = ssr({ footnotePart: "list" });

    expect(document.querySelector("a[data-footnote-ref]")).toBeNull();
    expect(document.querySelector("li#user-content-fn-x")?.textContent).toContain("注の中身。");
  });
});
