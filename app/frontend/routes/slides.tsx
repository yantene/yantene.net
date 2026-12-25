import { useTranslation } from "react-i18next";
import type { Route } from "./+types/slides";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { SlidesPageData } from "~/backend/handlers/slides/pages.handler";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadSlidesPage } from "~/backend/handlers/slides/pages.handler";
import { ComingSoon } from "~/frontend/components/coming-soon/coming-soon";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { SlideShelf } from "~/frontend/components/slide/slide-shelf";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { PageHead } from "~/frontend/components/sheet/page-head";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";
import { feedIdentity } from "~/lib/feed";

/*
 * 発表で使ったスライドの一覧 (ADR 0058)。
 *
 * 中身はコンテンツリポジトリの `slides/<slug>.md` から来る。1 本も無いうちは「準備中」の
 * 一文だけを置く (ヘッダーのナビには既に並んでいるので、行き先が 404 だとサイトが
 * 壊れて見える)。
 */
export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<PageMetaBase & CopyrightData & SlidesPageData> {
  const origin = new URL(request.url).origin;
  return {
    locale: context.get(localeRouteContext),
    origin,
    copyright: resolveCopyrightYears(),
    ...(await loadSlidesPage(context.get(cloudflareContext).env, origin)),
  };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, slides, jsonLd } = loaderData;
  const translations = translationsFor(locale);
  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    jsonLd,
    title: translations.slides.title,
    description: slides.length === 0 ? translations.comingSoon.slides : translations.slides.lead,
    // フィードは中身が無いうちから実在する。いま購読しておけば、入った時点で届く。
    feed: { path: feedIdentity("slides").path, title: feedIdentity("slides").title },
    // 中身が無いうちは検索結果に出さない。
    noindex: slides.length === 0,
  });
};

export default function SlidesIndex({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { slides, copyright } = loaderData;

  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        {slides.length === 0 ? (
          <ComingSoon heading={t("navigation.slides")} description={t("comingSoon.slides")} />
        ) : (
          <div className="sheet-page flex-1">
            <PageHead name={t("slides.heading")}>{t("slides.lead")}</PageHead>

            <SlideShelf slides={slides} />
          </div>
        )}
        {slides.length > 0 && <PageFoot />}
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}
