import { useTranslation } from "react-i18next";
import type { Route } from "./+types/works";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import type { WorksPageData } from "~/backend/handlers/works/pages.handler";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadWorksPage } from "~/backend/handlers/works/pages.handler";
import { ComingSoon } from "~/frontend/components/coming-soon/coming-soon";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { WorkShowcase } from "~/frontend/components/work/work-showcase";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { PageHead } from "~/frontend/components/sheet/page-head";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";

/*
 * 作ったもの。
 *
 * 中身はコンテンツリポジトリの `works/<slug>.md` から来る。まだ同期されていなければ
 * 「準備中」の一文に倒れる。**404 にはしない。** ヘッダーのナビが常に指している
 * 行き先なので、初回同期の前に「そんなページは無い」と答えるのは嘘になる
 * (`/about` と同じ決め)。
 *
 * **作品ごとのページは持たない** (ADR 0056)。本文も書いた記事もここに載せ、名前と表紙は
 * 作品そのもの (外の在り処) へ向かう。
 *
 * **フィードは名指ししない。** 作ったものは購読するものではないので、そもそも
 * 持っていない (ADR 0042)。ここで何も書かなければ root が出す全体のフィードが残る。
 */
export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<PageMetaBase & CopyrightData & WorksPageData> {
  const url = new URL(request.url);
  const data = await loadWorksPage(context.get(cloudflareContext).env, url.origin);

  return {
    ...data,
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, entries, jsonLd } = loaderData;
  const translations = translationsFor(locale);

  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    title: translations.works.title,
    // 中身があればこの場所の説明を、無いうちは「準備中」の一文で代える。
    description: entries.length === 0 ? translations.comingSoon.works : translations.works.lead,
    // 中身が無いうちは検索結果に出さない。
    noindex: entries.length === 0,
    jsonLd,
  });
};

export default function WorksIndex({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { entries, linkCards, origin, copyright } = loaderData;

  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        {entries.length === 0 ? (
          <ComingSoon heading={t("navigation.works")} description={t("comingSoon.works")} />
        ) : (
          <div className="sheet-page flex-1">
            {/*
              ページの名乗り。題は訳さない (場所の名前。locales.test.ts に線引きがある)。
              説明のほうは読み手に語りかける文なので訳す。
            */}
            <PageHead name={t("works.heading")}>{t("works.lead")}</PageHead>

            <WorkShowcase entries={entries} linkCards={linkCards} siteOrigin={origin} />
          </div>
        )}
        {entries.length > 0 && <PageFoot />}
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}
