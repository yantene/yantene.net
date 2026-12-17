import { screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n();
import { describe, expect, it } from "vitest";
import About from "./about";
import { sampleHistory } from "~/frontend/components/profile/profile-fixture";

/*
 * `/about` の節の並び。
 *
 * 名乗り (題・定義文・目次・情報の箱)、本文の節、関連項目の順に積む。作ったものは
 * `/works` が出すので、ここには並べない (同じ作品を 2 か所に置かない)。
 * 経歴の年表はこのページに出さず、関連項目と来歴の節から下層ページ (`/about/history`) へ
 * 送る。**ページの頭にあるのは名前と、このページに何があるかの一覧。**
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
      ],
    },
    sections: [{ id: "favorites", text: "Favorites", level: 2 }],
    history: sampleHistory,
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

  it("経歴の年表は出さず、関連項目から下層ページへ送る", async () => {
    const container = await renderPage();

    expect(container.querySelector(".profile-history")).toBeNull();
    expect(hrefs(container, ".about-see-also")).toEqual(["/about/history", "/about/gear"]);
  });

  it("経歴を 1 件も書いていなければ、年表への入口を置かない", async () => {
    const container = await renderPage({ history: [] });

    // 行き先の無い入口を残さない。ほかの下層ページへの入口は残る。
    expect(hrefs(container, ".about-see-also")).toEqual(["/about/gear"]);
  });

  it("下層ページが 1 つも無ければ、関連項目の節ごと出さない", async () => {
    const container = await renderPage({ history: [], subPages: [] });

    expect(container.querySelector(".about-see-also")).toBeNull();
    expect(screen.queryByRole("link", { name: "関連項目" })).toBeNull();
  });
});
