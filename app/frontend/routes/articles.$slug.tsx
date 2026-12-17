import { useState } from "react";
import { HiArrowLeft } from "react-icons/hi2";
import { useTranslation } from "react-i18next";
import { data, Link, redirect } from "react-router";
import type { Route } from "./+types/articles.$slug";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { ArticleDetailPageData } from "~/backend/handlers/articles/detail.handler";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { PRIVATE_CACHE_HEADERS } from "~/backend/handlers/auth/current-account";
import { loadArticleDetailPage } from "~/backend/handlers/articles/detail.handler";
import { applyReaction, parseReactionEmoji } from "~/backend/handlers/articles/reaction.handler";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import { ReadingProgress } from "~/frontend/components/reading-progress/reading-progress";
import { ArticleActions } from "~/frontend/components/article-actions/article-actions";
import { ArticleBranches } from "~/frontend/components/article-branches/article-branches";
import { CurrentSection } from "~/frontend/components/current-section/current-section";
import { ArticleHeader } from "~/frontend/components/article-header/article-header";
import { AuthorNote } from "~/frontend/components/profile/author-note";
import { InlineTocRegistry } from "~/frontend/components/toc/inline-toc-registry";
import { TableOfContents } from "~/frontend/components/toc/table-of-contents";
import { RelatedArticlesCard } from "~/frontend/components/related-articles/related-articles-card";
import { WebmentionList } from "~/frontend/components/webmention/webmention-list";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";
import { WEBMENTION_PATH } from "~/lib/constants/webmention";
import { FALLBACK_PROFILE_NAME } from "~/lib/profile-fallback";

/**
 * リアクションの押し外し。
 *
 * API (`PUT/DELETE /api/v1/articles/<slug>/reaction`) と同じ処理を、フォームからも
 * 呼べるようにしてある。ページ側を素の `<Form method="post">` で組めば、JS が動かない
 * 環境でもハートを押せる。
 */
export async function action({ request, params, context }: Route.ActionArgs): Promise<Response> {
  const form = await request.formData();
  const raw = form.get("emoji");
  // 値が無ければ取り消し。すでに押しているものは、チップが空を送ってくる。
  const wanted = typeof raw === "string" && raw !== "" ? raw : undefined;
  const emoji = wanted === undefined ? undefined : parseReactionEmoji(wanted);

  /*
   * 読めない絵文字は 400 で断る。JSON API と同じ判定 (parseReactionEmoji) を通し、
   * 扱いも API に揃える。ここを取り消しに倒さないのは、押した人は「付ける」つもりで
   * 押しているためで、読めない値でいまのリアクションを外すと、本人に見えている姿と
   * 記録が食い違う (ADR 0012 の「黙って既定に倒さない」と同じ理由)。
   *
   * 一覧 (`app/lib/emoji/allowed-emoji.ts`) を絞り直すと、旧一覧で押された行がチップ
   * として残るので、読み手からもここを踏める。
   *
   * throw ではなく return するのは、投げると ErrorBoundary のエラー画面になるため。
   * 返せば React Router は action の結果として扱うので、記事はそのまま描かれ、状態
   * だけが 400 になる。
   */
  if (wanted !== undefined && emoji === undefined) {
    return new Response(null, { status: 400 });
  }

  const cloudflare = context.get(cloudflareContext);
  const outcome = await applyReaction(cloudflare.env, params.slug, emoji, {
    cookie: request.headers.get("cookie"),
    origin: new URL(request.url).origin,
    waitUntil: (promise) => {
      cloudflare.ctx.waitUntil(promise);
    },
  });

  /*
   * 記事が無ければ 404。ここも 400 と同じく return で返す (#269)。
   *
   * 非公開に切り替えた直後、開いたままのタブから押すと踏める。loader が
   * 「見つからない」を throw せず状態として返しているのと揃える。
   */
  if (outcome === undefined) {
    return new Response(null, { status: 404 });
  }

  /*
   * 結果は返さず、記事へ送り返す。JS の有無で経路を分けないためで、押した後の値は
   * どちらの環境でも loader から降ってくる。JS があるときは押した瞬間に画面を先に
   * 動かす (components/reaction) ので、往復の待ちは表に出ない。
   */
  const headers = new Headers();
  if (outcome.setCookie !== "") headers.append("set-cookie", outcome.setCookie);
  return redirect(`/articles/${params.slug}`, { headers, status: 303 });
}

export async function loader({
  request,
  params,
  context,
}: Route.LoaderArgs): Promise<
  ReturnType<typeof data<PageMetaBase & CopyrightData & ArticleDetailPageData>>
