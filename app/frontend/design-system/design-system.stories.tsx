import { HiArrowLeft, HiClock } from "react-icons/hi2";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { PROFILE_PHOTO } from "~/lib/profile-fallback";
import "./design-system.stories.css";

/**
 * デザインシステムの見本。値は tokens.css、形は parts.css にあり、ここは実物の CSS を
 * そのまま描く (写しを持たないので、画面と食い違わない)。
 *
 * 色の札は色ごとの静的なクラス (design-system.stories.css) で塗る。値を style 属性で
 * 流さないのは、ほかのコードと同じ決まり (architecture.md)。
 */
const COLORS = [
  { token: "--sheet-paper", note: "ページの地" },
  { token: "--sheet-sunk", note: "絵の無い窓、表の頭" },
  { token: "--sheet-ink", note: "字" },
  { token: "--sheet-ink-soft", note: "補足の字、日付" },
  { token: "--sheet-line", note: "罫。箱の縁、行の区切り" },
  { token: "--sheet-link", note: "押せる字" },
  { token: "--sheet-hover", note: "押せるものの hover" },
  { token: "--sheet-on-ink", note: "濃紺の地の上の字" },
  { token: "--sheet-on-ink-soft", note: "濃紺の地の上の補足の字" },
] as const;

function Swatches(): React.JSX.Element {
  return (
    <ul className="ds-swatches">
      {COLORS.map((color) => (
        <li key={color.token} className="ds-swatch">
          <span className={`ds-swatch-chip ds-swatch${color.token}`} />
          <code className="ds-swatch-name">{color.token}</code>
          <span className="ds-swatch-note">{color.note}</span>
        </li>
      ))}
    </ul>
  );
}

function Type(): React.JSX.Element {
  return (
    <div className="ds-stack">
      <p className="sheet-page-head-title">Articles</p>
      <p className="sheet-head-name">Latest</p>
      <p className="sheet-section-title">節の題は本文の書体の太字</p>
      <p>本文は Noto Sans JP。ラップトップと、おいしいごはんがあって、だいたい幸せ。</p>
      <p className="sheet-head-sub">補足の字と日付 2026-12-04</p>
    </div>
  );
}

function Parts(): React.JSX.Element {
  return (
    <div className="ds-stack">
      <div className="sheet-head">
        <h2 className="sheet-head-heading">
          <span className="sheet-head-name">Latest</span>
          <span className="sheet-head-sub">最新の記事</span>
        </h2>
      </div>

      <p className="ds-row">
        <a className="sheet-go" href="#top" aria-label="戻る">
          <HiArrowLeft aria-hidden="true" />
        </a>
        <a className="sheet-pill" href="#top">
          <HiClock aria-hidden="true" />
          年表
        </a>
        <span className="sheet-rank" aria-hidden="true">
          1
        </span>
      </p>
    </div>
  );
}

/**
 * 絵の窓と箱。絵と字でできた札は枠で囲わない (1 枚目、2 枚目)。絵が無い窓はごく薄い灰の
 * 面になる。束ねが要る中身だけ、薄い灰の罫の箱に入れる (3 枚目、4 枚目)。
 */
function Cards(): React.JSX.Element {
  return (
    <div className="ds-stack">
      <div className="ds-cards">
        <a className="ds-card" href="#top">
          <img className="sheet-window ds-card-window" src={PROFILE_PHOTO} alt="" />
          <span className="sheet-section-title">絵と字の札 (絵あり)</span>
        </a>
        <a className="ds-card" href="#top">
          <span className="sheet-window ds-card-window" />
          <span className="sheet-section-title">絵と字の札 (絵なし)</span>
        </a>
        <a className="sheet-card sheet-card-press ds-card ds-card-boxed" href="#top">
          <span className="sheet-section-title">押せる箱</span>
          <span>hover で地がごく薄い灰になる。</span>
        </a>
        <div className="sheet-card ds-card ds-card-boxed">
          <span className="sheet-section-title">押せない箱</span>
          <span>薄い灰の罫で束ねるだけ。</span>
        </div>
      </div>
    </div>
  );
}

const meta = {
  title: "Design System/Overview",
  decorators: [
    (Story) => (
      <div className="sheet ds-page">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Colors: Story = { render: () => <Swatches /> };
export const Typography: Story = { render: () => <Type /> };
export const PartsOnSheet: Story = { render: () => <Parts /> };
export const CardsOnSheet: Story = { render: () => <Cards /> };
