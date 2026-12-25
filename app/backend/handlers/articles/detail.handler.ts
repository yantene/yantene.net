import { Hono } from "hono";
import { toArticleDetail } from "./article-detail-view";
import { buildPayload, type ReactionsPayload } from "./reaction.handler";
import { estimateReadingMinutes } from "./reading-time";
import { extractHeadings } from "./toc-headings";
import {
  privateCacheHeadersFor,
  resolveArticleReadAccess,
  shouldKeepResponsePrivate,
} from "./article-read-access";
import { recordArticleView, type ArticleViewRecording } from "./view-recording";
import type { ArticleDetail, PublicArticleMeta } from "./article-detail-view";
import type { ArticleReadAccess } from "./article-read-access";
import type { Article } from "~/backend/domain/article";
import type { ContentStatus } from "~/backend/domain/shared";
import type { TocHeading } from "./toc-headings";
import type { Root } from "mdast";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import type { WebmentionGroups } from "~/backend/handlers/webmentions/webmention-view";
import { articlePath, ArticleNotFoundError, ArticleSlug } from "~/backend/domain/article";
import { isReachableByReaders, shouldTellRobotsNoindex, entityId } from "~/backend/domain/shared";
import { isBlockedSource } from "~/backend/domain/webmention";
import { loadLinkCards } from "~/backend/handlers/link-cards/load-link-cards";
import { loadProfile } from "~/backend/handlers/profile/pages.handler";
import { inLanguage, personReference, websiteReference } from "~/backend/handlers/json-ld";
import { toPublicArticle, type PublicArticle } from "~/backend/handlers/article-view";
import { readSessionId } from "~/backend/handlers/session-cookie";
import { toWebmentionGroups } from "~/backend/handlers/webmentions/webmention-view";
import {
  D1ArticleEmbeddingQueryRepository,
  D1ArticleQueryRepository,
  D1WebmentionBlocklist,
  D1WebmentionQueryRepository,
} from "~/backend/infra/d1/repositories";
import { KvSessionQueryRepository } from "~/backend/infra/kv/repositories";
import { R2ArticleContentCache } from "~/backend/infra/r2/r2-article-content-cache";

/** 記事末に出す関連記事の最大件数。 */
const RELATED_LIMIT = 6;

/**
 * slug から記事詳細 (メタデータ + キャッシュ済み MDAST) を読む。
 *
 * - D1 にメタデータが無い = そもそも存在しない記事 → undefined (呼び出し側で 404)。
 * - D1 に在るのに R2 の MDAST が無い = キャッシュ不整合。静かに 404 で隠さず throw する
 *   (fail-loud)。公開済みの記事が消えて見えるより、不整合を表面化させる。
 *
 * D1 と R2 は共に slug 依存で互いに独立なので並行に読む。
 */
/** 内部用。API に出す ArticleDetail に加えて、閲覧の記録に要る id を併せて返す。 */
interface ResolvedArticle {
  readonly detail: ArticleDetail;
  readonly articleId: string;
  /** 引いた記事の段階 (ADR 0040)。noindex を立てるかの判断に使う。 */
  readonly status: ContentStatus;
}

async function loadArticleDetail(
  env: Env,
  access: ArticleReadAccess,
  slug: ArticleSlug,
): Promise<ResolvedArticle | undefined> {
  const [article, mdast] = await Promise.all([
    access.query.findBySlug(slug),
    new R2ArticleContentCache(env.R2).getMdast(slug),
  ]);
  if (article === undefined) return undefined;
  if (mdast === undefined) {
    throw new Error(`MDAST cache is missing for an indexed article: ${slug.toString()}`);
  }
  const linkCards = await loadLinkCards(env, mdast as Root);
  return {
    detail: toArticleDetail(article, mdast, linkCards),
    articleId: article.id,
    status: article.status,
  };
}

/** slug パラメータを解決して詳細をロードする共通処理 (API / ページで共有)。 */
async function resolveDetail(
  env: Env,
  access: ArticleReadAccess,
  slugParam: string,
): Promise<ResolvedArticle | undefined> {
  const slug = ArticleSlug.parse(slugParam);
  return slug === undefined ? undefined : loadArticleDetail(env, access, slug);
}

/**
 * 記事詳細の公開 JSON API ルータ。認証不要。
 * GET /:slug → メタデータ + MDAST。存在しなければ ArticleNotFoundError (→ 404)。
 */
