import { WorkShowcase } from "./work-showcase";
import { sampleWorks } from "./work-fixture";
import type { WorksPageEntry } from "~/backend/handlers/works/pages.handler";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { Root } from "mdast";

/** 本文の見本。段落 2 つ。 */
const description: Root = {
  type: "root",
  children: [
    {
      type: "paragraph",
      children: [{ type: "text", value: "購読したフィードの新着を、読む前に要約して並べる。" }],
    },
    {
      type: "paragraph",
      children: [{ type: "text", value: "外国語の記事は、読み手の言語で要点を先に示す。" }],
    },
  ],
};

const sampleEntries: readonly WorksPageEntry[] = sampleWorks.map((work, index) => ({
  work,
  description,
  articles:
    index === 0
      ? [
          {
            slug: "infoholick-release",
            title: "infoholick を出した",
            summary: "",
            imageUrl: null,
            publishedOn: "2026-10-01",
            lastModifiedOn: "2026-10-01",
            language: "ja",
          },
        ]
      : [],
}));

const meta: Meta<typeof WorkShowcase> = {
  title: "Work/WorkShowcase",
  component: WorkShowcase,
  args: { entries: sampleEntries, linkCards: {}, siteOrigin: "https://yantene.net" },
  decorators: [
    (Story) => (
      <div className="w-full max-w-5xl px-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** スクリーンショットの無い作品だけのとき。表紙は名前を組んだ方眼になる。 */
export const WithoutScreenshots: Story = {
  args: {
    entries: sampleEntries.map((entry) => ({
      ...entry,
      work: { ...entry.work, screenshots: [] },
    })),
  },
};

/** 1 件だけのとき。 */
export const Single: Story = {
  args: { entries: sampleEntries.slice(0, 1) },
};
