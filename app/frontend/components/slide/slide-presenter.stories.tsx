import { samplePresenterLabels, sampleSlideContext } from "./slide-fixture";
import { SlidePresenter } from "./slide-presenter";
import type { Meta, StoryObj } from "@storybook/react-vite";

/*
 * 発表者画面。`Slide/SlideDeck` の「発表者画面」ボタンからも開く。両方を開くと、どちらで
 * 送っても一緒に動く。
 */
const meta: Meta<typeof SlidePresenter> = {
  title: "Slide/SlidePresenter",
  component: SlidePresenter,
  args: { slug: "sample", context: sampleSlideContext(), labels: samplePresenterLabels },
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="sheet">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
