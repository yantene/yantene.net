import { useTranslation } from "react-i18next";
import { HiArrowRight } from "react-icons/hi2";
import { Link } from "react-router";
import type { Route } from "./+types/home";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { HomePageData } from "~/backend/handlers/articles/pages.handler";
import type { ClockOriginData } from "~/frontend/components/hero/clock-origin";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadHomePage } from "~/backend/handlers/articles/pages.handler";
import { resolveClockOrigin } from "~/frontend/components/hero/clock-origin";
import { HeroSection } from "~/frontend/components/hero/hero-section";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { ArticleTimeline } from "~/frontend/components/article-timeline/article-timeline";
import CharacterSvg from "~/frontend/assets/yantene-character.svg?react";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { SectionHead } from "~/frontend/components/sheet/section-head";
import { ReactionTally } from "~/frontend/components/reaction/reaction-tally";
import { PixelComputer } from "~/frontend/components/pixel/pixel-computer";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";

export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<PageMetaBase & CopyrightData & ClockOriginData & HomePageData> {
  const origin = new URL(request.url).origin;
  const home = await loadHomePage(context.get(cloudflareContext).env, origin);
  return {
    ...home,
    locale: context.get(localeRouteContext),
    origin,
    copyright: resolveCopyrightYears(),
    /*
     * ヒーローの空をどの時刻から始めるか。ここで時計を読むのは、Workers が I/O の外の
     * 時刻を Unix epoch 0 に固定するため (backend/handlers/copyright.ts に同じ注意がある)。
     */
    clockOrigin: resolveClockOrigin(new Date()),
  };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, jsonLd } = loaderData;
  const home = translationsFor(locale).home;
  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    title: home.heading,
    description: home.tagline,
    jsonLd,
  });
};

export default function Home({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { recent, popular, copyright, clockOrigin, profile } = loaderData;

  return (
    <AppLayout tone="sheet">
      {/*
        透過ヘッダを Celestim ヒーローの上に重ねる。ヒーローは pt で頭を空けている。

        **ロゴは伏せない。** 頭では畳んであり、読み出すと帯の真ん中に現れて下層と同じ姿に
        落ち着く (header.css の site-header-overlay-mark-in)。出し入れはスクロールの位置で
        決まるので、React からは渡さない。
      */}
      <Header variant="transparent" />
      {/*
        ヒーローも本文に含める。名乗り (h-card) と自己紹介がここにあり、トップで最初に
        読むものだから。スキップリンクはヘッダーを飛ばしてここへ来る。
      */}
      <MainContent className="flex flex-1 flex-col">
        <HeroSection clockOrigin={clockOrigin} profile={profile} />

        <div className="sheet-page home-page flex-1">
          {/*
            よく読まれている記事を先に置く。初めて来た人が知りたいのは「何が面白いか」で、
            時系列の羅列ではないため。

            **送って見せる器 (カルーセル) にはしない。** 3 本しか無いものを 2 本隠す理由が
            無く、自動で送れば止める手立てが要る (WCAG 2.2.2)。広い画面では 3 本とも見せ、
            狭い画面でだけ横に並べて指で送る (home.css)。
          */}
          {popular.length > 0 && (
            <section className="home-popular">
              <SectionHead name={t("home.popular")} title={t("home.popularTitle")} />
              {/*
                狭い画面では横に送る並びになる。札はどれもリンクなので、キーボードでは
                Tab で次の札へ移れば並びもそこまで送られる (器に焦点を持たせる必要は無い)。
              */}
              <ol className="home-popular-list">
                {popular.map((article, index) => (
                  <li key={article.slug} className="home-popular-item">
                    {/*
                      札の全体が押し場所。順位は並び (ol) が言うので、数字は飾り。
                    */}
                    <Link to={`/articles/${article.slug}`} className="home-rank-card press-control">
                      <span className="sheet-window home-rank-figure">
                        {article.imageUrl !== null && (
                          <img
                            src={article.imageUrl}
                            alt=""
                            width={640}
                            height={400}
                            decoding="async"
                          />
                        )}
                      </span>
                      <span className="sheet-rank" aria-hidden="true">
                        {index + 1}
                      </span>
                      <span className="home-rank-body">
                        <time className="home-rank-date" dateTime={article.publishedOn}>
                          {article.publishedOn}
                        </time>
                        <h3 className="home-rank-title" lang={article.language}>
                          {article.title}
                        </h3>
                        <span className="home-rank-summary" lang={article.language}>
                          {article.summary}
                        </span>
                        <ReactionTally reactions={article.reactions} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/*
            2 段目。左の広い列に最近の記事、右の列にほかのページへの札を 2 枚。
            狭い画面では記事のあとに札が続く。
          */}
          <div className="home-main">
            {recent.length > 0 && (
              <section className="home-latest">
                {/*
                  ホームは入口なので、ここで打ち切って一覧へ送る。全件を辿る導線と
                  絞り込みは /articles が持つ。導線は並びの線の続きに置き、この先にも
                  記事が続いていることを線で見せる。
                */}
                <SectionHead name={t("home.latest")} title={t("home.latestTitle")} />
                <ArticleTimeline articles={recent} />
                <div className="home-latest-foot">
                  <span className="home-latest-trail" aria-hidden="true" />
                  <Link to="/articles" className="sheet-pill press-control">
                    {t("home.viewAll")}
                    <HiArrowRight aria-hidden="true" />
                  </Link>
                </div>
              </section>
            )}

            {/*
              ほかのページへの札。**番号は振らない。** 2 枚は順番に読むものではない
              (番号は /about の目次のように、順番が意味を持つ並びだけに付ける)。
            */}
            <nav className="home-doors" aria-label={t("home.indexLabel")}>
              <Link to="/about" className="sheet-card sheet-card-press home-door press-control">
                <span className="home-door-stage">
                  <CharacterSvg
                    className="home-door-art home-door-art-character"
                    aria-hidden="true"
                  />
                </span>
                <span className="home-door-foot">
                  <span className="home-door-body">
                    <span className="home-door-name">{t("navigation.about")}</span>
                    <span className="home-door-lead">{t("home.aboutCard")}</span>
                    <span className="home-door-lead">{t("home.aboutCardLead")}</span>
                  </span>
                </span>
              </Link>
              <Link to="/works" className="sheet-card sheet-card-press home-door press-control">
                <span className="home-door-stage">
                  <PixelComputer className="home-door-art" />
                </span>
                <span className="home-door-foot">
                  <span className="home-door-body">
                    <span className="home-door-name">{t("navigation.works")}</span>
                    <span className="home-door-lead">{t("home.worksCard")}</span>
                    <span className="home-door-lead">{t("home.worksCardLead")}</span>
                  </span>
                </span>
              </Link>
            </nav>
          </div>
        </div>

        <PageFoot />
      </MainContent>

      <Footer copyright={copyright} />
    </AppLayout>
  );
}
