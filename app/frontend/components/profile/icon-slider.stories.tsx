import { IconSlider } from "./icon-slider";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof IconSlider> = {
  title: "Profile/IconSlider",
  component: IconSlider,
  decorators: [
    (Story) => (
      // /about の情報の箱と同じ幅。
      <div className="sheet w-80 bg-base-100 p-3">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

/** 開いたとき。いまのアイコンが見え、左のボタンで昔へ戻る。 */
export const Default: Story = {};
