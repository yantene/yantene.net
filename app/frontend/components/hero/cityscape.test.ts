import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import cityscapeSource from "~/frontend/assets/cityscape.svg?raw";

/*
 * 観覧車を回す CSS は、素材の中の id とクラスを名指しする。素材を書き出し直して
 * それらが消えても、画面には止まった観覧車が出るだけで何も落ちない。ここで見張る。
 */
const css = readFileSync(path.join(import.meta.dirname, "hero-section.css"), "utf8");
const dayClock = readFileSync(path.join(import.meta.dirname, "day-clock.ts"), "utf8");

describe("cityscape.svg (観覧車を回す CSS が頼っている書き方)", () => {
  it("回る部分を #wheel-rotor に、止まる脚と軸をその外に置いている", () => {
    expect(cityscapeSource).toContain('<g id="wheel">');
    expect(cityscapeSource).toContain('<g id="wheel-rotor">');
  });

  it("ゴンドラを 1 つずつ .gondola で包んでいる", () => {
    // 輪の中心は外接矩形の中心に取るので、ゴンドラは軸に対して点対称に並んでいること。
    // 偶数個を等間隔に置いている限り崩れない。
    const gondolas = cityscapeSource.match(/<g class="gondola">/g) ?? [];
    expect(gondolas).toHaveLength(12);
  });

  it("CSS が同じ名前を指している", () => {
    expect(css).toContain(".cityscape-svg #wheel-rotor");
    expect(css).toContain(".cityscape-svg .gondola");
  });

  it("回転を時計のアニメーションに数えている", () => {
    // 数え忘れると、目盛りで時間を進めても観覧車だけが置いていかれる。
    expect(css).toContain("@keyframes cityscape-wheel-turn");
    expect(dayClock).toContain('"cityscape-wheel-turn"');
  });
});
