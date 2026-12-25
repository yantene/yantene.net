import {
  SlideCards,
  SlideColumns,
  SlideDialogue,
  SlideFlow,
  SlideRows,
  SlideStats,
  SlideTimeline,
  StatValue,
} from "./slide-items";
import type { SlideItemView } from "./slide-items";
import type { Meta, StoryObj } from "@storybook/react-vite";

/*
 * 名前の付いた項目の並び。**どの部品も、渡すのは名前と説明だけ。**
 * 原文からどの部品になるかは `Slide/Layouts` で見る。
 */
function items(...pairs: readonly (readonly [string, string])[]): readonly SlideItemView[] {
  return pairs.map(([label, body], index) => ({
    id: index,
    label,
    body: <p>{body}</p>,
    image: null,
    pending: false,
  }));
}

const PLACES = items(
  ["D1", "メタデータを持つ"],
  ["R2", "本文と画像の写しを持つ"],
  ["KV", "読み手のセッションを持つ"],
);

const meta: Meta = {
  title: "Slide/SlideItems",
  decorators: [
    (Story) => (
      <div className="sheet w-full max-w-5xl px-6">
        <div className="slide-frame is-current">
          <div className="slide-page slide-layout-items">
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

/** 対等なものを並べる。 */
export const Cards: Story = { render: () => <SlideCards items={PLACES} /> };

/** 会話。最初の話し手が左、ほかの人が右。 */
export const Dialogue: Story = {
  render: () => (
    <SlideDialogue
      items={items(["上司", "「困ったね」"], ["自分", "「書いてみます」"], ["上司", "「いいね」"])}
      speakers={["上司", "自分", "上司"]}
    />
  ),
};

/** 横に並べて比べる。 */
export const Columns: Story = { render: () => <SlideColumns items={PLACES} /> };

/** 左に名前、右に説明。 */
export const Rows: Story = { render: () => <SlideRows items={PLACES} ordered={false} /> };

/** 順序のある行。番号が付く。 */
export const OrderedRows: Story = { render: () => <SlideRows items={PLACES} ordered /> };

/** 左から右へ進む手順。 */
export const Flow: Story = { render: () => <SlideFlow items={PLACES} /> };

const YEARS = items(["2019", "開発を始める"], ["2021", "財団に移す"], ["2024", "1.0 を出す"]);

/** 横に置く年表。 */
export const Timeline: Story = { render: () => <SlideTimeline items={YEARS} narrow={false} /> };

/** 縦に積む年表 (幅が足りないとき、または出来事が多いとき)。 */
export const TimelineDown: Story = { render: () => <SlideTimeline items={YEARS} narrow /> };

/** 大きな数字。単位は小さく添える。 */
export const Stats: Story = {
  render: () => (
    <SlideStats
      items={[
        ...items(["", "600 万行の生成"]).map((item) => ({
          ...item,
          label: <StatValue text="2.37 秒" />,
        })),
        { id: 2, label: <StatValue text="約 270 億" />, body: null, image: null, pending: false },
      ]}
    />
  ),
};
