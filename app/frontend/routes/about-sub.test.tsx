import { screen } from "@testing-library/react";
import { createRoutesStub } from "react-router";
import { describe, expect, it } from "vitest";
import AboutSubPage, { meta as subPageMeta } from "./about.$page";
import AboutHistory, { meta as historyMeta } from "./about.history";
import { sampleHistory } from "~/frontend/components/profile/profile-fixture";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n();

/*
 * `/about` の下層ページ (`/about/history` と `/about/<slug>`) の最小の画面。
 *
 * 頭に `/about` へ戻る導線と題、その下に中身。見た目は別に作り込むので、ここで固定する
 * のは形 (戻れること、題が h1 であること、中身の言語) と `<title>` の組み方だけ。
 */
const ORIGIN = "https://yantene.net";
const BASE = { locale: "ja", origin: ORIGIN, copyright: { from: 2024, to: 2026 } };
const PROFILE = { name: "吉田 周平", displayName: "吉田 周平 (Shuhei YOSHIDA)", language: "ja" };

type AnyMeta = (args: never) => readonly object[] | undefined;

function metaOf(meta: AnyMeta, pathname: string, loaderData: object): readonly object[] {
  return meta({ loaderData, location: { pathname } } as never) ?? [];
}

function titleOf(descriptors: readonly object[]): string | undefined {
  return descriptors.flatMap((entry) => ("title" in entry ? [entry.title as string] : []))[0];
}

function robotsOf(descriptors: readonly object[]): string | undefined {
  return descriptors.flatMap((entry) =>
    "name" in entry && entry.name === "robots" && "content" in entry
      ? [entry.content as string]
      : [],
  )[0];
}

function descriptionOf(descriptors: readonly object[]): string | undefined {
  return descriptors.flatMap((entry) =>
    "name" in entry && entry.name === "description" && "content" in entry
      ? [entry.content as string]
      : [],
  )[0];
}

/** ルートの部品。型は `createRoutesStub` が受けるものに合わせる (ルートごとに props が違う)。 */
type RouteComponent = Parameters<typeof createRoutesStub>[0][number]["Component"];

function renderAt(path: string, Component: RouteComponent, data: object): HTMLElement {
  const Stub = createRoutesStub([{ path, Component, loader: () => data }]);
  return renderWithI18n(<Stub initialEntries={[path]} />, { router: false }).container;
}

describe("/about/history", () => {
  const data = { ...BASE, profile: PROFILE, history: sampleHistory, jsonLd: {} };

  it("題と、/about へ戻る導線と、年表を出す", async () => {
    const container = renderAt("/about/history", AboutHistory, data);

    // 場所の名前は訳さない (日本語モードでも History)。
    expect(await screen.findByRole("heading", { level: 1, name: "History" })).toBeDefined();
    expect(screen.getByRole("link", { name: "About へ戻る" }).getAttribute("href")).toBe("/about");
    expect(container.querySelector(".profile-history")).not.toBeNull();
    // 面 (デザインシステム) に載せる。
    expect(container.querySelector(".sheet")).not.toBeNull();
  });

  /* `/about` と同じ倒し方。年表が無ければ「準備中」の一枚で、年表の器は出さない。 */
  it("経歴が無ければ「準備中」に倒れる", async () => {
    const container = renderAt("/about/history", AboutHistory, {
      ...data,
      profile: null,
      history: [],
    });

    expect(await screen.findByText("Coming soon")).toBeDefined();
    expect(container.querySelector(".profile-history")).toBeNull();
  });

  it("<title> は「History - 本名 - サイト名」", () => {
    const descriptors = metaOf(historyMeta, "/about/history", data);

    expect(titleOf(descriptors)).toBe("History - 吉田 周平 - やんてね");
    expect(robotsOf(descriptors)).toBeUndefined();
  });

  it("中身が無いうちは noindex を立て、名前は出さない", () => {
    const descriptors = metaOf(historyMeta, "/about/history", {
      ...data,
      profile: null,
      history: [],
    });

    expect(titleOf(descriptors)).toBe("History - やんてね");
    expect(robotsOf(descriptors)).toContain("noindex");
  });
});

describe("/about/<slug>", () => {
  const data = {
    ...BASE,
    profile: PROFILE,
    page: { slug: "gear", title: "機材の遍歴", description: "使ってきた機材。", language: "ja" },
    mdast: {
      type: "root",
      children: [{ type: "paragraph", children: [{ type: "text", value: "ThinkPad から。" }] }],
    },
    linkCards: {},
    jsonLd: {},
  };

  it("題と、/about へ戻る導線と、本文を出す", async () => {
    const container = renderAt("/about/gear", AboutSubPage, data);

    const heading = await screen.findByRole("heading", { level: 1, name: "機材の遍歴" });
    // 題と本文は書かれた言語で読ませる (`<html lang>` は UI の言語)。
    expect(heading.getAttribute("lang")).toBe("ja");
    expect(container.querySelector(".mdast-prose")?.getAttribute("lang")).toBe("ja");
    expect(container.querySelector(".mdast-prose")?.textContent).toContain("ThinkPad から。");
    expect(screen.getByRole("link", { name: "About へ戻る" }).getAttribute("href")).toBe("/about");
    expect(container.querySelector(".sheet")).not.toBeNull();
  });

  it("見つからなければ、無いことと /about への導線を出す", async () => {
    renderAt("/about/nope", AboutSubPage, {
      ...BASE,
      profile: null,
      page: null,
      mdast: null,
      linkCards: {},
      jsonLd: null,
    });

    expect(
      await screen.findByRole("heading", { level: 1, name: "ページが見つからない" }),
    ).toBeDefined();
    expect(screen.getByRole("link", { name: "About へ戻る" }).getAttribute("href")).toBe("/about");
  });

  it("<title> は「題 - 本名 - サイト名」、説明はフロントマターのもの", () => {
    const descriptors = metaOf(subPageMeta, "/about/gear", data);

    expect(titleOf(descriptors)).toBe("機材の遍歴 - 吉田 周平 - やんてね");
    expect(descriptionOf(descriptors)).toBe("使ってきた機材。");
    expect(robotsOf(descriptors)).toBeUndefined();
  });

  it("見つからないページは noindex", () => {
    const descriptors = metaOf(subPageMeta, "/about/nope", { ...BASE, profile: null, page: null });

    expect(titleOf(descriptors)).toBe("ページが見つからない - やんてね");
    expect(robotsOf(descriptors)).toContain("noindex");
  });
});
