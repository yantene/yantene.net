import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { sampleSlideContext } from "./slide-fixture";
import { SlidePage } from "./slide-page";

function render(markdown: string, step = Number.POSITIVE_INFINITY): Document {
  const context = sampleSlideContext(markdown);
  const page = context.deck.pages[1];
  if (page === undefined) throw new Error("no page");
  return new DOMParser().parseFromString(
    renderToStaticMarkup(
      <MemoryRouter>
        <SlidePage page={page} number={2} step={step} context={context} />
      </MemoryRouter>,
    ),
    "text/html",
  );
}

describe("SlidePage: 名前の付いた項目", () => {
  /* 順序のあるものは順に語る。部品に組んでも 1 つずつ出る。 */
  it("reveals the steps of a flow one by one", () => {
    const flow = "## 題\n\n1. **聞く**\n2. **作る**\n3. **確かめる**\n";
    expect(render(flow, 1).querySelectorAll(".slide-flow > .is-pending")).toHaveLength(1);
    expect(render(flow).querySelectorAll(".is-pending")).toHaveLength(0);
  });

  it("splits a quantity into the number and its unit, sign included", () => {
    const labels = [
      ...render("## 題\n\n- **-75%** 遅延\n- **約 270 億** 行\n").querySelectorAll(
        ".slide-item-label",
      ),
    ];
    expect(labels.map((label) => label.firstChild?.textContent)).toEqual(["-75", "約"]);
    expect(labels.map((label) => label.textContent)).toEqual(["-75%", "約270億"]);
  });

  it("puts components side by side on one page", () => {
    const page = render("## 題\n\n1. **A** a\n2. **B** b\n\n> [!NOTE]\n> 補足\n\n**結論**\n");
    expect(page.querySelector(".slide-flow")).not.toBeNull();
    expect(page.querySelector(".slide-block-blockquote")).not.toBeNull();
    expect(page.querySelector(".slide-takeaway")?.textContent).toBe("結論");
  });
});

describe("SlidePage: 画像", () => {
  it("shows the image title as a caption, not as a tooltip", () => {
    const page = render('## 題\n\n![絵](/a.png "説明")\n');
    expect(page.querySelector("figcaption")?.textContent).toBe("説明");
    expect(page.querySelector("img")?.hasAttribute("title")).toBe(false);
  });

  it("keeps the alternative text when the image stands in for the heading", () => {
    const page = render("## ![夜空](/a.png)\n");
    expect(page.querySelector("h2")).toBeNull();
    expect(page.querySelector("img")?.getAttribute("alt")).toBe("夜空");
  });
});
