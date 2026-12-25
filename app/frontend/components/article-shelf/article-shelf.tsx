import { Link } from "react-router";
import type { ArticleTimelineItemProps } from "~/frontend/components/article-timeline/article-timeline-item";
import { ReactionTally } from "~/frontend/components/reaction/reaction-tally";
import { groupByPublishedYear } from "~/frontend/components/article-timeline/group-by-year";
import { seasonDotClass } from "~/frontend/components/article-timeline/season-color";

interface ArticleShelfProps {
  readonly articles: readonly ArticleTimelineItemProps[];
  /**
   * 年ごとの段に分けるか。公開日で並んでいるときだけ意味を持つ
   * (関連度順に年を差すと、同じ年が飛び飛びに現れる)。
   */
  readonly groupByYear?: boolean;
}

/**
 * 表紙の棚に 1 冊。表紙の下に日付、題、リード文 (要約の書き出し) を置く。
 *
 * 札の縁は付けない (絵の下に字を置くだけで 1 冊として立つ)。
 */
function ShelfItem({
  slug,
  title,
  summary,
  imageUrl,
  publishedOn,
  language,
  reactions,
  omitYear,
}: ArticleTimelineItemProps & { readonly omitYear: boolean }): React.JSX.Element {
  // 日付は ISO 8601 の YYYY-MM-DD。段の頭に年が立っているときは年だけを落として
  // MM-DD にする (time 要素には完全な日付が残る)。
  const shownDate = omitYear ? publishedOn.slice(5) : publishedOn;

  return (
    <li className="article-shelf-item h-entry">
      <Link to={`/articles/${slug}`} className="article-shelf-link u-url">
        <span className="article-shelf-cover sheet-window">
          {imageUrl !== null && (
            <img
              src={imageUrl}
              alt=""
              width={640}
              height={400}
              loading="lazy"
              decoding="async"
              className="u-photo"
            />
          )}
        </span>
        <span className="article-shelf-meta">
          {/* 公開月の色。トップの並びと同じ印で、意味は隣の日付が持つ。 */}
          <span className={`article-shelf-dot ${seasonDotClass(publishedOn)}`} aria-hidden="true" />
          <time dateTime={publishedOn} className="article-shelf-date dt-published">
            {shownDate}
          </time>
        </span>
        {/* 日付は UI の言語のまま。題とリード文は記事の言語で読ませる。 */}
        <span lang={language} className="article-shelf-text">
          <span className="article-shelf-title p-name">{title}</span>
          <span className="article-shelf-lead p-summary">{summary}</span>
        </span>
        <ReactionTally reactions={reactions} />
      </Link>
    </li>
  );
}

function ShelfRow({
  articles,
  omitYear,
}: {
  readonly articles: readonly ArticleTimelineItemProps[];
  readonly omitYear: boolean;
}): React.JSX.Element {
  return (
    <ol className="article-shelf-row">
      {articles.map((article) => (
        <ShelfItem key={article.slug} {...article} omitYear={omitYear} />
      ))}
    </ol>
  );
}

/**
 * 記事を表紙で並べる棚。記事一覧 (`/articles`) が使う。
 *
 * 年で束ねるときは、年ごとに 1 段。広い画面では年を左の柱に大きく立て、段を読み進める
 * 間はその年が上に留まる。何年にどれだけ書いたかは、段の長さがそのまま見せる。
 */
export function ArticleShelf({
  articles,
  groupByYear = false,
}: ArticleShelfProps): React.JSX.Element {
  if (!groupByYear) {
    return (
      <div className="article-shelf h-feed">
        <ShelfRow articles={articles} omitYear={false} />
      </div>
    );
  }

  return (
    // h-feed は外側に 1 つ。年ごとに付けると、どれが記事の並びなのか読み取れなくなる。
    <div className="article-shelf h-feed">
      {groupByPublishedYear(articles).map((group) => (
        <section
          key={group.year}
          className="article-shelf-year"
          aria-labelledby={`shelf-${group.year}`}
        >
          <header className="article-shelf-year-head">
            <h2 id={`shelf-${group.year}`} className="article-shelf-year-number">
              {group.year}
            </h2>
          </header>
          <ShelfRow articles={group.articles} omitYear />
        </section>
      ))}
    </div>
  );
}
