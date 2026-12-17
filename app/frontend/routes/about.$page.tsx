import { useTranslation } from "react-i18next";
import { HiArrowLeft } from "react-icons/hi2";
import { data, Link } from "react-router";
import type { Route } from "./+types/about.$page";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { AboutSubPageData } from "~/backend/handlers/profile/pages.handler";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadAboutSubPage } from "~/backend/handlers/profile/pages.handler";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { MainContent } from "~/frontend/components/layout/main-content";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { PageHead } from "~/frontend/components/sheet/page-head";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";

/*
 * プロフィールの下層ページ (`/about/<slug>`)。
 *
 * 中身はコンテンツリポジトリの `profile/<slug>.md`。題と説明はフロントマター、本文は
 * Markdown。見つからないときは 404 のステータスで「無い」ことを描く (throw して
 * ErrorBoundary に落とさない。記事・作品の詳細と同じ決め)。
 *
 * `/about/history` はここに来ない (静的なルートが先に当たる)。
 */
export async function loader({
  request,
  params,
  context,
}: Route.LoaderArgs): Promise<
  ReturnType<typeof data<PageMetaBase & CopyrightData & AboutSubPageData>>
> {
  const url = new URL(request.url);
  const page = await loadAboutSubPage(context.get(cloudflareContext).env, url.origin, params.page);
  const base = {
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };

  if (page.page === null) {
    return data({ ...base, ...page }, { status: 404 });
  }
  return data({ ...base, ...page });
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, profile, page, jsonLd } = loaderData;
  const translations = translationsFor(locale);

  if (page === null) {
    return buildPageMeta({
      locale,
      origin,
      pathname: location.pathname,
      title: translations.aboutSub.notFound.title,
      description: translations.aboutSub.notFound.description,
      noindex: true,
    });
  }

  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    /*
     * 「<題> - 吉田 周平 - やんてね」。`/about` の題 (本名 - サイト名) の前に、この
     * ページの題を足す。題だけでは誰の何のページか分からない (「Gear」)。
     */
    title: profile === null ? page.title : `${page.title} - ${profile.name}`,
    // 説明を書いていなければ渡さない (サイトの既定の説明に倒れる)。
    ...(page.description === null ? {} : { description: page.description }),
    ...(jsonLd === null ? {} : { jsonLd }),
  });
};

export default function AboutSubPage({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { page, mdast, linkCards, origin, copyright } = loaderData;

  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        {page === null || mdast === null ? (
          <div className="sheet-page about-sub-empty">
            <h1 className="about-sub-title">{t("aboutSub.notFound.heading")}</h1>
            <p className="about-sub-empty-text">{t("aboutSub.notFound.description")}</p>
            <Link
              to="/about"
              className="sheet-go about-sub-back press-control"
              aria-label={t("aboutSub.back")}
              title={t("aboutSub.back")}
            >
              <HiArrowLeft aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="sheet-page flex-1">
            {/* 題は書かれた言語で読ませる。戻る導線は UI の言語のまま。 */}
            <PageHead
              title={page.title}
              titleLang={page.language}
              back={{ to: "/about", label: t("aboutSub.back") }}
            />
            {/*
              microformats の印は付けない。ここは h-entry ではないので、`e-content` を
              置くと「何の本文か」を指さない印だけが残る (`/about` と同じ扱い)。
            */}
            <MdastRenderer
              node={mdast}
              linkCards={linkCards}
              siteOrigin={origin}
              lang={page.language}
              className="sheet-prose"
            />
          </div>
        )}
        {page !== null && <PageFoot />}
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}