> {
  const url = new URL(request.url);
  const cloudflare = context.get(cloudflareContext);
  // 読み手のセッション識別子を預け直す cookie を応答に載せる (ADR 0011)。
  // React Router は loader が付けた Set-Cookie を、文書・データどちらの応答にも運ぶ。
  const headers = new Headers();
  const detail = await loadArticleDetailPage(cloudflare.env, request, params.slug, url.origin, {
    userAgent: request.headers.get("user-agent"),
    cookie: request.headers.get("cookie"),
    waitUntil: (promise) => {
      cloudflare.ctx.waitUntil(promise);
    },
    setCookie: (value) => {
      headers.append("set-cookie", value);
    },
  });
  const base = {
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };

  // 存在しない slug は 404 ステータスで not-found 状態のページを描画する。
  if (!detail.found) {
    return data({ ...base, ...detail }, { status: 404, headers });
  }

  /*
   * 管理者にしか見えない記事は共有キャッシュに載せない (ADR 0040)。載ると、その先で
   * 読み手に配られる。載った写しを剥がす手立ては無いので、載せない。
   *
   * `admin` ではなく `privateResponse` を見る。読み手も URL で辿り着ける記事なら、
   * 管理者が見ていても中身は同じなので遠ざける理由が無い。
   */
  if (detail.privateResponse) {
    for (const [name, value] of Object.entries(PRIVATE_CACHE_HEADERS)) {
      headers.set(name, value);
    }
  }
  // 限定公開は検索エンジンに載せない。meta の robots だけだと、クローラーが本文を
  // 読む前に判断する経路 (HEAD やヘッダーだけを見る収集) に伝わらない。
  if (detail.noindex) {
    headers.set("X-Robots-Tag", "noindex");
  }
  return data({ ...base, ...detail }, { headers });
}

/*
 * loader が付けたヘッダーを文書の応答まで運ぶ。
 *
 * ⚠️ **`headers` を export しないと `Set-Cookie` 以外は捨てられる。** React Router の
 * `getDocumentHeaders` は、route が `headers` を持たないとき `prependCookies` しか
 * 呼ばない (react-router の `server-runtime/headers.js`)。`data(..., { headers })`
 * に載せただけでは届かないので、管理者向けの `Cache-Control: private, no-store` も
 * 限定公開の `X-Robots-Tag` も黙って消える。
 */
export const headers: Route.HeadersFunction = ({ loaderHeaders, parentHeaders }) => {
  const merged = new Headers(parentHeaders);
  for (const name of ["Cache-Control", "Vary", "X-Robots-Tag"]) {
    const value = loaderHeaders.get(name);
    if (value !== null) merged.set(name, value);
  }
  return merged;
};

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin } = loaderData;

  if (!loaderData.found) {
    return buildPageMeta({
      locale,
      origin,
      pathname: location.pathname,
      title: translationsFor(locale).articles.notFound.title,
    });
  }

  const { article, jsonLd, noindex } = loaderData;
  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    title: article.title,
    description: article.summary,
    imagePath: `/og/articles/${article.slug}`,
    type: "article",
    jsonLd,
    // 限定公開は一覧にも検索にも出さないので、検索エンジンにも載せない (ADR 0040)。
    noindex,
    // 受け取れるのは記事宛だけなので、記事ページでだけ受け口を広告する。
    webmentionPath: WEBMENTION_PATH,
  });
};

