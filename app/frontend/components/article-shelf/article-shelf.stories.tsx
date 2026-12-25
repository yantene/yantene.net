import { ArticleShelf } from "./article-shelf";
import type { Meta, StoryObj } from "@storybook/react-vite";

const articles = [
  {
    slug: "cloudflare-workers-blog",
    title: "Cloudflare Workers + Hono + React でつくる個人ブログの現在地",
    summary: "なぜまたブログを自作しているのか。",
    imageUrl: "https://picsum.photos/seed/article-a/640/400",
    publishedOn: "2026-05-08",
    language: "ja",
  },
  {
    slug: "clean-architecture",
    title: "Clean Architecture を Web アプリに適用してみた",
    summary: "境界を引くことで見えてくるもの。",
    imageUrl: "https://picsum.photos/seed/article-b/640/400",
    publishedOn: "2026-04-21",
    language: "ja",
  },
  {
    slug: "type-safety",
    title: "型安全に向き合うと、開発体験はこう変わる",
    summary: "TypeScript、Hono、Drizzle の相性について。",
    imageUrl: null,
    publishedOn: "2026-01-02",
    language: "ja",
  },
  {
    slug: "adr-for-adr",
    title: "自分のサイトの ADR を ADR で管理するという話",
    summary: "迷った記録を残すこと。",
    imageUrl: "https://picsum.photos/seed/article-d/640/400",
    publishedOn: "2017-10-15",
    language: "ja",
  },
];

const meta: Meta<typeof ArticleShelf> = {
  title: "ArticleShelf/ArticleShelf",
  component: ArticleShelf,
  args: { articles },
  decorators: [
    (Story) => (
      <div className="sheet w-full max-w-6xl px-6">
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof ArticleShelf>;

/** 年ごとの段に分けた棚。記事一覧の姿。 */
export const GroupedByYear: Story = { args: { groupByYear: true } };

/** 段に分けない棚。検索結果のように、公開日で並んでいないときの姿。 */
export const Flat: Story = {};
