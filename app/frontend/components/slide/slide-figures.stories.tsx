import { SlideFigure, SlideGallery, SlidePair, SlideQuote } from "./slide-figures";
import type { SlideFigureView } from "./slide-figures";
import type { Meta, StoryObj } from "@storybook/react-vite";

/* 画像 1 枚、画像の並び、左右の対比。置き場所の大きさに合わせて収まる。 */
function figure(id: number, caption: string | null): SlideFigureView {
  return { id, image: <img src="/slide-samples/landscape.svg" alt="夜の街" />, caption };
}

const meta: Meta = {
  title: "Slide/SlideFigures",
  decorators: [
    (Story) => (
      <div className="sheet w-full max-w-5xl px-6">
        <div className="slide-frame is-current">
          <div className="slide-page slide-layout-gallery">
            <div className="slide-body">
              <Story />
            </div>
          </div>
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj;

/** 説明の付いた 1 枚。 */
export const Figure: Story = {
  render: () => <SlideFigure figure={figure(1, "夜の街")} pending={false} />,
};

/** 並び。枚数から列の数が決まる。 */
export const Gallery: Story = {
  render: () => (
    <SlideGallery figures={[figure(1, "前"), figure(2, "後"), figure(3, null), figure(4, null)]} />
  ),
};

/** 引用と、誰の言葉か。 */
export const Quote: Story = {
  render: () => <SlideQuote attribution="書き手">依存は内側へ。</SlideQuote>,
};

/** 左右の対比。 */
export const Pair: Story = { render: () => <SlidePair left="前" right="後" /> };
