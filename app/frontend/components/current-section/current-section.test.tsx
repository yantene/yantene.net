import { act } from "@testing-library/react";
import { useState } from "react";
import { createRoutesStub } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CurrentSection } from "./current-section";
import type { TocHeading } from "~/backend/handlers/articles/toc-headings";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n();

const headings: TocHeading[] = [
  { id: "intro", text: "はじめに", level: 2 },
  { id: "why", text: "なぜ自作するか", level: 2 },
  { id: "why-detail", text: "既存サービスとの比較", level: 3 },
];

/*
 * IntersectionObserver は happy-dom では動かない (作れても交差を起こさない)。ここで見たい
 * のは「どの交差の組み合わせで何が出るか」なので、交差をこちらから起こせる代役に置き換える。
 *
 * 見張り手は、差し込み目次を通り過ぎたか (use-scrolled-past) の 1 つ。現在地
 * (use-active-heading) は見出しの位置を測るので、そちらは setBand が位置を差し替えて
 * スクロールを起こす。
 */
interface FakeObserver {
  readonly rootMargin: string;
  readonly callback: IntersectionObserverCallback;
  readonly targets: Element[];
}

let observers: FakeObserver[] = [];

function observerFor(rootMargin: string): FakeObserver {
  const found = observers.find((observer) => observer.rootMargin === rootMargin);
  if (found === undefined) throw new Error(`observer not found: ${rootMargin}`);
  return found;
}

/**
 * 「いまこの見出しの節を読んでいる」位置までスクロールしたことにする。happy-dom は
 * 配置をしないので、見出しの位置を差し替えてからスクロールを起こす。
 */
function setBand(activeIds: readonly string[]): void {
  const [activeId] = activeIds;
  const targets = [...document.querySelectorAll<HTMLElement>(".mdast-prose h2, .mdast-prose h3")];
  const activeIndex = targets.findIndex((target) => target.id === activeId);
  for (const [index, target] of targets.entries()) {
    // 読んでいる見出しより前は画面の上へ出ていて、後ろはまだ画面の下にある。
    const top = index < activeIndex ? -500 : index === activeIndex ? 10 : 5000;
    target.getBoundingClientRect = () => ({ top }) as DOMRect;
  }
  act(() => {
    window.dispatchEvent(new Event("scroll"));
  });
}

/** 通り過ぎたかの見張り手に「差し込み目次を通り過ぎた / まだ手前」と伝える。 */
function setPassedToc(passed: boolean): void {
  const observer = observerFor("-64px 0px 0px 0px");
  act(() => {
    observer.callback(
      [
        {
          boundingClientRect: { top: passed ? -100 : 100 },
          rootBounds: { top: 0 },
        } as unknown as IntersectionObserverEntry,
      ],
      {} as IntersectionObserver,
    );
  });
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly targets: Element[] = [];
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        /*
         * 代役でもブラウザと同じところで転ぶようにしておく。rootMargin が受けるのは px と
         * % だけで、rem などを渡すと構築の時点で投げる。素通しにすると、本物では
         * hydration ごと落ちる書き方をテストが通してしまう。
         */
        const margin = options?.rootMargin ?? "";
        if (margin !== "" && !/^(-?\d+(px|%)\s*){1,4}$/.test(margin.trim() + " ")) {
          throw new SyntaxError(`rootMargin must be specified in pixels or percent: ${margin}`);
        }
        observers.push({
          rootMargin: options?.rootMargin ?? "",
          callback,
          targets: this.targets,
        });
      }
      observe(element: Element): void {
        this.targets.push(element);
      }
      disconnect(): void {}
      unobserve(): void {}
    },
  );

  // 現在地の見張り手は本文の見出しを document から拾う。無いと何も見張らずに降りる。
  /*
   * 差し込み目次を置く。バーはこれを通り過ぎたところで出るので、無いと見張る先が無い。
   * 現在地の見張り手が拾う本文の見出しも一緒に置く。
   */
  document.body.innerHTML = `
    <nav class="inline-toc"></nav>
    <article class="mdast-prose">
      <h2 id="intro">はじめに</h2>
      <h2 id="why">なぜ自作するか</h2>
      <h3 id="why-detail">既存サービスとの比較</h3>
    </article>`;
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function renderBar(list: readonly TocHeading[] = headings): HTMLElement {
  // 差し込み目次の要素は、本番ではページが文脈越しに受け取って渡す。ここでは DOM から取る。
  const toc = document.querySelector<HTMLElement>(".inline-toc");
  const Stub = createRoutesStub([
    {
      path: "/articles/:slug",
      Component: () => <CurrentSection headings={list} tocElement={toc} />,
    },
  ]);
  return renderWithI18n(<Stub initialEntries={["/articles/foo"]} />, { router: false }).container;
}

