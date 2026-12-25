import { HiArrowRight } from "react-icons/hi2";
import { Link } from "react-router";
import type { ReactionCount } from "~/frontend/components/reaction/reaction-state";
import { ReactionTally } from "~/frontend/components/reaction/reaction-tally";
import { seasonDotClass } from "./season-color";

export interface ArticleTimelineItemProps {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly imageUrl: string | null;
  readonly publishedOn: string;
  /**
   * 題と要約の言語 (BCP 47)。記事の DTO の `language` を渡す。
   *
   * 省略できるのは、続きを API から継ぎ足すときに古い応答 (この欄の無いもの) を
   * 読むことがあるため。無ければ `lang` を付けず、外側の言語に任せる。
   */
  readonly language?: string;
  /** 付いているリアクション (多い順)。省略できる理由は `language` と同じ。 */
  readonly reactions?: readonly ReactionCount[];
}

interface ArticleTimelineItemOptions {
  /**
   * 日付から年を落とすか。年を別に立てている一覧で使う。
   * 落とすのは見た目だけで、time 要素には完全な日付が残る。
   */
  readonly omitYear?: boolean;
  /**
   * 先頭に出す順位。人気順のように時系列でない並びで使う。
   * 与えると、公開月を表すドットの代わりにこの数字が印になる。
   */
  readonly rank?: number;
}

/**
 * タイムライン 1 件分。項目全体が記事詳細へのリンクになる。
 *
 * 最近の記事も人気の記事もこれを使う。並びの意味が違っても項目の作りが変わると、
 * 同じ一覧なのに情報の在り処が食い違って読みにくくなるため。違いは先頭の印だけで、
 * 時系列なら公開月を表すドット、順位付きなら番号を出す。
 */
export function ArticleTimelineItem({
  slug,
  title,
  summary,
  imageUrl,
  publishedOn,
  language,
  reactions,
  omitYear = false,
  rank,
}: ArticleTimelineItemProps & ArticleTimelineItemOptions): React.JSX.Element {
  // "2016-09-26" から年を落として "09-26" にする。
  const shownDate = omitYear ? publishedOn.slice(5) : publishedOn;

  return (
    <li className="article-timeline-item h-entry">
      {/* 行そのものが押し場所なので、押下の反応は面を塗る press-surface で受ける。 */}
      <Link
        to={`/articles/${slug}`}
        className="article-timeline-link press-surface group border-b border-border/60 transition-colors hover:bg-base-200/40 u-url"
      >
        {rank === undefined ? (
          // ドットは公開月を 1 年の位相として表す装飾で、意味を担っていないため
          // 読み上げからは外す (日付は隣の time 要素が持つ)。
          <span
            className={`article-timeline-dot ${seasonDotClass(publishedOn)}`}
            aria-hidden="true"
          />
        ) : (
          <span className="article-timeline-rank" aria-hidden="true">
            {rank}
          </span>
        )}

        <time
          dateTime={publishedOn}
          className="article-timeline-date dt-published pt-1 text-sm tabular-nums text-base-content/60 sm:pt-0"
        >
          {shownDate}
        </time>

        {/* 日付は UI の言語のまま。題と要約は記事の言語で読ませる。 */}
        <div className="article-timeline-body flex flex-col gap-2">
          <div lang={language} className="flex flex-col gap-1">
            <h3 className="p-name font-bold leading-snug transition-colors group-hover:text-primary">
              {title}
            </h3>
            <p className="p-summary line-clamp-2 text-sm text-base-content/70">{summary}</p>
          </div>
          <ReactionTally reactions={reactions} />
        </div>

        {imageUrl !== null && (
          <figure className="article-timeline-thumb overflow-hidden rounded-lg border border-border/60">
            {/*
              寸法を属性で与えて読み込み前から場所を確保する (レイアウトシフト対策)。
              実寸ではなく比率を伝えるための値で、表示サイズは CSS 側が決める。
            */}
            <img
              src={imageUrl}
              alt=""
              width={320}
              height={200}
              loading="lazy"
              decoding="async"
              className="h-14 w-20 object-cover sm:h-20 sm:w-32"
            />
          </figure>
        )}

        <span
          className="article-timeline-arrow text-lg text-base-content/40 transition-colors group-hover:text-primary"
          aria-hidden="true"
        >
          <HiArrowRight />
        </span>
      </Link>
    </li>
  );
}
