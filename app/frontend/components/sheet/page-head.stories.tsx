import { PageHead } from "./page-head";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta<typeof PageHead> = {
  title: "Sheet/PageHead",
  component: PageHead,
  args: { name: "Articles", title: "記事" },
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

/** 題に続く一文を添えたとき (一覧ページ)。 */
export const WithLead: Story = {
  args: {
    children: "エッセイ、技術記事、その他もろもろを置いています。",
  },
};

/** 下層のページ。左に、一つ上へ戻る丸い矢印を置く。 */
export const WithBack: Story = {
  args: { name: "History", title: "経歴", back: { to: "/about", label: "About へ戻る" } },
};

/** 書き手が付けた題。欧文の名前が無いので、本文の書体で出す。 */
export const TitleOnly: Story = {
  args: {
    name: undefined,
    title: "使ってきた機材",
    titleLang: "ja",
    back: { to: "/about", label: "About へ戻る" },
  },
};
