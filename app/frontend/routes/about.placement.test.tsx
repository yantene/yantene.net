import { screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n();
import { describe, expect, it } from "vitest";
import About from "./about";

/*
 * `/about` の節の並び。
 *
 * 名乗り (題・定義文・目次・情報の箱)、本文の節、関連項目の順に積む。作ったものは
 * `/works` が出すので、ここには並べない (同じ作品を 2 か所に置かない)。
 * 経歴は年表にせず、来歴の節の地の文で語る (ADR 0057)。**ページの頭にあるのは名前と、
 * このページに何があるかの一覧。**
 *
 * 置き場所は見た目に出ないので (どの順でも「それらしく」出る)、ここで形を固定する。
 */
const ORIGIN = "https://yantene.net";

function loaderData(): unknown {
  return {
    locale: "ja",
    origin: ORIGIN,
    copyright: { from: 2024, to: 2026 },
    profile: {
      name: "やんてね",
      displayName: "やんてね",
      identity: {
        nameEn: null,
        familyName: null,
        givenName: null,
        alternateNames: [],
        jobTitle: null,
        description: null,
        descriptionEn: null,
      },
      language: "ja",
      tagline: ["東京で Web 開発者をやっています。"],
      socials: [],
    },
    mdast: {
      type: "root",
      children: [
        { type: "heading", depth: 2, children: [{ type: "text", value: "Favorites" }] },
        { type: "paragraph", children: [{ type: "text", value: "長い自己紹介。" }] },
        { type: "heading", depth: 2, children: [{ type: "text", value: "来歴" }] },
        { type: "paragraph", children: [{ type: "text", value: "愛知で生まれた。" }] },
      ],
    },
    sections: [
      { id: "favorites", text: "Favorites", level: 2 },
      { id: "来歴", text: "来歴", level: 2 },
    ],
    subPages: [{ slug: "gear", title: "使ってきた機材" }],
    linkCards: {},
    jsonLd: {},
  };
}

async function renderPage(overrides: object = {}): Promise<HTMLElement> {
  const Stub = createRoutesStub([
    {
      path: "/about",
      Component: About,
      loader: () => ({ ...(loaderData() as object), ...overrides }),
    },
  ]);
  const { container } = renderWithI18n(<Stub initialEntries={["/about"]} />, { router: false });

  await screen.findByRole("heading", { level: 1 });
  return container;
}

/*
 * 節を指す目印。本文の節は `.sheet-prose` (地の文の器) で指す。`.mdast-prose` は名乗りの中の
 * 定義文も拾うので、節の順を見る目印にはならない。
 */
const SECTIONS = [".h-card", ".about-toc", ".sheet-prose", ".about-see-also"] as const;

/** 目印の要素が本文に現れる順。`compareDocumentPosition` ではなく走査順で見る。 */
function orderOf(container: HTMLElement, selectors: readonly string[]): string[] {
  const found = new Map<Element, string>();
  for (const selector of selectors) {
    const element = container.querySelector(selector);
    if (element !== null) found.set(element, selector);
  }
  return [...container.querySelectorAll("*")].flatMap((node) => {
    const label = found.get(node);
    return label === undefined ? [] : [label];
  });
}

function hrefs(container: HTMLElement, selector: string): (string | null)[] {
  return [...container.querySelectorAll(`${selector} a`)].map((link) => link.getAttribute("href"));
}

/*
 * 脚注はページ通しにする。本文は節ごとに分けて描くが、番号は節をまたいで続き、一覧は
 * 末尾で 1 回だけ出す。塊ごとに描かせると番号が 1 から振り直しになり、定義だけの塊は
 * 中身ごと捨てられていた。
 */
describe("/about の脚注", () => {
  const withFootnotes = {
    mdast: {
      type: "root",
      children: [
        { type: "heading", depth: 2, children: [{ type: "text", value: "Favorites" }] },
        {
          type: "paragraph",
          children: [
            { type: "text", value: "一つ目" },
            { type: "footnoteReference", identifier: "a", label: "a" },
          ],
        },
        { type: "heading", depth: 2, children: [{ type: "text", value: "来歴" }] },
        {
          type: "paragraph",
          children: [
            { type: "text", value: "二つ目" },
            { type: "footnoteReference", identifier: "b", label: "b" },
          ],
        },
        {
          type: "footnoteDefinition",
          identifier: "a",
          label: "a",
          children: [{ type: "paragraph", children: [{ type: "text", value: "注 A。" }] }],
        },
        {
          type: "footnoteDefinition",
          identifier: "b",
          label: "b",
          children: [{ type: "paragraph", children: [{ type: "text", value: "注 B。" }] }],
        },
      ],
    },
  };

  it("番号は節をまたいで続く", async () => {
    const container = await renderPage(withFootnotes);

    const numbers = [...container.querySelectorAll("a[data-footnote-ref]")].map(
      (link) => link.textContent,
    );
    expect(numbers).toEqual(["1", "2"]);
  });

  it("一覧は 1 回だけ、本文の後、関連項目の前に出す", async () => {
    const container = await renderPage(withFootnotes);

    const lists = container.querySelectorAll("section[data-footnotes]");
    expect(lists).toHaveLength(1);
    expect([...lists[0].querySelectorAll("li")].map((item) => item.id)).toEqual([
      "user-content-fn-a",
      "user-content-fn-b",
    ]);
    expect(orderOf(container, ["section#来歴", ".about-footnotes", ".about-see-also"])).toEqual([
      "section#来歴",
      ".about-footnotes",
      ".about-see-also",
    ]);
  });
});

describe("/about の節の並び", () => {
  it("名乗りと目次の後に、本文、関連項目の順で出す", async () => {
    const container = await renderPage();

    // 1 つでも見つからなければ短い配列になって落ちる (印を取り違えたまま緑にしない)。
    expect(orderOf(container, SECTIONS)).toEqual([...SECTIONS]);
  });

  it("作ったものは並べない (`/works` が出す)", async () => {
    const container = await renderPage();

    expect(container.querySelector(".work-showcase")).toBeNull();
    expect(screen.queryByRole("heading", { name: /Works/u })).toBeNull();
  });

  it("来歴の節は地の文として出し、年表へは送らない", async () => {
    const container = await renderPage();

    const section = container.querySelector("section#来歴");
    expect(section?.classList.contains("about-section-prose")).toBe(true);
    expect(section?.textContent).toContain("愛知で生まれた。");
    expect(container.querySelector('a[href="/about/history"]')).toBeNull();
    expect(hrefs(container, ".about-see-also")).toEqual(["/about/gear"]);
  });

  it("サイトの中へのリンクだけの段落は、その場所に札で出し、関連項目では繰り返さない", async () => {
    const link = (url: string, text: string): object => ({
      type: "link",
      url,
      children: [{ type: "text", value: text }],
    });
    const container = await renderPage({
      mdast: {
        type: "root",
        children: [
          { type: "heading", depth: 2, children: [{ type: "text", value: "来歴" }] },
          { type: "paragraph", children: [link("/about/gear", "ガジェット遍歴")] },
          { type: "paragraph", children: [link("/works", "Works")] },
          {
            type: "paragraph",
            children: [{ type: "text", value: "文の中の" }, link("/articles", "記事")],
          },
          { type: "paragraph", children: [link("https://example.com/", "外")] },
        ],
      },
      sections: [{ id: "来歴", text: "来歴", level: 2 }],
    });

    expect(hrefs(container, "section#来歴 .about-page-cards")).toEqual(["/about/gear", "/works"]);
    expect(container.querySelector(".about-see-also")).toBeNull();
  });

  it("下層ページが 1 つも無ければ、関連項目の節ごと出さない", async () => {
    const container = await renderPage({ subPages: [] });

    expect(container.querySelector(".about-see-also")).toBeNull();
    expect(screen.queryByRole("link", { name: "関連項目" })).toBeNull();
  });
});
