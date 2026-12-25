import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { data, Link, useSearchParams } from "react-router";
import type { Route } from "./+types/slides.$slug";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { SlideDetailPageData } from "~/backend/handlers/slides/pages.handler";
import type { SlideContext } from "~/frontend/components/slide/slide-page";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { PRIVATE_CACHE_HEADERS } from "~/backend/handlers/auth/current-account";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { loadSlideDetailPage } from "~/backend/handlers/slides/pages.handler";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { MainContent } from "~/frontend/components/layout/main-content";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { PageHead } from "~/frontend/components/sheet/page-head";
import { SectionHead } from "~/frontend/components/sheet/section-head";
import { SlideDeck } from "~/frontend/components/slide/slide-deck";
import { SlidePresenter } from "~/frontend/components/slide/slide-presenter";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";
import { paginate, transcriptOf } from "~/lib/slides/deck";

/** 発表者画面で開く印 (`/slides/<slug>?presenter`)。中身は同じで、見せ方だけが違う。 */
const PRESENTER_PARAM = "presenter";

/*
 * スライド 1 本 (ADR 0058)。
 *
 * 上にスライド、下に同じ原文を読み物として置く。**原文は 1 つで、姿が 2 つ。**
 * スライドには題・列挙・図・表が出て、地の文 (語り) は読み物の側に本文として出る。
 * スライドを開かない読み手とクローラーには、読み物がそのまま届く。
 *
 * 見つからないときは 404 のステータスで「無い」ことを描く (記事・作品と同じ決め)。
 * 読み手に見せない status (`withdrawn` / `draft` / `idea`) も、読み手には同じ 404 になる
 * (記事と同じ。ADR 0040)。
 */
export async function loader({
  request,
  params,
  context,
}: Route.LoaderArgs): Promise<
  ReturnType<typeof data<PageMetaBase & CopyrightData & SlideDetailPageData>>
> {
  const url = new URL(request.url);
  const detail = await loadSlideDetailPage(
    context.get(cloudflareContext).env,
    request,
    params.slug,
    url.origin,
  );
  const base = {
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };

  if (detail.slide === null) return data({ ...base, ...detail }, { status: 404 });

  const headers = new Headers();
  // 管理者にしか見えないスライドは共有キャッシュに載せない。載った写しを剥がす手立ては無い。
  if (detail.privateResponse) {
    for (const [name, value] of Object.entries(PRIVATE_CACHE_HEADERS)) {
      headers.set(name, value);
    }
  }
  // 限定公開は検索エンジンに載せない。meta の robots だけだと、ヘッダーだけを見る収集に
  // 伝わらない。
  if (detail.noindex) {
    headers.set("X-Robots-Tag", "noindex");
  }
  return data({ ...base, ...detail }, { headers });
}

