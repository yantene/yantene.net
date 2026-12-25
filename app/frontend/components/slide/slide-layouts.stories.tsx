import { sampleSlideContext } from "./slide-fixture";
import { SlidePage } from "./slide-page";
import { LAYOUT_SAMPLES } from "~/lib/slides/layout-samples";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta: Meta = { title: "Slide/Layouts" };

export default meta;
type Story = StoryObj;

/**
 * 置き方のカタログ。どの Markdown がどの姿になるかを、原文と並べて見る。
 *
 * 書き手が「この見た目にしたい」と思ったときに引く場所。
 */
export const Catalogue: Story = {
  render: () => (
    <div className="sheet grid gap-10 p-6">
      {LAYOUT_SAMPLES.map((sample) => {
        const sampleContext = sampleSlideContext(sample.markdown);
        const page = sampleContext.deck.pages[1];
        if (page === undefined) throw new Error(`no page in the sample ${sample.name}`);
        return (
          <section key={sample.name} className="grid grid-cols-2 items-start gap-4">
            <div className="slide-frame is-current">
              <SlidePage
                page={page}
                number={2}
                step={Number.POSITIVE_INFINITY}
                context={sampleContext}
              />
            </div>
            <div className="min-w-0">
              <h2 className="mb-2 font-bold">{sample.name}</h2>
              <pre className="overflow-x-auto text-xs">{sample.markdown}</pre>
            </div>
          </section>
        );
      })}
    </div>
  ),
};
