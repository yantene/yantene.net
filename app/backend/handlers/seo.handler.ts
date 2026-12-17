// XML/MIME 文字列を秘匿情報と誤検知するため無効化 (秘密は含まない)。
import { isBehindBasicAuth } from "~/backend/basic-auth-policy";
import { Hono } from "hono";
import { articlePath } from "~/backend/domain/article";
import { loadAboutSubPaths, loadProfile } from "~/backend/handlers/profile/pages.handler";
import { loadWorks } from "~/backend/handlers/works/pages.handler";
import { D1ArticleQueryRepository } from "~/backend/infra/d1/repositories";

/** sitemap に載せる記事数の上限 (個人ブログ規模では十分)。 */
const SITEMAP_ARTICLE_LIMIT = 10_000;

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function urlEntry(loc: string, lastmod?: string): string {
  const lastmodTag = lastmod === undefined ? "" : `<lastmod>${lastmod}</lastmod>`;
  return `  <url><loc>${escapeXml(loc)}</loc>${lastmodTag}</url>`;
}

/**
 * SEO 関連の公開ルータ。
 * - GET /sitemap.xml : ホーム / 一覧 / ライセンス / 全記事を列挙 (記事は lastmod つき)
 * - GET /robots.txt  : production は sitemap を案内、staging (BASIC 認証あり) は全 Disallow
 */
export function createSeoRouter(): Hono<{ Bindings: Env }> {
  const router = new Hono<{ Bindings: Env }>();

  router.get("/sitemap.xml", async (c) => {
    const origin = new URL(c.req.url).origin;
    const [result, profile, works] = await Promise.all([
      D1ArticleQueryRepository.forReaders(c.env.D1).list({
        limit: SITEMAP_ARTICLE_LIMIT,
        offset: 0,
        sortBy: "lastModifiedOn",
        direction: "desc",
      }),
      loadProfile(c.env),
      loadWorks(c.env),
    ]);

    /*
     * `/about` はプロフィールが同期されていなければ `noindex` を立てる (「準備中」の
     * 一枚になる)。載せたまま `noindex` を出すと、Search Console が「sitemap に出した
     * URL が noindex」と言ってくる。`/works` も 1 件も無ければ同じ姿になるので同じ扱い。
     * `/notes` と `/slides` を載せていないのも同じ理由。
     *
     * `/about` の下 (`/about/history` と下層ページ) も `/about` と同じ条件で載せる。
     * プロフィールが無ければ、年表は「準備中」に、下層ページは 404 になる。**プロフィールが
     * 在ると分かってから引く** (D1 に行の無い下層ページの残りを載せない)。
     */
    const aboutPaths = profile === null ? [] : ["/about", ...(await loadAboutSubPaths(c.env))];
    const staticUrls = [
      urlEntry(`${origin}/`),
      ...aboutPaths.map((path) => urlEntry(`${origin}${path}`)),
      urlEntry(`${origin}/articles`),
      ...(works.length === 0 ? [] : [urlEntry(`${origin}/works`)]),
      urlEntry(`${origin}/legal`),
    ];
    const articleUrls = result.articles.map((article) =>
      urlEntry(
        `${origin}${articlePath(article.slug.toJSON())}`,
        article.lastModifiedOn.toString({ calendarName: "never" }),
      ),
    );

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...articleUrls].join("\n")}
</urlset>
`;
    return c.body(xml, 200, {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    });
  });

  router.get("/robots.txt", (c) => {
    const origin = new URL(c.req.url).origin;
    // BASIC 認証の内側 = 非公開環境。クロールを止める (secure by default)。
    const isPrivate = isBehindBasicAuth(c.env);
    const body = isPrivate
      ? "User-agent: *\nDisallow: /\n"
      : // ログインの入口はクロールさせない。中身ではないので検索結果に出す意味が無い。
        // ページ側の `noindex` と対で置く (ADR 0039)。
        `User-agent: *\nAllow: /\nDisallow: /sign-in\n\nSitemap: ${origin}/sitemap.xml\n`;
    return c.body(body, 200, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    });
  });

  return router;
}
