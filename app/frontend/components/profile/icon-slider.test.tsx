import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PAST_ICONS } from "./icon-history";
import { IconSlider } from "./icon-slider";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n("ja");

/** 並びの幅を 300px と見なし、左へ `back` 枚送ったことにする。 */
function scrollBack(track: HTMLElement, back: number): void {
  Object.defineProperty(track, "clientWidth", { configurable: true, value: 300 });
  Object.defineProperty(track, "scrollLeft", { configurable: true, value: -300 * back });
  fireEvent.scroll(track);
}

describe("歴代のアイコン", () => {
  it("いまのアイコンから古い順に遡って並べ、下に時期を出す", () => {
    renderWithI18n(<IconSlider />);

    const items = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(items).toHaveLength(PAST_ICONS.length + 1);
    expect(items[0]).toBe("2026-09-06 – ");
    expect(items).toContain("2015-07-18 – 2015-09-13");
    expect(items[1]).toBe("2023-08-30 – 2026-09-06");
    expect(items.at(-1)).toBe("2011-12-20 – 2012-09-28");
  });

  it("古い順に書いてある", () => {
    const starts = PAST_ICONS.map(({ from }) => from);
    expect(starts).toEqual(starts.toSorted());
  });

  it("左のボタンで 1 枚昔へ送り、端では行き先の無いボタンを止める", () => {
    renderWithI18n(<IconSlider />);
    const track = screen.getByRole("list");
    const older = screen.getByRole<HTMLButtonElement>("button", { name: "前のアイコン" });
    const newer = screen.getByRole<HTMLButtonElement>("button", { name: "次のアイコン" });
    const scrollTo = vi.fn();
    track.scrollTo = scrollTo;

    scrollBack(track, 0);
    expect(newer.disabled).toBe(true);
    fireEvent.click(older);
    expect(scrollTo).toHaveBeenCalledWith({ left: -300 });

    scrollBack(track, PAST_ICONS.length);
    expect(older.disabled).toBe(true);
    expect(newer.disabled).toBe(false);
  });
});
