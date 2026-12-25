import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlideDeck } from "./slide-deck";
import { sampleSlideContext, sampleSlideLabels } from "./slide-fixture";
import { parseMarkdownBody } from "~/backend/services/markdown-body";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import { transcriptOf } from "~/lib/slides/deck";

/*
 * サーバーが描く姿。**JavaScript が動かない読み手・クローラー・印刷に届くのはこれ。**
 */
function serverMarkup(): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={["/slides/sample"]}>
      <SlideDeck context={sampleSlideContext()} labels={sampleSlideLabels} />
    </MemoryRouter>,
  );
}

function parse(markup: string): Document {
  return new DOMParser().parseFromString(markup, "text/html");
}

describe("SlideDeck のサーバー出力", () => {
  const document = parse(serverMarkup());

  it("renders every page, not only the first", () => {
    const pages = document.querySelectorAll(".slide-page");
    expect(pages).toHaveLength(sampleSlideContext().deck.pages.length);
    expect(document.body.textContent).toContain("ご清聴ありがとうございました");
  });

  /* 再生の印は、動き出してから立てる。サーバーが立てると、動かない環境で 1 枚しか見えない。 */
  it("does not claim to be playing", () => {
    expect(document.querySelector(".slide-deck")?.hasAttribute("data-playing")).toBe(false);
  });

  /* 最初の描画は必ず 1 ページ目 (サーバーはハッシュを見られない)。 */
  it("marks the first page as current", () => {
    const frames = [...document.querySelectorAll(".slide-frame")];
    expect(frames.map((frame) => frame.classList.contains("is-current"))).toEqual([
      true,
      ...Array.from({ length: frames.length - 1 }, () => false),
    ]);
  });

  /* 見ていないページは全部出した姿で持つ。段を隠す印を付けない。 */
  it("leaves no pending block on pages other than the current one", () => {
    expect(document.querySelectorAll(".is-pending")).toHaveLength(0);
    const stepped = document.querySelector("[data-revealed]");
    expect(stepped?.getAttribute("data-revealed")).toBe("3");
  });

  /* 語り (地の文) はスライドに出さない。読み物の側にだけ出る。 */
  it("keeps the narration out of the slides", () => {
    expect(document.body.textContent).not.toContain("ブログサービスでもよかったんですが");
  });

  /*
   * 見た目は静的なクラスの段階で持つ。連続値を style 属性に流さない。
   * 数式 (MathML) だけは組んだ側が style を持つ (記事と同じ。ADR 0007 / 0013)。
   * 表紙のロゴも、書き出した素材 (yantene-character.svg) の中身が持つ。
   */
  it("writes no style attribute of its own", () => {
    const logo = document.querySelector(".slide-cover-logo");
    expect(logo).not.toBeNull();
    const styled = [...document.querySelectorAll(".slide-deck [style]:not(math, math *)")];
    expect(styled.filter((element) => logo?.contains(element) !== true)).toHaveLength(0);
  });

  /*
   * 脚注の参照はリンクにしない。同じ原文を下の読み物も描くので、スライドの側も id を
   * 出すと 1 つのページに同じ id が 2 つ並ぶ。
   */
  it("shows footnote references as plain numbers without ids", () => {
    expect(document.querySelectorAll(".slide-deck [id^='user-content-fn']")).toHaveLength(0);
    expect(document.querySelector(".slide-layout-quote sup")?.textContent).toBe("1");
  });

  /* サイトのページと同じく、始まり (表紙) と終わり (最後の一言) に街を立てる。 */
  it("draws the skyline on the cover and on the closing statement only", () => {
    const pages = [...document.querySelectorAll(".slide-page")];
    const withSkyline = pages.flatMap((page, index) =>
      page.querySelector(".slide-skyline") === null ? [] : [index + 1],
    );
    expect(withSkyline).toEqual([1, 14]);
    expect(document.querySelector(".slide-skyline")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("names each page for assistive technology", () => {
    const first = document.querySelector(".slide-page");
    expect(first?.getAttribute("aria-roledescription")).toBe("slide");
    expect(first?.getAttribute("aria-label")).toBe("1 / 15");
  });
});

describe("題・名前・見せる一文の数式", () => {
  /* 数式ノードの値は LaTeX の原文なので、字として出すと `\\frac` がそのまま見える。 */
  it.each([
    ["題", String.raw`## 比 $\frac{a}{b}$`, ".slide-title"],
    ["見せる一文", "## 題\n\n" + String.raw`**比は $\frac{a}{b}$**`, ".slide-lead"],
    [
      "項目の名前",
      "## 題\n\n" + String.raw`- **$\frac{a}{b}$** 比` + "\n- **差** 引いたもの",
      ".slide-item-label",
    ],
  ])("draws MathML in the %s, not the LaTeX source", (_, markdown, selector) => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <SlideDeck context={sampleSlideContext(markdown)} labels={sampleSlideLabels} />
      </MemoryRouter>,
    );
    const page = parse(markup);
    // MathML が添える原文の控え。画面には出ない。
    for (const annotation of page.querySelectorAll("annotation")) annotation.remove();
    const shown = [...page.querySelectorAll(selector)].find(
      (element) => element.querySelector("math") !== null,
    );
    expect(shown?.querySelectorAll("mfrac")).toHaveLength(1);
    expect(page.body.textContent).not.toContain(String.raw`\frac`);
  });
});

/* 下端の出典も、題と同じく LaTeX の原文を字として出さない。 */
it.each([
  ["文中", String.raw`比は $\frac{a}{b}$ による。`],
  ["別行立て", "比は次による。\n\n    $$\n    " + String.raw`\frac{a}{b}` + "\n    $$"],
])("draws MathML in the sources at the foot (%s)", (_, note) => {
  const page = parse(
    renderToStaticMarkup(
      <MemoryRouter>
        <SlideDeck
          context={sampleSlideContext(`## 題\n\n- 項目[^1]\n\n[^1]: ${note}`)}
          labels={sampleSlideLabels}
        />
      </MemoryRouter>,
    ),
  );
  for (const annotation of page.querySelectorAll("annotation")) annotation.remove();
  const source = page.querySelector(".slide-sources > li");
  expect(source?.querySelectorAll("mfrac")).toHaveLength(1);
  expect(source?.textContent).toContain("による。");
  expect(source?.textContent).not.toContain(String.raw`\frac`);
});

/* 読み込む Noto Sans JP は 400 と 700 だけ (ADR 0017)。間の太さはどちらかに丸められる。 */
it("uses only the font weights that are loaded", () => {
  const css = readFileSync("app/frontend/components/slide/slide.css", "utf8");
  const weights = [...css.matchAll(/font-weight: ([^;]+);/g)].map((match) => match[1]);
  expect(new Set(weights)).toEqual(new Set(["400", "700"]));
});

/* 同じ原文を下の読み物も描く。同じ id が並ぶと、見出しへのリンクが隠れたスライドに当たる。 */
it("leaves the heading ids to the transcript", () => {
  const markdown = "## 題\n\n### 小見出し\n\n- 項目";
  const document = parse(
    renderToStaticMarkup(
      <MemoryRouter>
        <SlideDeck context={sampleSlideContext(markdown)} labels={sampleSlideLabels} />
        <MdastRenderer lang="ja" node={transcriptOf(parseMarkdownBody(markdown).mdast)} />
      </MemoryRouter>,
    ),
  );
  const owners = document.querySelectorAll('[id="小見出し"]');
  expect(owners).toHaveLength(1);
  expect(owners[0]?.closest(".slide-deck")).toBeNull();
});

describe("ページ送り", () => {
  /** 溜めておいた、ブラウザがまだ呼んでいない入れ替え。 */
  let pending: (() => void)[] = [];

  beforeEach(() => {
    pending = [];
    globalThis.history.replaceState(null, "", "#1");
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    // 本物と同じく、入れ替えはその場ではなく後から呼ばれる。
    Object.defineProperty(document, "startViewTransition", {
      configurable: true,
      value: ({ update }: { readonly update: () => void }) => {
        pending.push(update);
      },
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "startViewTransition");
    globalThis.history.replaceState(null, "", "#");
  });

  function start(markdown: string): HTMLElement {
    return render(
      <MemoryRouter>
        <SlideDeck context={sampleSlideContext(markdown)} labels={sampleSlideLabels} />
      </MemoryRouter>,
    ).container;
  }
  function settle(): void {
    act(() => {
      for (const update of pending.splice(0)) update();
    });
  }
  function positionIn(container: HTMLElement): string | null | undefined {
    return container.querySelector(".slide-position")?.textContent;
  }

  it("moves two pages when pressed twice before the first transition settles", () => {
    const container = start("## 1\n\n- a\n\n## 2\n\n- b\n\n## 3\n\n- c");
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    settle();
    expect(positionIn(container)).toBe("3 / 4");
  });

  /* 段はその場で進み、ページの入れ替えは後から来る。後から来たほうが段を戻さないこと。 */
  it("keeps a step taken while the page transition is pending", () => {
    const container = start("## 1\n\n1. a\n2. b\n3. c");
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    settle();
    const current = container.querySelector(".slide-frame.is-current [data-revealed]");
    expect(current?.getAttribute("data-revealed")).toBe("2");
  });

  /* Shift + 矢印は、読み物の字を選ぶ範囲を伸ばすキー。 */
  it("leaves Shift + arrow to text selection", () => {
    const container = start("## 1\n\n- a");
    fireEvent.keyDown(document.body, { key: "ArrowRight", shiftKey: true });
    settle();
    expect(positionIn(container)).toBe("1 / 2");
  });
});

/*
 * 横の払いをブラウザのスクロールに渡すと、`pointercancel` が来て `pointerup` が届かない。
 * jsdom は指の動きを再現しないので、宣言が在ることだけを見る。
 */
it("keeps horizontal swipes for itself while playing", () => {
  const css = readFileSync("app/frontend/components/slide/slide.css", "utf8");
  const rule = /\.slide-deck\[data-playing\] \.slide-stage \{([^}]*)\}/.exec(css)?.[1];
  expect(rule).toContain("touch-action: pan-y pinch-zoom;");
});