export function createArticleDetailApiRouter(): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/:slug", async (c) => {
    const slugParam = c.req.param("slug");
    // 管理者なら全 status を引く (ADR 0040)。記事ページと同じ判定を通す。
    const access = await resolveArticleReadAccess(c.env, c.req.raw);
    const resolved = await resolveDetail(c.env, access, slugParam);
    if (resolved === undefined) throw new ArticleNotFoundError(slugParam);
    // 管理者にしか見えない記事は共有キャッシュに載せない (ADR 0040)。
    return c.json(resolved.detail, { headers: privateCacheHeadersFor(access, resolved.status) });
  });

  return router;
}

/**
 * 押されているリアクションと、この読み手が押しているものを読む。
 *
 * cookie を持っていない相手には「誰も押していない」を返すだけで、セッションは起こさない。
 * ページを開いただけの人にまで識別子を配る必要はない (発行は押したときに API が行う)。
 */
async function loadReactions(
  env: Env,
  articleId: string,
  slug: ArticleSlug,
  cookie: string | null,
): Promise<ReactionsPayload> {
  const sessionId = readSessionId(cookie);
  if (sessionId === undefined) return buildPayload(env, articleId, undefined);

  const session = await new KvSessionQueryRepository(env.SESSIONS).findById(sessionId);
  return buildPayload(env, articleId, session?.reactionFor(slug)?.emoji);
}

export type ArticleDetailPageData =
  | { readonly found: false }
  | {
      readonly found: true;
      readonly article: PublicArticleMeta;
      /** パース済み MDAST。loader を通して渡すため具体型で持つ (unknown だと型が落ちる)。 */
      readonly mdast: Root;
      /** 本文に貼られたむき出しの URL のカード。URL をキーに引く。 */
      readonly linkCards: LinkCardMap;
      /**
       * 受け取った Webmention。顔だけ並べるものと本文を読ませるものに分けてある。
       *
       * SSR の時点で確定させる。クライアントで問い直して描き分けると
       * hydration mismatch になる (#156)。
       */
      readonly webmentions: WebmentionGroups;
      readonly related: readonly PublicArticle[];
      readonly headings: readonly TocHeading[];
      /** 本文を読み終えるまでのおおよその分数 (reading-time.ts)。記事の頭に出す。 */
      readonly readingMinutes: number;
      /**
       * 検索エンジンに載せないよう伝えるか (ADR 0040)。`unlisted` のときだけ真。
       *
       * 隠す status は読み手に 404 を返すので、伝える相手がいない。管理者が下書きを
       * 見ているときも真にはしない — 見えているのは cookie を持つ本人だけで、
       * クローラーはそもそも辿り着けない。
       */
      readonly noindex: boolean;
      /** 管理者として引いたか。 */
      readonly admin: boolean;
      /**
       * この応答を共有キャッシュから遠ざけるか。**真なら loader が
       * `PRIVATE_CACHE_HEADERS` を付ける** (ヘッダーを付けられるのはあちら)。
       *
       * `admin` と一致しない。読み手も URL で辿り着ける記事なら、管理者が見ていても
       * 中身は同じなので遠ざける理由が無い (`privateCacheHeadersFor`)。
       */
      readonly privateResponse: boolean;
      /**
       * 押されているリアクションと、この読み手が押しているもの。
       *
       * ページの描画に混ぜて返すのは、SSR の時点で「自分が押したか」を確定させるため。
       * クライアントで問い直して描き分けると hydration mismatch になる (#156)。
       */
      readonly reactions: ReactionsPayload;
      /**
       * 記事の末尾に出す筆者紹介。まだ同期されていなければ null。
       *
       * **プロフィールが無くても記事は落とさない。** 筆者紹介は sr-only の印だけに
       * 倒れる (components/profile/author-note.tsx)。
       */
      readonly profile: PublicProfile | null;
      /** schema.org BlogPosting (検索エンジン向け構造化データ)。絶対 URL で構築する。 */
      readonly jsonLd: Record<string, unknown>;
    };

/**
 * 関連記事を、本文から作ったベクトルの近さで引く (ADR 0028)。
 *
 * 近さの表が持つのは slug だけなので、記事の中身は改めてまとめて引く。並び順は
 * `findBySlugs` が保証しないため、近い順に並べ直す。
 *
 * **タグ版へは戻さない。** ベクトルがまだ無い記事 (公開した直後、refresh が 1 回の上限に
 * 掛かったとき) はここが空になるが、代わりにタグで並べると「なぜこの並びなのか」が
 * 記事ごとに変わってしまう。次の refresh で入るので、空のまま出す。
 */
