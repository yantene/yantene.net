import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { SlideShelf } from "./slide-shelf";
import type { PublicSlide } from "~/backend/handlers/slides/slide-view";

const base: PublicSlide = {
  slug: "a",
  title: "甲",
  summary: "",
  publishedOn: "2026-10-04",
  event: null,
  pageCount: 3,
  language: "ja",
};

describe("SlideShelf", () => {
  it("links each cover to its slides", () => {
    render(
      <MemoryRouter>
        <SlideShelf slides={[base, { ...base, slug: "b", title: "乙" }]} />
      </MemoryRouter>,
    );
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/slides/a",
      "/slides/b",
    ]);
  });

  /* 街の線画は 34KB ある。枚数だけ埋め込むと、一覧がそのぶん重くなる。 */
  it("embeds the skyline once and refers to it from the other covers", () => {
    const { container } = render(
      <MemoryRouter>
        <SlideShelf slides={["a", "b", "c"].map((slug) => ({ ...base, slug }))} />
      </MemoryRouter>,
    );
    const source = container.querySelector(".slide-skyline > svg[id]");
    const uses = [...container.querySelectorAll(".slide-skyline > svg > use")].slice(-2);
    expect(uses.map((use) => use.getAttribute("href"))).toEqual([
      `#${source?.id ?? ""}`,
      `#${source?.id ?? ""}`,
    ]);
  });
});
