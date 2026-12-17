import type { ArticleTimelineItemProps } from "./article-timeline-item";

export interface YearGroup {
  readonly year: string;
  readonly articles: readonly ArticleTimelineItemProps[];
}

const yearOf = (article: ArticleTimelineItemProps): string => article.publishedOn.slice(0, 4);

/**
 * 並び順を保ったまま、公開年で束ね直す。
 *
 * 記事のない年は現れない。欠番の年を作らないため、年は等間隔には並ばず、
 * 束の大きさ (＝その年に書いた量) がそのまま並びの長さになる。
 */
export function groupByPublishedYear(
  articles: readonly ArticleTimelineItemProps[],
): readonly YearGroup[] {
  // Set は現れた順を保つので、年の並びは元の並び順のままになる。
  const years = [...new Set(articles.map((article) => yearOf(article)))];
  return years.map((year) => ({
    year,
    articles: articles.filter((article) => yearOf(article) === year),
  }));
}
