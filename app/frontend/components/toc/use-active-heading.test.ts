import { describe, expect, it } from "vitest";
import { pickActiveHeading } from "./use-active-heading";

const viewport = { height: 1000, atBottom: false };

describe("pickActiveHeading", () => {
  it("読んでいる行 (上から 20%) を越えた見出しのうち、最後のものを選ぶ", () => {
    const positions = [
      { id: "a", top: -800 },
      { id: "b", top: 150 },
      { id: "c", top: 600 },
    ];
    expect(pickActiveHeading(positions, viewport)).toBe("b");
  });

  it("見出しが画面の上へ出たあとも、次の見出しが来るまでその節のまま", () => {
    // 節の中ほどを読んでいる間は、どの見出しも画面に無い。途中で開いたときもこの形になる。
    const positions = [
      { id: "a", top: -3000 },
      { id: "b", top: -1200 },
      { id: "c", top: 2400 },
    ];
    expect(pickActiveHeading(positions, viewport)).toBe("b");
  });

  it("書き出しを読んでいる間は、どの節でもない", () => {
    const positions = [
      { id: "a", top: 400 },
      { id: "b", top: 1600 },
    ];
    expect(pickActiveHeading(positions, viewport)).toBe("");
  });

  it("末尾までスクロールしきったら、画面に出ている最後の見出しにする (短い最後の節も選べる)", () => {
    const positions = [
      { id: "a", top: -400 },
      { id: "b", top: 300 },
      { id: "c", top: 700 },
    ];
    expect(pickActiveHeading(positions, { height: 1000, atBottom: true })).toBe("c");
  });
});
