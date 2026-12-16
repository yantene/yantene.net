import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ArticleShelf } from "./article-shelf";
import type { ArticleTimelineItemProps } from "~/frontend/components/article-timeline/article-timeline-item";

/*
 * Bridgy が記事の並びを見つける経路。棚に替えても、h-feed が 1 つで、各項目が
 * h-entry として URL・題・日付を持つことは変わらない。
 */
const articles: ArticleTimelineItemProps[] = [
  {
    slug: "hello",
    title: "こんにちは",
    summary: "ようこそ",
    imageUrl: "/cover.png",
    publishedOn: "2026-08-01",
    language: "ja",
  },
  {
    slug: "older",
    title: "むかしの話",
    summary: "むかしむかし",
    imageUrl: null,
    publishedOn: "2025-03-04",
  },
];

function renderShelf(isGroupedByYear: boolean): HTMLElement {
  const { container } = render(
    <MemoryRouter>
      <ArticleShelf articles={articles} groupByYear={isGroupedByYear} />
    </MemoryRouter>,
  );
  return container;
}

describe("ArticleShelf の microformats2", () => {
  it("平らな並びでは h-feed が 1 つ", () => {
    expect(renderShelf(false).querySelectorAll(":scope .h-feed")).toHaveLength(1);
  });

  it("年で束ねても h-feed は 1 つ", () => {
    expect(renderShelf(true).querySelectorAll(":scope .h-feed")).toHaveLength(1);
  });

  it("各項目が h-entry として URL と題と日付を持つ", () => {
    const entries = [...renderShelf(true).querySelectorAll(":scope .h-entry")];
    expect(entries).toHaveLength(articles.length);

    const [first] = entries;
    expect(first.querySelector(":scope .u-url")?.getAttribute("href")).toBe("/articles/hello");
    expect(first.querySelector(":scope .p-name")?.textContent).toBe("こんにちは");
    expect(first.querySelector(":scope .dt-published")?.getAttribute("datetime")).toBe(
      "2026-08-01",
    );
  });
});

describe("ArticleShelf の年の段", () => {
  it("年ごとに見出しが立つ", () => {
    const years = [...renderShelf(true).querySelectorAll(":scope h2")].map((h) => h.textContent);
    expect(years).toEqual(["2026", "2025"]);
  });

  it("段に分けないときは年の見出しを出さない", () => {
    expect(renderShelf(false).querySelectorAll(":scope h2")).toHaveLength(0);
  });
});
