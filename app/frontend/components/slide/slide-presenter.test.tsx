import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlideDeck } from "./slide-deck";
import { samplePresenterLabels, sampleSlideContext, sampleSlideLabels } from "./slide-fixture";
import { SlidePresenter } from "./slide-presenter";
import { FULLSCREEN_REQUEST, readMessage } from "./slide-sync";
import { formatElapsed } from "./use-stopwatch";

/* 見本のデッキは使わない。jsdom の MathML は style を持てず、数式のページで落ちる。 */
const context = sampleSlideContext(`表紙で話すこと。

# 動機

章の扉で話すこと。

## 1 枚目

- 列挙

## 2 枚目
`);

/** 窓どうしの通り道。本物と同じく、送った本人には届けない。 */
class FakeChannel extends EventTarget {
  static readonly open = new Set<FakeChannel>();
  constructor(readonly name: string) {
    super();
    FakeChannel.open.add(this);
  }
  postMessage(data: unknown): void {
    for (const other of FakeChannel.open) {
      if (other !== this && other.name === this.name) {
        other.dispatchEvent(new MessageEvent("message", { data }));
      }
    }
  }
  close(): void {
    FakeChannel.open.delete(this);
  }
}

function deckOf(testId: string): React.JSX.Element {
  return (
    <div data-testid={testId}>
      <SlideDeck
        context={context}
        labels={sampleSlideLabels}
        presenter={{ slug: "sample", href: "/slides/sample?presenter" }}
      />
    </div>
  );
}

const presenter = (
  <div data-testid="presenter">
    <SlidePresenter slug="sample" context={context} labels={samplePresenterLabels} />
  </div>
);

function positionIn(testId: string): string | null | undefined {
  return screen.getByTestId(testId).querySelector(".slide-position")?.textContent;
}

function press(testId: string, label: string): void {
  const buttons = [...screen.getByTestId(testId).querySelectorAll("button")];
  const button = buttons.find((each) => each.textContent === label);
  if (button === undefined) throw new Error(`no button ${label}`);
  fireEvent.click(button);
}

beforeEach(() => {
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  globalThis.history.replaceState(null, "", "/");
});

describe("発表者画面と投影する窓", () => {
  it("follow each other, whichever one moves", () => {
    render(
      <MemoryRouter>
        {deckOf("deck")}
        {presenter}
      </MemoryRouter>,
    );
    press("presenter", "次へ");
    expect([positionIn("deck"), positionIn("presenter")]).toEqual(["2 / 4", "2 / 4"]);
    press("deck", "次へ");
    expect([positionIn("deck"), positionIn("presenter")]).toEqual(["3 / 4", "3 / 4"]);
  });

  /* 途中で開いても、いま投影しているページから始まる。 */
  it("picks up where the slides already are", () => {
    const { rerender } = render(<MemoryRouter>{deckOf("deck")}</MemoryRouter>);
    press("deck", "次へ");
    rerender(
      <MemoryRouter>
        {deckOf("deck")}
        {presenter}
      </MemoryRouter>,
    );
    expect(positionIn("presenter")).toBe("2 / 4");
    expect(screen.getByText(samplePresenterLabels.linked)).toBeDefined();
  });

  it("notices when the slides window goes away", () => {
    const { rerender } = render(
      <MemoryRouter>
        {presenter}
        {deckOf("deck")}
      </MemoryRouter>,
    );
    expect(screen.queryByText(samplePresenterLabels.linked)).not.toBeNull();
    rerender(<MemoryRouter>{presenter}</MemoryRouter>);
    expect(screen.queryByText(samplePresenterLabels.unlinked)).not.toBeNull();
  });

  /* 同じスライドを 2 つのタブで読んでいるだけの人を、連動させない。 */
  it("never links two plain readers", () => {
    render(
      <MemoryRouter>
        {deckOf("one")}
        {deckOf("two")}
      </MemoryRouter>,
    );
    press("one", "次へ");
    expect([positionIn("one"), positionIn("two")]).toEqual(["2 / 4", "1 / 4"]);
  });
});