/** 帯に出ている節の名前。出ていなければ null。 */
function shownSection(container: HTMLElement): string | null {
  return container.querySelector(".current-section-name")?.textContent ?? null;
}

describe("CurrentSection", () => {
  it("差し込み目次を通り過ぎるまで出ない", () => {
    const container = renderBar();
    setBand(["intro"]);
    expect(shownSection(container)).toBeNull();

    setPassedToc(true);
    expect(shownSection(container)).toBe("はじめに");
  });

  it("上に戻ると消える (目次が見えている画面に節名を出さない)", () => {
    const container = renderBar();
    setBand(["intro"]);
    setPassedToc(true);
    expect(shownSection(container)).toBe("はじめに");

    setPassedToc(false);
    expect(shownSection(container)).toBeNull();
  });

  it("節をまたぐと名前が入れ替わる", () => {
    const container = renderBar();
    setPassedToc(true);
    setBand(["intro"]);
    expect(shownSection(container)).toBe("はじめに");

    setBand(["why"]);
    expect(shownSection(container)).toBe("なぜ自作するか");
  });

  /*
   * 出したいのは章の名前であって、章の中の小見出しではない。
   */
  it("h3 を読んでいるときは、抱えている h2 の名前が出る", () => {
    const container = renderBar();
    setPassedToc(true);
    setBand(["why-detail"]);
    expect(shownSection(container)).toBe("なぜ自作するか");
  });

  it("節が 1 つしかなければ出ない (名前を出しても行き先が無い)", () => {
    const container = renderBar([{ id: "intro", text: "はじめに", level: 2 }]);
    setPassedToc(true);
    setBand(["intro"]);
    expect(shownSection(container)).toBeNull();
  });

  it("一覧には h3 も並ぶ (節の中のどこに何があるかが分かるように)", () => {
    const container = renderBar();
    setPassedToc(true);
    setBand(["intro"]);
    // React の state 更新を流すため act で囲む (素の click では一覧が開かない)。
    act(() => {
      container.querySelector<HTMLButtonElement>(".current-section-summary")?.click();
    });

    const links = [...container.querySelectorAll(".current-section-link")];
    expect(links.map((link) => link.textContent)).toEqual([
      "はじめに",
      "なぜ自作するか",
      "既存サービスとの比較",
    ]);
    // 字下げは h3 にだけ付く。
    expect(links.map((link) => link.className.includes("current-section-link-sub"))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("差し込み目次が無ければ出ない (代わりになるものが無い)", () => {
    document.querySelector(".inline-toc")?.remove();
    const container = renderBar();
    // 見張る先が無いので、そもそも見張り手が作られない。
    expect(observers.some((o) => o.rootMargin === "-64px 0px 0px 0px")).toBe(false);
    expect(shownSection(container)).toBeNull();
  });

  /*
   * 目次のある記事から無い記事へ移ったときに「通り過ぎた」が残ると、目次が無いのに
   * バーだけが出る。見張る先が入れ替わったところで倒れることを固定する。
   */
  it("見張る先が入れ替わったら、通り過ぎた状態を持ち越さない", () => {
    function Harness(): React.JSX.Element {
      const [toc, setToc] = useState<HTMLElement | null>(() =>
        document.querySelector<HTMLElement>(".inline-toc"),
      );
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setToc(null);
            }}
          >
            目次を外す
          </button>
          <CurrentSection headings={headings} tocElement={toc} />
        </>
      );
    }

    const { container } = renderWithI18n(<Harness />);
    setPassedToc(true);
    setBand(["intro"]);
    expect(container.querySelector(".current-section-name")).not.toBeNull();

    // 目次が無くなった (= 目次の出ない記事へ移った) ことにする。
    act(() => {
      container.querySelector<HTMLButtonElement>("button")?.click();
    });
    expect(container.querySelector(".current-section-name")).toBeNull();
  });

  it("見出しが無ければ出ない", () => {
    expect(shownSection(renderBar([]))).toBeNull();
  });
});
