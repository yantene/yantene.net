import { SlideShelf } from "./slide-shelf";
import type { PublicSlide } from "~/backend/handlers/slides/slide-view";
import type { Meta, StoryObj } from "@storybook/react-vite";

/* `/slides` の一覧。表紙の縮図が並ぶ。 */
function slide(slug: string, title: string, rest: Partial<PublicSlide> = {}): PublicSlide {
  return {
    slug,
    title,
    summary: "",
    publishedOn: "2026-10-04",
    event: null,
    pageCount: 12,
    language: "ja",
    ...rest,
  };
}

const meta: Meta<typeof SlideShelf> = {
  title: "Slide/SlideShelf",
  component: SlideShelf,
  args: {
    slides: [
      slide("workers", "Workers で作る個人サイト", {
        summary: "個人サイトを Workers の上に作り直した話です。",
        event: { name: "Cloudflare Meetup Tokyo", date: "2026-12-10", url: null },
      }),
      slide("mathml", "数式を MathML で組む", { summary: "KaTeX を読者に送るのをやめた話です。" }),
      slide("wheel", "個人サイトに観覧車を回す"),
    ],
  },
  decorators: [
    (Story) => (
      <div className="sheet mx-auto max-w-6xl p-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** 1 本だけのとき。大きいほうの姿で出る。 */
export const Single: Story = {
  args: { slides: [slide("workers", "Workers で作る個人サイト")] },
};
