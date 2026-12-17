import { useTranslation } from "react-i18next";
import type { Route } from "./+types/about.history";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { AboutHistoryPageData } from "~/backend/handlers/profile/pages.handler";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadAboutHistoryPage } from "~/backend/handlers/profile/pages.handler";
import { ComingSoon } from "~/frontend/components/coming-soon/coming-soon";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { MainContent } from "~/frontend/components/layout/main-content";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { PageHead } from "~/frontend/components/sheet/page-head";
import { ProfileHistory } from "~/frontend/components/profile/profile-history";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";

/*
 * 経歴の年表 (`/about/history`)。
 *
 * 中身はプロフィールのフロントマター (`history`) で、`/about` が読むのと同じ口から来る。
 * まだ同期されていない・経歴を 1 件も書いていないときは「準備中」の一文に倒れる
 * (`/about` と同じ倒し方。404 にはしない)。
 */
export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<PageMetaBase & CopyrightData & AboutHistoryPageData> {
  const url = new URL(request.url);
  return {
    ...(await loadAboutHistoryPage(context.get(cloudflareContext).env, url.origin)),
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, profile, history, jsonLd } = loaderData;
  const translations = translationsFor(locale);
  const name = translations.history.heading;

  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    /*
     * 「History - 吉田 周平 - やんてね」。`/about` の題 (本名 - サイト名) の前に、この
     * ページの名前を足す。誰の経歴かは検索結果の `<title>` で言う。
     */
    title: profile === null ? name : `${name} - ${profile.name}`,
    description: translations.aboutSub.historyDescription,
    jsonLd,
    // 中身が無いうちは検索結果に出さない。
    noindex: history.length === 0,
  });
};

export default function AboutHistory({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { history, copyright } = loaderData;

  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        {history.length === 0 ? (
          <ComingSoon
            heading={t("history.heading")}
            description={t("aboutSub.historyDescription")}
          />
        ) : (
          <div className="sheet-page flex-1">
            <PageHead
              name={t("history.heading")}
              title={t("about.historyTitle")}
              back={{ to: "/about", label: t("aboutSub.back") }}
            />
            {/* 年表の部品は `/about` に出していたものをそのまま置く (章は畳んだ姿で出る)。 */}
            <div className="about-sub-history">
              <ProfileHistory history={history} />
            </div>
          </div>
        )}
        <PageFoot />
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}
