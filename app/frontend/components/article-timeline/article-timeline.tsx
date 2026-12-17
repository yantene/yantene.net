import { ArticleTimelineItem, type ArticleTimelineItemProps } from "./article-timeline-item";
import { groupByPublishedYear } from "./group-by-year";

interface ArticleTimelineProps {
  readonly articles: readonly ArticleTimelineItemProps[];
  /**
   * 年の区切りを差し込むか。
   *
   * 時系列に並んだ一覧でだけ意味を持つ。関連度順・連載順の並びに年を差すと、
   * 同じ年が何度も現れて時間軸に見えなくなるため既定では付けない。
   */
  readonly groupByYear?: boolean;
  /**
   * 先頭に順位を出すか。人気順のように、並び自体が意味を持つ一覧で使う。
   * 公開月のドットは順位に置き換わる (時系列ではないので月の色に意味がない)。
   */
  readonly ranked?: boolean;
}

/**
 * 記事を時系列に並べる縦のタイムライン。
 *
 * トップの新着、作品のページの関連記事がこれを共有する。記事一覧 (`/articles`) は
 * 表紙を主役にした棚 (ArticleShelf) で並べる。
 */
export function ArticleTimeline({
  articles,
  groupByYear = false,
  ranked = false,
}: ArticleTimelineProps): React.JSX.Element {
  if (!groupByYear) {
    return (
      <ol className="article-timeline article-timeline-list article-timeline-flat h-feed">
        {articles.map((article, index) => (
          <ArticleTimelineItem
            key={article.slug}
            {...article}
            rank={ranked ? index + 1 : undefined}
          />
        ))}
      </ol>
    );
  }

  return (
    /*
      年で束ねるときは h-feed を外側に置く。年ごとの ol に付けると、1 ページに
      いくつも feed があることになり、どれが記事の並びなのか読み取れなくなる。
    */
    <div className="article-timeline h-feed">
      {groupByPublishedYear(articles).map((group) => (
        // 年は見出しにしない。置かれる場所によって適切な見出しレベルが変わるうえ、
        // 日付は各項目の time 要素が持っているので、読み上げに年の見出しは要らない。
        <div key={group.year} className="article-timeline-group">
          <p className="article-timeline-year">{group.year}</p>
          <ol className="article-timeline-list">
            {group.articles.map((article) => (
              // 年は左に立っているので、日付からは落とす。
              <ArticleTimelineItem key={article.slug} {...article} omitYear />
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
