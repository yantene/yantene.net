import { PageFoot } from "./page-foot";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof PageFoot> = {
  title: "Sheet/PageFoot",
  component: PageFoot,
  decorators: [
    (Story) => (
      // デザインシステムの面の上に載る部品なので、面のトークンを与える。
      <div className="sheet w-full bg-base-100">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