async function loadRelated(
  env: Env,
  query: D1ArticleQueryRepository,
  slug: ArticleSlug,
): Promise<readonly Article[]> {
  const slugs = await new D1ArticleEmbeddingQueryRepository(env.D1).findRelatedSlugs(
    slug,
    RELATED_LIMIT,
  );
  if (slugs.length === 0) return [];
  const articles = await query.findBySlugs(slugs);
  const bySlug = new Map(articles.map((article) => [article.slug.toString(), article] as const));
  return slugs.map((item) => bySlug.get(item)).filter((article) => article !== undefined);
}

/**
 * 記事詳細ページのデータを読む (Composition Root)。認証不要。
 * 存在しない slug は throw せず `found: false` を返し、呼び出し側 (loader) が
 * 404 ステータスで not-found 状態のページを描画する。
 */
export async function loadArticleDetailPage(
  env: Env,
  request: Request,
  slugParam: string,
  origin: string,
  recording: ArticleViewRecording | null,
): Promise<ArticleDetailPageData> {
  // 管理者なら全 status を引く (ADR 0040)。読み手には published + unlisted だけ。
  const access = await resolveArticleReadAccess(env, request);
  const resolved = await resolveDetail(env, access, slugParam);
  if (resolved === undefined) return { found: false };

  const detail = resolved.detail;
  /*
   * 読まれた記事として数える。応答を返し終えてから走るので、描画は待たされない。
   *
   * **読み手が到達できる記事だけ数える** (ADR 0040)。管理者が下書きを直しながら
   * 何度も開くと、公開する前から閲覧数と人気スコアが積み上がってしまう。
   */
  if (recording !== null && isReachableByReaders(resolved.status)) {
    recordArticleView(env, { id: resolved.articleId, slug: detail.article.slug }, recording);
  }

  /*
   * **関連記事は管理者でも読み手向けで固定する。** 下書きを関連記事として並べたい
   * わけではない。
   *
   * 近さ (article_similarities) は全 status の間で書き直されるので、絞るのは
   * D1ArticleEmbeddingQueryRepository.findRelatedSlugs の側。あちらで絞らずに
   * ここだけで落とすと、上位 N 件を下書きが埋めたぶん関連記事が短くなる。
   */
  const query = D1ArticleQueryRepository.forReaders(env.D1);
  const slug = ArticleSlug.create(detail.article.slug);
  const [related, reactions, webmentions, blockedHosts, profile] = await Promise.all([
    loadRelated(env, query, slug),
    loadReactions(env, resolved.articleId, slug, recording?.cookie ?? null),
    // 内部 id はここまで素の文字列で運んでいる。リポジトリ境界でブランド型に戻す。
    new D1WebmentionQueryRepository(env.D1).listByArticleId(
      entityId<"Article">(resolved.articleId),
    ),
    new D1WebmentionBlocklist(env.D1).listBlockedHosts(),
    loadProfile(env),
  ]);

  /*
   * 止めている送信元を落とす。
   *
   * 受信の時点でも弾いており、止めた後に再送が来れば行ごと消える。それでも読むときに
   * もう一度通すのは、**止める前に届いていた行が残っている**ため。表を直に書き換えて
   * 止めることもあるので、出す手前にも同じ判定を置く。
   */
  const shown = webmentions.filter(
    (webmention) => !isBlockedSource(webmention.source, blockedHosts),
  );

  const mdast = detail.mdast as Root;
  return {
    found: true,
    article: detail.article,
    mdast,
    linkCards: detail.linkCards,
    webmentions: toWebmentionGroups(shown),
    related: related.map((article) => toPublicArticle(article)),
    headings: extractHeadings(mdast),
    readingMinutes: estimateReadingMinutes(mdast),
    noindex: shouldTellRobotsNoindex(resolved.status),
    admin: access.admin,
    privateResponse: shouldKeepResponsePrivate(access, resolved.status),
    reactions,
    profile,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: detail.article.title,
      description: detail.article.summary,
      image: `${origin}/og/articles/${detail.article.slug}`,
      datePublished: detail.article.publishedOn,
      dateModified: detail.article.lastModifiedOn,
      ...inLanguage(detail.article.language),
      /*
       * 筆者も発行者も、`/about` とトップが名乗るのと同じ 1 人を指す (ADR 0048)。
       * 名前はプロフィール由来で、同期の前は既定に倒れる (h-card の印と同じ扱い)。
       */
      author: personReference(origin, profile),
      publisher: personReference(origin, profile),
      isPartOf: websiteReference(origin),
      mainEntityOfPage: `${origin}${articlePath(detail.article.slug)}`,
    },
  };
}