export default function ArticleShow({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { copyright } = loaderData;

  /*
   * 差し込み目次の要素を受け取り、節名バーへ渡す。バーは「目次を通り過ぎたら出る」作りで、
   * 目次は本文の中 (MdastRenderer が差し込む) に居る。両方を描くのはここだけなので、
   * 受け渡しの持ち主もここになる。
   *
   * 見つからなかったときの早期 return より前で呼ぶこと。フックは常に同じ順で呼ぶ必要が
   * ある (記事の有無で数が変わってはいけない)。
   */
  const [tocElement, setTocElement] = useState<HTMLElement | null>(null);

  if (!loaderData.found) {
    return (
      <AppLayout tone="sheet">
        <Header />
        <MainContent className="flex flex-1 flex-col">
          <div className="sheet-page sheet-page-empty">
            <h1 className="sheet-page-head-title">{t("articles.notFound.heading")}</h1>
            <p className="sheet-page-head-lead">{t("articles.notFound.description")}</p>
            <Link to="/articles" className="sheet-pill press-control">
              <HiArrowLeft aria-hidden="true" />
              {t("articles.notFound.backToList")}
            </Link>
          </div>
        </MainContent>
        <Footer copyright={copyright} />
      </AppLayout>
    );
  }

  const {
    article,
    mdast,
    related,
    headings,
    readingMinutes,
    origin,
    reactions,
    linkCards,
    webmentions,
    profile,
  } = loaderData;
  /*
   * 目次の列を出すか。出さない記事では、頭も本文の幅に揃える (頭だけ広いと、本文の右に
   * 何も無い列が空いて見える)。目次そのものは狭い画面では出ないので、広げるのも lg から。
   */
  const hasToc = headings.length >= 2;
  /*
   * 右の列を出すか。目次か関連記事のどちらかがあれば出す。関連記事は右の列にあるときは
   * 末尾の分かれ道を広い画面で伏せる (同じ記事を 1 画面に 2 度並べない)。
   */
  const hasSidebar = hasToc || related.length > 0;

  return (
    <AppLayout tone="sheet">
      {/*
        読んだ量を指す帯。記事ページにだけ置く。一覧やトップは読み進めるものではなく、
        どこまで来たかを指しても伝わるものが無い。
      */}
      <ReadingProgress />
      <Header />
      {/*
        いま読んでいる節の名前。画面上端に固定で出る (携帯のみ)。読む順としてヘッダーの
        次に来るので、DOM でもここに置く。
      */}
      <CurrentSection headings={headings} tocElement={tocElement} />
      {/*
        頭 (カバー・表題・名乗りの行と道具の帯) は、本文と目次の 2 列をまたいで広く取る。
        本文と目次はその下に並べる。

        ⚠️ **`h-entry` は頭と本文の両方を包む MainContent に付ける。** 頭を MainContent の外に
        出すと、表題 (`p-name`)・日付 (`dt-published`)・`u-url` が h-entry から外れ、
        Webmention の送り先のパーサが「何という記事か」を読めなくなる
        (routes/articles.$slug.mf2.test.tsx が見張っている)。
      */}
      <MainContent
        className={`mx-auto w-full flex-1 px-6 py-10 h-entry ${hasSidebar ? "max-w-3xl lg:max-w-6xl" : "max-w-3xl"}`}
      >
        <ArticleHeader
          slug={article.slug}
          title={article.title}
          imageUrl={article.imageUrl}
          publishedOn={article.publishedOn}
          language={article.language}
          origin={origin}
          realName={profile?.name ?? FALLBACK_PROFILE_NAME}
          realNameEn={profile?.identity.nameEn ?? null}
          readingMinutes={readingMinutes}
          actions={
            /*
              反応する手と共有する手は、読み終えた足元だけでなく頭にも置く。
              長い記事では、読み始めに共有しようと思っても末尾まで届かないため。
              上下は同じキーの fetcher を共有するので、片方で押すともう片方も動く。
              */
            <ArticleActions
              placement="top"
              reactions={reactions.reactions}
              mine={reactions.mine}
              url={`${origin}/articles/${article.slug}`}
              title={article.title}
              markdownHref={`/articles/${article.slug}.md`}
            />
          }
        />
        <div className="flex gap-10">
          <div className="min-w-0 flex-1">
            {/*
              headings は本文に差し込む目次のため (右カラムに目次を出せない幅の代わり)。
              差し込み先を決められるのは hast を組む側だけなので、ここから渡す。
              */}
            <InlineTocRegistry value={setTocElement}>
              <MdastRenderer
                node={mdast}
                linkCards={linkCards}
                headings={headings}
                className="e-content"
                siteOrigin={origin}
                lang={article.language}
                /*
                  カバー画像の無い記事では、本文の最初の画像がファーストビューの絵になる。
                  カバー画像があれば、そちらが最優先を持つ (article-header.tsx)。
                  */
                firstImage={article.imageUrl === null ? "priority" : "lazy"}
              />
            </InlineTocRegistry>
            <ArticleActions
              placement="bottom"
              reactions={reactions.reactions}
              mine={reactions.mine}
              url={`${origin}/articles/${article.slug}`}
              title={article.title}
            />
            {/*
              筆者紹介。h-entry の `p-author` はここが持つ (article-header ではない)。
              プロフィールがまだ無いときは sr-only の印だけに倒れる。
              */}
            <AuthorNote profile={profile} origin={origin} />
            {/* 届いた反応。1 件も無ければ何も描かない。 */}
            <WebmentionList webmentions={webmentions} />
            {related.length > 0 && (
              <section className={`article-related ${hasSidebar ? "lg:hidden" : ""}`}>
                <h2 className="article-related-heading">{t("articles.related")}</h2>
                <ArticleBranches articles={related} />
              </section>
            )}
          </div>
          {hasSidebar && (
            <aside className="hidden w-60 shrink-0 lg:block">
              {/*
                目次と関連記事はカードに収め、まとめて追従させる。頭が 2 列をまたぐ形なので、
                右の列の頭は名乗りの行の線の下から始まる。地のままだと本文との境が無く、
                続きに見える。

                2 枚が画面の丈を超えたら、列の中で送る (追従する箱がはみ出すと、下の端に
                もう届かない)。
              */}
              <div className="sticky top-24 flex max-h-[calc(100vh-7rem)] flex-col gap-4 overflow-y-auto">
                {hasToc && (
                  <div className="rounded-xl border border-base-300/70 bg-base-100 p-5 shadow-sm">
                    <TableOfContents title={t("articles.toc")} headings={headings} />
                  </div>
                )}
                {related.length > 0 && (
                  <div className="rounded-xl border border-base-300/70 bg-base-100 p-5 shadow-sm">
                    <RelatedArticlesCard title={t("articles.related")} articles={related} />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}
