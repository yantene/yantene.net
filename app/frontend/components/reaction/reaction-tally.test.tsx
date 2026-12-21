import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReactionTally } from "./reaction-tally";
import { withI18n } from "~/frontend/lib/test-render";

const renderWithI18n = withI18n("ja");

describe("ReactionTally", () => {
  it("絵文字と数を、渡された順に並べる", () => {
    const { container } = renderWithI18n(
      <ReactionTally
        reactions={[
          { emoji: "🎉", count: 3 },
          { emoji: "❤️", count: 1 },
        ]}
      />,
    );

    expect(screen.getAllByRole("img").map((image) => image.getAttribute("alt"))).toEqual([
      "🎉",
      "❤️",
    ]);
    const counts = [...container.querySelectorAll(".reaction-tally-item")];
    expect(counts.map((item) => item.textContent)).toEqual(["3", "1"]);
  });

  it("1 つも付いていなければ何も出さない", () => {
    const { container } = renderWithI18n(<ReactionTally reactions={[]} />);
    expect(container.querySelector(".reaction-tally")).toBeNull();
  });

  it("6 種類目からは種類の数だけを言う", () => {
    const reactions = ["🎉", "❤️", "👏", "🍣", "🚀", "😂", "🐧"].map((emoji) => ({
      emoji,
      count: 1,
    }));
    renderWithI18n(<ReactionTally reactions={reactions} />);

    expect(screen.getAllByRole("img")).toHaveLength(5);
    expect(screen.getByText("+2")).toBeInTheDocument();
  });

  // 札の全体が記事へのリンクなので、中に押せるものを入れ子にしない。
  it("押せるものを持たない", () => {
    renderWithI18n(<ReactionTally reactions={[{ emoji: "❤️", count: 1 }]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
