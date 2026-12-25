import { SlideText } from "./slide-text";
import type { Meta, StoryObj } from "@storybook/react-vite";

/* 題や項目の名前に出す字。強調とコードだけを残し、リンクは字だけにする。 */
const meta: Meta<typeof SlideText> = {
  title: "Slide/SlideText",
  component: SlideText,
};

export default meta;
type Story = StoryObj<typeof meta>;

export const WithCode: Story = {
  args: {
    nodes: [
      { type: "inlineCode", value: "typeof" },
      { type: "text", value: " 演算子の" },
      { type: "strong", children: [{ type: "text", value: "落とし穴" }] },
    ],
  },
};
