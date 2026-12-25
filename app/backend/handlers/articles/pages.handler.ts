import type { Article, ArticleListResult } from "~/backend/domain/article";
import { loadListedReactions } from "./listed-reactions";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import { loadProfile } from "~/backend/handlers/profile/pages.handler";
import { collectionPageJsonLd, homeJsonLd } from "~/backend/handlers/json-ld";
import {
  parseArticleSort,
  parsePagination,
  toListedArticle,
  toPublicArticleList,
  type PublicArticleList,
} from "~/backend/handlers/article-view";
import {
  D1ArticleQueryRepository,
  D1ContentViewQueryRepository,
} from "~/backend/infra/d1/repositories";

/**
 * ホームに出す「最近」の件数。
 *
 * ホームは一覧の代わりではなく入口なので、続きは足さずここで打ち切って `/articles` へ送る。
 * 年の区切りが 2〜3 個現れる程度に留め、ヒーローの直後が記事で埋まらないようにする。
 */
const RECENT_COUNT = 5;

/** ホームに出す「よく読まれている」の件数。1 位を大きく、2 位と 3 位を脇に積む組みなので 3 本。 */
const POPULAR_COUNT = 3;

/**
 * 検索で拾う最大件数。
 *
 * 関連度の低いところまで辿っても読まれないので、ここで打ち切る。タグとの併用では
 * この中から絞るため、絞り込みで取りこぼさない程度には広く取っておく。
 */
const SEARCH_LIMIT = 30;

export interface ArticlesListPageData extends PublicArticleList {
  /** 検索語 (未指定なら空文字)。 */
  readonly query: string;
  /** ページ送りリンクの再構築に使う、リクエストされた並び順。 */
  readonly sort: {
    readonly sortBy: string | null;
    readonly order: string | null;
  };
  /**
   * `/articles` の構造化データ (`CollectionPage`。ADR 0048)。検索の結果でもページ送りの
   * 途中でも、名乗る URL は canonical と同じ `/articles`。
   */
  readonly jsonLd: Record<string, unknown>;
}

/**
 * 記事一覧ページのデータを読む (Composition Root)。
 *
 * 検索・タグ絞り込み・ページング・並び順をすべてクエリ文字列から解決する。このページが
 * 検索の入口と結果を兼ねるので、絞り込みの状態は URL にだけ持たせる (共有できて、
 * 戻るが効く)。
 */
export async function loadArticlesListPage(env: Env, url: URL): Promise<ArticlesListPageData> {
  const { page, perPage, limit, offset } = parsePagination(
    url.searchParams.get("page") ?? undefined,
    url.searchParams.get("per-page") ?? undefined,
  );
  const { sortBy, direction } = parseArticleSort(
    url.searchParams.get("sort-by") ?? undefined,
    url.searchParams.get("order") ?? undefined,
  );
  const searchQuery = (url.searchParams.get("q") ?? "").trim();

  const query = D1ArticleQueryRepository.forReaders(env.D1);
  const isSearching = searchQuery.length > 0;
  const list = isSearching
    ? await searchArticles(query, searchQuery)
    : await query.list({ limit, offset, sortBy, direction });
  const reactions = await loadListedReactions(env.D1, list.articles);

  /*
   * 検索は上限までを一度に返すので、続きは無い。1 ページに収めて継ぎ足しを起こさない。
   * 起こしてしまうと、続きを取る API には検索語が渡らず、無関係な記事が混ざる。
   */
  const paged = isSearching
    ? toPublicArticleList(list, reactions, 1, Math.max(list.articles.length, 1))
    : toPublicArticleList(list, reactions, page, perPage);

  return {
    ...paged,
    query: searchQuery,
    sort: {
      sortBy: url.searchParams.get("sort-by"),
      order: url.searchParams.get("order"),
    },
    jsonLd: collectionPageJsonLd(url.origin, "/articles"),
  };
}

/** 検索語で引く。索引が返す関連度順をそのまま保つ。 */
async function searchArticles(
  query: D1ArticleQueryRepository,
  searchQuery: string,
): Promise<ArticleListResult> {
  const articles = await query.search(searchQuery, SEARCH_LIMIT);
  // 検索は関連度順にすべて返すので、ページ送りの母数は件数そのものになる。
  return { articles, total: articles.length };
}

export interface HomePageData {
  /** 公開日の新しい順。 */
  readonly recent: PublicArticleList["articles"];
  /**
   * よく読まれている順。
   *
   * 読まれた回数から並べる (詳しくは domain/content-view/view-ranking)。出発点は投稿日の
   * 重みなので、まだ読まれていない記事も新しい順に候補へ入る。
   */
  readonly popular: PublicArticleList["articles"];
  /** ヒーローに出す書き手のプロフィール。まだ同期されていなければ null。 */
  readonly profile: PublicProfile | null;
  /**
   * サイト (`WebSite`) と書き手 (`Person`) の構造化データ (ADR 0048)。
   *
   * **プロフィールが無くても null にならない。** サイト名は同期と関係が無く、Person は
   * 殻だけで立つ。
   */
  readonly jsonLd: Record<string, unknown>;
}

/**
 * ホームのデータを読む (Composition Root)。
 *
 * ホームは一覧の代わりではなく入口なので、続きは足さずここで打ち切る。全件を辿る導線は
 * `/articles` が持つ。
 */
export async function loadHomePage(env: Env, origin: string): Promise<HomePageData> {
  const query = D1ArticleQueryRepository.forReaders(env.D1);

  // 3 つは互いに依存しないので、待つのは 1 往復ぶんで足りる。
  const [recent, popular, profile] = await Promise.all([
    query.list({
      limit: RECENT_COUNT,
      offset: 0,
      sortBy: "publishedOn",
      direction: "desc",
    }),
    loadPopularArticles(env, query),
    loadProfile(env),
  ]);
  const recentReactions = await loadListedReactions(env.D1, recent.articles);

  return {
    recent: toPublicArticleList(recent, recentReactions, 1, RECENT_COUNT).articles,
    popular,
    profile,
    jsonLd: homeJsonLd(origin, profile),
  };
}

/**
 * よく読まれている記事を読む。
 *
 * 順位付けは D1 に任せる。スコアを対数で持っているおかげで、保存した列をそのまま
 * 降順に並べれば人気順になり、読み出したあとに重みを計算し直す必要がない。
 */
async function loadPopularArticles(
  env: Env,
  query: D1ArticleQueryRepository,
): Promise<PublicArticleList["articles"]> {
  const ranked = await new D1ContentViewQueryRepository(env.D1).listPopular(POPULAR_COUNT);
  // 順位には種別が混ざる。ここで出すのは記事なので、記事を指すものだけを拾う。
  const rankedIds = ranked.filter((content) => content.kind === "article").map(({ id }) => id);
  if (rankedIds.length === 0) return [];

  // 引き直した行を、順位の並びに戻す。
  const articles = await query.findByIds(rankedIds);
  const reactions = await loadListedReactions(env.D1, articles);
  const byId = new Map<string, Article>(articles.map((article) => [article.id, article]));
  return rankedIds
    .map((id) => byId.get(id))
    .filter((article) => article !== undefined)
    .map((article) => toListedArticle(article, reactions));
}
