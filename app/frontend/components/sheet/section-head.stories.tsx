import { HiArrowRight, HiClock } from "react-icons/hi2";
import { SectionHead } from "./section-head";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof SectionHead> = {
  title: "Sheet/SectionHead",
  component: SectionHead,
  args: { name: "History", title: "来歴" },
  decorators: [
    (Story) => (
      // デザインシステムの面の上に載る部品なので、面のトークンを与える。
      <div className="sheet w-full bg-base-100">
        <div className="sheet-page">
          <Story />
        </div>
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** 右端に押しボタンを置いたとき (来歴から年表へ)。 */
export const WithAction: Story = {
  args: {
    action: (
      <a className="sheet-pill sheet-head-action" href="#top">
        <HiClock aria-hidden="true" />
        年表
        <HiArrowRight aria-hidden="true" />
      </a>
    ),
  },
};

/** 欧文の名前が無い節。和文の題だけを本文の書体で出す。 */
export const TitleOnly: Story = {
  args: { name: undefined, title: "書き手が足した節" },
};