describe("発表者画面からの全画面", () => {
  function openBoth(): void {
    render(
      <MemoryRouter>
        {deckOf("deck")}
        {presenter}
      </MemoryRouter>,
    );
  }

  /* 押した事実を譲らないと、相手の窓は全画面を始められない。 */
  it("delegates the press to the window that opened it", () => {
    const opener = { postMessage: vi.fn() };
    vi.stubGlobal("opener", opener);
    openBoth();
    press("presenter", samplePresenterLabels.fullscreen);
    expect(opener.postMessage).toHaveBeenCalledWith(FULLSCREEN_REQUEST, {
      targetOrigin: globalThis.location.origin,
      delegate: "fullscreen",
    });
  });

  it("says so when the slides window could not go fullscreen", async () => {
    openBoth();
    const stage = document.querySelector<HTMLElement>(".slide-stage");
    if (stage === null) throw new Error("no stage");
    stage.requestFullscreen = vi.fn().mockRejectedValue(new TypeError("denied"));
    await act(async () => {
      globalThis.dispatchEvent(
        new MessageEvent("message", {
          data: FULLSCREEN_REQUEST,
          origin: globalThis.location.origin,
        }),
      );
      await Promise.resolve();
    });
    expect(screen.queryByText(samplePresenterLabels.fullscreenRefused)).not.toBeNull();
  });

  it("ignores requests from other origins", () => {
    openBoth();
    const stage = document.querySelector<HTMLElement>(".slide-stage");
    if (stage === null) throw new Error("no stage");
    stage.requestFullscreen = vi.fn().mockResolvedValue(undefined);
    globalThis.dispatchEvent(
      new MessageEvent("message", { data: FULLSCREEN_REQUEST, origin: "https://evil.example" }),
    );
    expect(stage.requestFullscreen).not.toHaveBeenCalled();
  });
});

describe("印刷", () => {
  it("opens the print dialog from the controls", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<MemoryRouter>{deckOf("deck")}</MemoryRouter>);
    press("deck", sampleSlideLabels.print);
    expect(print).toHaveBeenCalledOnce();
  });
});

describe("SlidePresenter", () => {
  it("shows the narration of the current page as notes", () => {
    render(<MemoryRouter>{presenter}</MemoryRouter>);
    const notes = (): string | null | undefined =>
      document.querySelector(".slide-presenter-notes-body")?.textContent;
    expect(notes()).toContain("表紙で話すこと");
    press("presenter", "次へ");
    expect(notes()).toContain("章の扉で話すこと");
  });

  it("starts the timer when the talk leaves the cover", () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(<MemoryRouter>{presenter}</MemoryRouter>);
    const elapsed = (): string | null => screen.getByRole("timer").textContent;
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(elapsed()).toBe("0:00");

    press("presenter", "次へ");
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(elapsed()).toBe("1:05");

    press("presenter", "止める");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(elapsed()).toBe("1:05");
  });
});

describe("readMessage", () => {
  const read = (data: unknown): unknown => readMessage(data, { role: "deck", deck: context.deck });

  it.each([
    ["形が違う", "next"],
    ["自分と同じ役", { from: "deck", kind: "hello" }],
    ["無いページ", { from: "presenter", kind: "position", position: { page: 99, step: 0 } }],
    ["無い段", { from: "presenter", kind: "position", position: { page: 0, step: 1 } }],
    ["負の数", { from: "presenter", kind: "position", position: { page: -1, step: 0 } }],
  ])("%s ものは聞かない", (_, data) => {
    expect(read(data)).toBeNull();
  });
});

describe("formatElapsed", () => {
  it.each([
    [0, "0:00"],
    [303, "5:03"],
    [3903, "1:05:03"],
  ])("%i 秒は %s", (seconds, text) => {
    expect(formatElapsed(seconds)).toBe(text);
  });
});
