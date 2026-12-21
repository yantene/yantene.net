import { ReactionTally } from "./reaction-tally";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof ReactionTally> = {
  title: "Reaction/ReactionTally",
  component: ReactionTally,
  decorators: [
    (Story) => (
      <div className="sheet p-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 既定の姿。多い順に並ぶ。 */
export const Default: Story = {
  args: {
    reactions: [
      { emoji: "❤️", count: 12 },
      { emoji: "🎉", count: 3 },
      { emoji: "🍣", count: 1 },
    ],
  },
};

/** 6 種類目からは、残りの種類の数だけを言う。 */
export const ManyKinds: Story = {
  args: {
    reactions: ["❤️", "🎉", "👏", "🍣", "🚀", "😂", "🐧"].map((emoji, index) => ({
      emoji,
      count: 7 - index,
    })),
  },
};