/*
 * loader が付けたヘッダーを文書の応答まで運ぶ。
 *
 * ⚠️ **`headers` を export しないと捨てられる** (articles.$slug.tsx の同じ export を参照)。
 * 管理者向けの `Cache-Control: private, no-store` も限定公開の `X-Robots-Tag` も黙って
 * 消える。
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
  const { locale, origin, slide, jsonLd, noindex } = loaderData;
  const translations = translationsFor(locale);

  if (slide === null) {
    return buildPageMeta({
      locale,
      origin,
      pathname: location.pathname,
      title: translations.slides.notFound.title,
      description: translations.slides.notFound.description,
      noindex: true,
    });
  }

  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    title: slide.title,
    description: slide.summary === "" ? translations.slides.lead : slide.summary,
    imagePath: `/og/slides/${slide.slug}`,
    // 発表者画面は、同じ中身の別の見せ方。検索結果に 2 つ並べない。
    noindex: noindex || new URLSearchParams(location.search).has(PRESENTER_PARAM),
    ...(jsonLd === null ? {} : { jsonLd }),
  });
};

export default function SlideShow({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const { slide, mdast, linkCards, author, origin, copyright } = loaderData;

  /*
   * ページに切るのは描くとき。サーバーとブラウザで同じ関数が同じ原文を切るので、
   * 同じデッキになる (切った結果を loader の応答に載せて運ばない)。
   */
  const context = useMemo<SlideContext | null>(() => {
    if (slide === null || mdast === null) return null;
    return {
      deck: paginate(mdast),
      title: slide.title,
      author,
      event: slide.event,
      linkCards,
      siteOrigin: origin,
      language: slide.language,
    };
  }, [slide, mdast, author, linkCards, origin]);

  const transcript = useMemo(() => (mdast === null ? null : transcriptOf(mdast)), [mdast]);

  if (slide === null || mdast === null || context === null || transcript === null) {
    return (
      <AppLayout tone="sheet">
        <Header />
        <MainContent className="mx-auto w-full max-w-3xl flex-1 px-6 py-24 text-center">
          <h1 className="text-3xl font-bold">{t("slides.notFound.heading")}</h1>
          <p className="mt-4 text-base-content/60">{t("slides.notFound.description")}</p>
          <Link to="/slides" className="btn btn-primary press-control mt-8">
            {t("slides.notFound.backToList")}
          </Link>
        </MainContent>
        <Footer copyright={copyright} />
      </AppLayout>
    );
  }

  if (searchParams.has(PRESENTER_PARAM)) {
    return (
      <AppLayout tone="sheet">
        <MainContent>
          <h1 className="sr-only" lang={slide.language}>
            {slide.title}
          </h1>
          <SlidePresenter
            slug={slide.slug}
            context={context}
            labels={{
              previous: t("slides.previous"),
              next: t("slides.next"),
              controls: t("slides.controls"),
              upNext: t("slides.presenterView.upNext"),
              end: t("slides.presenterView.end"),
              notes: t("slides.presenterView.notes"),
              noNotes: t("slides.presenterView.noNotes"),
              elapsed: t("slides.presenterView.elapsed"),
              start: t("slides.presenterView.start"),
              pause: t("slides.presenterView.pause"),
              reset: t("slides.presenterView.reset"),
              fullscreen: t("slides.presenterView.fullscreen"),
              fullscreenRefused: t("slides.presenterView.fullscreenRefused"),
              linked: t("slides.presenterView.linked"),
              unlinked: t("slides.presenterView.unlinked"),
            }}
          />
        </MainContent>
      </AppLayout>
    );
  }

  return (
    <AppLayout tone="sheet">
      {/* 刷るのはスライドだけ。サイトの帯と読み物は画面にだけ出す (slide.css)。 */}
      <div className="slide-screen-only">
        <Header />
      </div>
      <MainContent className="slide-print-root flex flex-1 flex-col">
        <article className="slide-print-root h-entry sheet-page slide-theatre flex-1">
          <SlideDeck
            context={context}
            labels={{
              previous: t("slides.previous"),
              next: t("slides.next"),
              seek: t("slides.seek"),
              fullscreen: t("slides.fullscreen"),
              controls: t("slides.controls"),
              presenter: t("slides.presenter"),
              print: t("slides.print"),
            }}
            presenter={{
              slug: slide.slug,
              href: `/slides/${slide.slug}?${PRESENTER_PARAM}`,
            }}
          />

          {/* 題はスライドの下。表紙に同じ題が大きく出るので、先に見せるのはスライドのほう。 */}
          <div className="slide-screen-only slide-about sheet-measure">
            <PageHead
              title={slide.title}
              titleLang={slide.language}
              titleClassName="p-name"
              back={{ to: "/slides", label: t("slides.notFound.backToList") }}
            />
            <p className="slide-about-meta">
              <time className="dt-published" dateTime={slide.publishedOn}>
                {slide.publishedOn}
              </time>
              {/* 発表の場。イベントのページがあれば、そこへ送る。 */}
              {slide.event !== null && (
                <span className="h-event">
                  {slide.event.url === null ? (
                    <span className="p-name">{slide.event.name}</span>
                  ) : (
                    <a className="p-name u-url press-control underline" href={slide.event.url}>
                      {slide.event.name}
                    </a>
                  )}
                </span>
              )}
              {/* 原文。フロントマター込みの Markdown がそのまま取れる。素のリンクで出る。 */}
              <a className="press-control underline" href={`/slides/${slide.slug}.md`}>
                {t("slides.source")}
              </a>
            </p>
          </div>

          {/*
            読み物。同じ原文を、記事と同じ描き方で上から下へ読める形にしたもの。
            語り (地の文) はここにだけ出る。
          */}
          <section className="slide-screen-only sheet-section sheet-measure mx-auto">
            <SectionHead name={t("slides.transcript")} />
            <MdastRenderer
              lang={slide.language}
              node={transcript}
              className="e-content sheet-prose"
              linkCards={linkCards}
              siteOrigin={origin}
            />
          </section>
        </article>
        <div className="slide-screen-only">
          <PageFoot />
        </div>
      </MainContent>
      <div className="slide-screen-only">
        <Footer copyright={copyright} />
      </div>
    </AppLayout>
  );
}
