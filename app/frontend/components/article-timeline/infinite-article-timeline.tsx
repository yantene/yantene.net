import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { parseArticleListPayload } from "./article-list-payload";
import { ArticleTimeline } from "./article-timeline";
import { ArticleShelf } from "~/frontend/components/article-shelf/article-shelf";
import type { ArticleListPayload } from "./article-list-payload";
import type { ArticleTimelineItemProps } from "./article-timeline-item";

/** 続きを取ってくる手。取れなければ投げる。 */
export type LoadArticlePage = (page: number, perPage: number) => Promise<ArticleListPayload>;

interface InfiniteArticleTimelineProps {
  /** SSR で描いた 1 ページ目。JS が動かない環境ではこれだけが残る。 */
  readonly initialArticles: readonly ArticleTimelineItemProps[];
  readonly totalPages: number;
  readonly perPage: number;
  /**
   * 続きの取り方。既定は公開 API を叩く。
   * 差し替え口を開けてあるのは、サーバーのない場所でも様子を確かめられるようにするため。
   */
  readonly loadPage?: LoadArticlePage;
  /** 年の区切りを差し込むか (ArticleTimeline にそのまま渡す)。 */
  readonly groupByYear?: boolean;
  /**
   * 並べ方。`timeline` は縦の年表 (要約つき)、`shelf` は表紙の棚 (記事一覧)。
   * 継ぎ足しの仕組みはどちらも同じ。
   */
  readonly layout?: "timeline" | "shelf";
}

/** 既定の取り方。公開 API から 1 ページぶんを読む。 */
const fetchArticlePage: LoadArticlePage = async (page, perPage) => {
  const url = `/api/v1/articles?page=${String(page)}&per-page=${String(perPage)}`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`status ${String(response.status)}`);

  const payload = parseArticleListPayload(await response.json());
  if (payload === null) throw new Error("unexpected payload");
  return payload;
};

/*
 * ブラウザで動いているかを、hydration の食い違いを起こさずに知る手立て。サーバーと
 * hydration の最中は false、それ以降は true になる。購読するものは無い。
 */
const subscribeNothing = (): (() => void) => () => undefined;
const isClient = (): boolean => true;
const isServer = (): boolean => false;

/** 続きを取りに行くのは、下端がこれだけ近づいたとき。 */
const PREFETCH_MARGIN = "320px";

/**
 * 下端に近づくたびに続きを足していくタイムライン。
 *
 * 1 ページ目はサーバーが描き、以降はブラウザが `/api/v1/articles` から取る。JS が動かない
 * 環境では 1 ページ目のまま止まるが、一覧ページへのリンクが隣にあるので行き止まりにはならない。
 */
export function InfiniteArticleTimeline({
  initialArticles,
  totalPages,
  perPage,
  loadPage = fetchArticlePage,
  groupByYear = false,
  layout = "timeline",
}: InfiniteArticleTimelineProps): React.JSX.Element {
  const { t } = useTranslation();
  const [articles, setArticles] = useState(initialArticles);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"idle" | "loading" | "failed">("idle");

  /*
   * 別の 1 ページ目が来たら、積んだものを捨てて出し直す。
   *
   * useState が見るのは初回の値だけなので、これが無いと絞り込みや検索語を変えても
   * 表示が前のまま残る (見出しだけが変わって、並んでいる記事が変わらない)。
   * 描画中に state を書き換えるのは、この場で作り直すための React の作法。
   */
  const [shownFirstPage, setShownFirstPage] = useState(initialArticles);
  if (shownFirstPage !== initialArticles) {
    setShownFirstPage(initialArticles);
    setArticles(initialArticles);
    setPage(1);
    setState("idle");
  }
  /*
   * 押して続きを読むボタンは、ブラウザが動いてから出す。JavaScript が動かない環境では
   * 押しても何も起きず、そこではページ送り (noscript) が代わりを務める。
   */
  const isInteractive = useSyncExternalStore(subscribeNothing, isClient, isServer);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const hasMore = page < totalPages;

  const loadMore = useCallback(async (): Promise<void> => {
    // 見張りは短い間に何度も反応しうる。state の反映を待たずに二重で取りに行かない。
    if (busyRef.current) return;
    busyRef.current = true;

    const next = page + 1;
    setState("loading");
    try {
      const payload = await loadPage(next, perPage);
      setArticles((current) => [...current, ...payload.articles]);
      setPage(next);
      setState("idle");
    } catch {
      // 黙って止まると「続きがない」と区別がつかないので、失敗として見せる。
      setState("failed");
    } finally {
      busyRef.current = false;
    }
  }, [page, perPage, loadPage]);

  useEffect(() => {
    // 失敗したあとは、押されるまで自動では取りに行かない (同じ失敗を繰り返さないため)。
    if (!hasMore || state !== "idle") return;

    const sentinel = sentinelRef.current;
    if (sentinel === null) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: PREFETCH_MARGIN },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [hasMore, state, loadMore]);

  return (
    <>
      {layout === "shelf" ? (
        <ArticleShelf articles={articles} groupByYear={groupByYear} />
      ) : (
        <ArticleTimeline articles={articles} groupByYear={groupByYear} />
      )}

      {/* 下端の見張り。ここが視界に入ったら続きを取りに行く。 */}
      {hasMore && state !== "failed" && (
        <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      )}

      {/*
        読み込みの様子は文字でも伝える。スクロールだけで内容が増えることに気づけない
        読み方 (読み上げなど) があるため。
      */}
      <p aria-live="polite" className="py-6 text-center text-sm text-base-content/60">
        {state === "loading" && t("timeline.loadingMore")}
        {state === "failed" && (
          <>
            {t("timeline.loadMoreFailed")}{" "}
            <button
              type="button"
              onClick={() => {
                void loadMore();
              }}
              className="link link-primary press-control"
            >
              {t("timeline.retry")}
            </button>
          </>
        )}
        {state === "idle" && !hasMore && articles.length > 0 && t("timeline.allLoaded")}
        {/*
          続きがあることを目に見える形でも言う。ページの区切りが年の区切りと重なると、
          並びがそこで終わったように見える。見張りが反応しない環境でも、押せば続きが来る。
        */}
        {isInteractive && state === "idle" && hasMore && (
          <button
            type="button"
            onClick={() => {
              void loadMore();
            }}
            className="sheet-pill press-control"
          >
            {t("timeline.loadMore")}
          </button>
        )}
      </p>
    </>
  );
}
