import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Root, RootContent } from "mdast";
import { toString as mdastToString } from "mdast-util-to-string";
import { HiArrowRight } from "react-icons/hi2";
import type { Route } from "./+types/about";
import type { TocHeading } from "~/backend/handlers/articles/toc-headings";
import type { AboutPageData } from "~/backend/handlers/profile/pages.handler";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { PageMetaBase } from "~/frontend/lib/page-meta";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { extractHeadings } from "~/backend/handlers/articles/toc-headings";
import { loadAboutPage } from "~/backend/handlers/profile/pages.handler";
import { ComingSoon } from "~/frontend/components/coming-soon/coming-soon";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import {
  collectPageFootnotes,
  footnoteListRoot,
  withoutFootnoteDefinitions,
  withReferencedDefinitions,
} from "./about-footnotes";
import { PageFoot } from "~/frontend/components/sheet/page-foot";
import { SectionHead } from "~/frontend/components/sheet/section-head";
import { ProfileMasthead } from "~/frontend/components/profile/profile-masthead";
import { PixelComputer } from "~/frontend/components/pixel/pixel-computer";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";

/*
 * プロフィールと、これまでやってきたこと。
 *
 * 中身はコンテンツリポジトリの `profile.md` から来る。まだ同期されていなければ「準備中」の
 * 一文に倒れる。**404 にはしない。** ヘッダーのナビが常に指している行き先なので、
 * 初回同期の前に「そんなページは無い」と答えるのは嘘になる。
 */
export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<PageMetaBase & CopyrightData & AboutPageData & AboutSectionsData> {
  const url = new URL(request.url);
  const about = await loadAboutPage(context.get(cloudflareContext).env, url.origin);

  return {
    ...about,
    /*
     * 本文の節 (h2) と小見出し (h3) の一覧。目次と節の id、節の右の道しるべはここから作る。id は見出しに振られるもの
     * (rehype-slug) と同じ規則で作られるので、本文を書き換えても目次のリンクは切れない。
     * 記事の目次と同じ関数を使う。
     */
    sections: about.mdast === null ? [] : extractHeadings(about.mdast),
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
  };
}

interface AboutSectionsData {
  /** 本文の節 (h2) と小見出し (h3)。書いた順。 */
  readonly sections: readonly TocHeading[];
}

/** 作ったものと関連項目の節の id。本文の節は見出しから id が振られる。 */
const SEE_ALSO_SECTION_ID = "see-also";

/**
 * 節の見せ方。
 *
 * - `prose`: 地の文と箇条書き
 * - `book`: プロフィール帳。紙を変え、表を記入欄として見せる
 * - `faq`: よくある質問。小見出しごとに、押すと開く問答にする
 */
type SectionKind = "prose" | "book" | "faq";

/**
 * 本文の節の題から、見せ方を引く表。
 *
 * 節は書き手が `profile.md` に書く。ここに無い題の節は地の文として見せる (書き手が節を
 * 足しても画面は壊れない)。百科事典の体裁なので、節の頭は目次と同じ和文の題だけを出し、
 * ほかのページのような欧文の名前は添えない。
 */
const SECTION_KINDS: Readonly<Record<string, SectionKind>> = {
  来歴: "prose",
  人物: "prose",
  プロフィール帳: "book",
  よくある質問: "faq",
};

function rootOf(children: readonly RootContent[]): Root {
  return { type: "root", children: [...children] };
}

interface Lede {
  /** 頭の断り書き (`> [!NOTE]`)。「本人が書いている」の一枚。 */
  readonly notice: Root | null;
  /** 定義文。題の下に出す。 */
  readonly definition: Root | null;
  /** 基本データの表。情報の箱に入れる。 */
  readonly infobox: Root | null;
}

interface BodySection {
  readonly id: string;
  readonly title: string;
  readonly children: readonly RootContent[];
}

/**
 * 本文を、最初の節 (h2) より前の導入と、節の並びに分ける。
 *
 * 導入はさらに 3 つに分ける。引用 (断り書き) はページの頭へ、表は情報の箱へ、残りは
 * 題の下の定義文へ。節が 1 つも無い本文は全体を 1 つの節として出す。
 *
 * 節の id は loader が見出しから作ったもの (`headings`) を順に当てる。目次のリンクと
 * 同じ値になる。
 */
function splitBody(
  root: Root,
  headings: readonly TocHeading[],
): { lede: Lede; sections: BodySection[] } {
  const first = root.children.findIndex((node) => node.type === "heading" && node.depth === 2);
  const leading = first === -1 ? [] : root.children.slice(0, first);
  const rest = first === -1 ? root.children : root.children.slice(first);

  const notice = leading.filter((node) => node.type === "blockquote");
  const infobox = leading.filter((node) => node.type === "table");
  const definition = leading.filter((node) => node.type !== "blockquote" && node.type !== "table");

  const ids = new Map(
    headings.filter((heading) => heading.level === 2).map((heading) => [heading.text, heading.id]),
  );
  const sections: { id: string; title: string; children: RootContent[] }[] = [];
  for (const node of rest) {
    if (node.type === "heading" && node.depth === 2) {
      const title = mdastToString(node).trim();
      sections.push({
        id: ids.get(title) ?? `section-${sections.length + 1}`,
        title,
        children: [],
      });
      continue;
    }
    const current = sections.at(-1);
    if (current === undefined) sections.push({ id: "body", title: "", children: [node] });
    else current.children.push(node);
  }

  return {
    lede: {
      notice: notice.length > 0 ? rootOf(notice) : null,
      definition: definition.length > 0 ? rootOf(definition) : null,
      infobox: infobox.length > 0 ? rootOf(infobox) : null,
    },
    sections,
  };
}

/** 別のページへの札 1 枚。 */
interface PageCard {
  readonly to: string;
  readonly title: string;
}

/**
 * 段落がサイトの中へのリンク 1 つだけでできていれば、札として読む。文の途中のリンクと
 * 外へのリンクは札にしない。
 */
function pageCardOf(node: RootContent): PageCard | null {
  if (node.type !== "paragraph" || node.children.length !== 1) return null;
  const [link] = node.children;
  if (link?.type !== "link" || !/^\/(?!\/)/u.test(link.url)) return null;
  return { to: link.url, title: mdastToString(link) };
}

type BodyBlock =
  | { readonly id: string; readonly kind: "prose"; readonly nodes: readonly RootContent[] }
  | { readonly id: string; readonly kind: "cards"; readonly cards: readonly PageCard[] };

/** 節の中身を、地の文と札の並びに分ける。続けて書いた札は 1 つの並びにまとめる。 */
function splitCards(children: readonly RootContent[]): readonly BodyBlock[] {
  const blocks: (
    | { id: string; kind: "prose"; nodes: RootContent[] }
    | { id: string; kind: "cards"; cards: PageCard[] }
  )[] = [];
  for (const node of children) {
    const card = pageCardOf(node);
    const current = blocks.at(-1);
    const id = `block-${blocks.length + 1}`;
    if (card === null) {
      if (current?.kind === "prose") current.nodes.push(node);
      else blocks.push({ id, kind: "prose", nodes: [node] });
      continue;
    }
    if (current?.kind === "cards") current.cards.push(card);
    else blocks.push({ id, kind: "cards", cards: [card] });
  }
  return blocks;
}

interface FaqItem {
  readonly question: string;
  readonly answer: readonly RootContent[];
}

/** よくある質問の節を、小見出し (h3) ごとの問答に分ける。小見出しより前の文は捨てない。 */
function splitFaq(children: readonly RootContent[]): {
  intro: readonly RootContent[];
  items: FaqItem[];
} {
  const intro: RootContent[] = [];
  const items: { question: string; answer: RootContent[] }[] = [];
  for (const node of children) {
    if (node.type === "heading" && node.depth === 3) {
      items.push({ question: mdastToString(node).trim(), answer: [] });
      continue;
    }
    const current = items.at(-1);
    if (current === undefined) intro.push(node);
    else current.answer.push(node);
  }
  return { intro, items };
}

/**
 * `/about` の説明文。機械向けの説明文 (三人称で「何者か」を言う) があればそれを、無ければ
 * 短い自己紹介を出す。同期の前は「準備中」の一文で代える。
 *
 * 英語で読みに来た相手には英語の説明文を出す。無ければ日本語のものに倒れる。
 */
function aboutDescription(
  profile: PublicProfile | null,
  locale: string,
  comingSoon: string,
): string {
  if (profile === null) return comingSoon;
  const { description, descriptionEn } = profile.identity;
  const written = locale === "en" ? (descriptionEn ?? description) : description;
  return written ?? profile.tagline.join(" ");
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, profile, jsonLd } = loaderData;
  const translations = translationsFor(locale);

  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    /*
     * ページ名の側は本名にする (「吉田 周平 - やんてね」)。このページが何のページかを
     * 検索結果で言うのは `<title>` で、「About」では誰のことか分からない。ナビとページの
     * 見出しは About のまま (場所の名前は変えない)。サイト名の側も動かさない。
     */
    title: profile === null ? translations.navigation.about : profile.name,
    description: aboutDescription(profile, locale, translations.comingSoon.about),
    jsonLd,
    // 中身が無いうちは検索結果に出さない。
    noindex: profile === null,
  });
};

export default function About({ loaderData }: Route.ComponentProps): React.JSX.Element {
  const { t } = useTranslation();
  const { profile, mdast, linkCards, sections, subPages, copyright, origin } = loaderData;

  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        {/*
          「準備中」に倒れるのはプロフィールがまだ同期されていないときだけ。`mdast` の側は
          型を絞るために並べてある (ローダは片方だけ null を返さない。D1 に行があるのに
          R2 に本文が無ければ throw する)。
        */}
        {profile === null || mdast === null ? (
          <ComingSoon heading={t("navigation.about")} description={t("comingSoon.about")} />
        ) : (
          <AboutSheet
            profile={profile}
            mdast={mdast}
            headings={sections}
            subPages={subPages}
            linkCards={linkCards}
            origin={origin}
          />
        )}
      </MainContent>
      <Footer copyright={copyright} />
    </AppLayout>
  );
}

interface AboutSheetProps {
  readonly profile: PublicProfile;
  readonly mdast: Root;
  readonly headings: readonly TocHeading[];
  readonly subPages: AboutPageData["subPages"];
  readonly linkCards: AboutPageData["linkCards"];
  readonly origin: string;
}

/**
 * /about の中身。百科事典の人物記事の形を借りる。頭に断り書き、題と定義文と目次、
 * 右肩に情報の箱、その下に節。
 *
 * 形を借りるのは、聞かれていないことを自分から並べる照れを、書式のせいにするため
 * (書き手の言い分)。借りるのは骨組みまでで、線と角と色は面のもの (design-system/)。
 *
 * microformats の印 (h-card) は名乗りが持つ。本文には付けない。ここは h-entry ではないので、
 * `e-content` を置くと「何の本文か」を指さない印だけが残る。
 */
function AboutSheet({
  profile,
  mdast,
  headings,
  subPages,
  linkCards,
  origin,
}: AboutSheetProps): React.JSX.Element {
  const { t } = useTranslation();
  /*
   * 脚注はページ通しに揃える (about-footnotes.ts)。定義は本文の塊から抜き、各塊には
   * その塊が参照する定義だけを添えて本文だけを描く。一覧は末尾で 1 回だけ描く。
   */
  const footnotes = useMemo(() => collectPageFootnotes(mdast), [mdast]);
  const footnoteList = useMemo(() => footnoteListRoot(footnotes), [footnotes]);
  const { lede, sections } = splitBody(
    { ...mdast, children: [...withoutFootnoteDefinitions(mdast.children)] },
    headings,
  );

  const prose = (node: Root, className?: string): React.JSX.Element => (
    <MdastRenderer
      node={withReferencedDefinitions(node, footnotes)}
      linkCards={linkCards}
      siteOrigin={origin}
      lang={profile.language}
      className={className}
      footnoteNumbers={footnotes.numbers}
      footnotePart="body"
    />
  );

  /*
   * 関連項目。本文に札を置いていない下層ページへの入口 (同じ札を 2 か所に出さない)。
   * 同期されているものだけを並べる (行き先の無い入口を置かない)。
   */
  const placed = new Set(mdast.children.map((node) => pageCardOf(node)?.to));
  const seeAlso = subPages
    .map((page) => ({ to: `/about/${page.slug}`, title: page.title }))
    .filter((card) => !placed.has(card.to));

  /*
   * 目次。ページに出る節を、出る順に並べる。**節 (下の JSX) と同じ順にすること。**
   * 題の無い節 (節を 1 つも書いていない本文) は目次に出さない。
   */
  const toc = [
    ...sections
      .filter((section) => section.title.length > 0)
      .map((section) => ({ id: section.id, title: section.title })),
    ...(seeAlso.length > 0 ? [{ id: SEE_ALSO_SECTION_ID, title: t("about.seeAlsoTitle") }] : []),
  ];

  return (
    <>
      <div className="sheet-page about-sheet flex-1">
        {/* 断り書き。「本人が書いている」と先に白状する一枚。書いていなければ出さない。 */}
        {lede.notice !== null && (
          <div className="about-notice sheet-card">
            <PixelComputer className="about-notice-icon" />
            <Blockquoted node={lede.notice} render={prose} />
          </div>
        )}

        <ProfileMasthead
          profile={profile}
          lede={lede.definition === null ? undefined : prose(lede.definition)}
          toc={
            // 節が 1 つしか無ければ出さない (行き先が 1 つの目次は要らない)。
            toc.length > 1 ? (
              <nav className="about-toc sheet-card" aria-label={t("about.indexLabel")}>
                <span className="about-toc-label">{t("about.indexLabel")}</span>
                <ol className="about-toc-list">
                  {toc.map((entry) => (
                    <li key={entry.id}>
                      {/* ページ内の行き先は Link で張る (素の a だとスクロールが打ち消される)。 */}
                      <Link to={`#${entry.id}`} className="about-toc-link press-control">
                        {entry.title}
                      </Link>
                    </li>
                  ))}
                </ol>
              </nav>
            ) : undefined
          }
        >
          {/* 基本データが無ければ何も渡さない (`undefined`)。渡すと表の欄の罫だけが残る。 */}
          {lede.infobox === null ? undefined : prose(lede.infobox)}
        </ProfileMasthead>

        {sections.map((section) => {
          const kind = SECTION_KINDS[section.title] ?? "prose";
          return (
            <section
              key={section.id}
              id={section.id}
              className={`about-section about-section-${kind}`}
            >
              {section.title.length > 0 && <SectionHead title={section.title} />}

              {kind === "faq" ? (
                <Faq nodes={section.children} render={prose} />
              ) : kind === "book" ? (
                <div className="about-book">{prose(rootOf(section.children))}</div>
              ) : (
                <SplitProse
                  label={section.title}
                  stops={stopsOf(headings, section.id)}
                  body={
                    <div className="about-flow">
                      {splitCards(section.children).map((block) =>
                        block.kind === "cards" ? (
                          <PageCards key={block.id} cards={block.cards} lang={profile.language} />
                        ) : (
                          <Fragment key={block.id}>
                            {prose(rootOf(block.nodes), "sheet-prose")}
                          </Fragment>
                        ),
                      )}
                    </div>
                  }
                />
              )}
            </section>
          );
        })}

        {/* 脚注の一覧。本文のどの塊の脚注も、ここに通しの番号で 1 回だけ並ぶ。 */}
        {footnoteList !== null && (
          <section className="about-section about-footnotes">
            <MdastRenderer
              node={footnoteList}
              linkCards={linkCards}
              siteOrigin={origin}
              lang={profile.language}
              className="sheet-prose"
              footnoteNumbers={footnotes.numbers}
              footnotePart="list"
            />
          </section>
        )}

        {seeAlso.length > 0 && (
          <section id={SEE_ALSO_SECTION_ID} className="about-section about-see-also">
            <SectionHead name="See also" title={t("about.seeAlsoTitle")} />
            <PageCards cards={seeAlso} lang={profile.language} />
          </section>
        )}
      </div>

      <PageFoot />
    </>
  );
}

/** 別のページへの札の並び。題と、右端に矢印。本文の中と関連項目が使う。 */
function PageCards({
  cards,
  lang,
}: {
  readonly cards: readonly PageCard[];
  readonly lang: string;
}): React.JSX.Element {
  return (
    <ul className="about-page-cards" lang={lang}>
      {cards.map((card) => (
        <li key={card.to}>
          <Link to={card.to} className="sheet-card sheet-card-press about-page-card press-control">
            <span className="about-page-card-title">{card.title}</span>
            <span className="sheet-go" aria-hidden="true">
              <HiArrowRight />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface Stop {
  readonly id: string;
  readonly title: string;
}

/** 節 (h2) の下にある小見出し (h3) を、出る順に拾う。次の節が始まったらそこで止める。 */
function stopsOf(headings: readonly TocHeading[], sectionId: string): readonly Stop[] {
  const start = headings.findIndex((heading) => heading.level === 2 && heading.id === sectionId);
  if (start === -1) return [];
  const rest = headings.slice(start + 1);
  const end = rest.findIndex((heading) => heading.level === 2);
  return (end === -1 ? rest : rest.slice(0, end)).map((heading) => ({
    id: heading.id,
    title: heading.text,
  }));
}

/** 見出しがこの高さより上に来たら「読んでいる」と見なす (ヘッダーの帯と少しの余白)。 */
const STOP_LINE_PX = 120;

/**
 * いま読んでいる小見出しの id。画面の上端を越えた最後の小見出しを返す。どれも越えて
 * いなければ (節に入る前) null。JavaScript が動かなければ null のままで、道しるべは
 * ただの一覧として出る。
 */
function useCurrentStop(stops: readonly Stop[]): string | null {
  const [current, setCurrent] = useState<string | null>(null);
  // 並びは描くたびに作り直されるので、中身 (id の列) で見張る。
  const key = stops.map((stop) => stop.id).join("\n");

  useEffect(() => {
    const ids = key.length === 0 ? [] : key.split("\n");
    const measure = (): void => {
      const passed = ids.filter((id) => {
        const heading = document.getElementById(id);
        return heading !== null && heading.getBoundingClientRect().top <= STOP_LINE_PX;
      });
      setCurrent(passed.at(-1) ?? null);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.removeEventListener("scroll", measure);
    };
  }, [key]);

  return current;
}

/**
 * 読み物の節。広い画面では、本文の右に小見出しの道しるべを立てる。本文は読む幅で止まるので、
 * 右が空く。長い節 (来歴) では、いま全体のどのあたりを読んでいるかの手がかりにもなる。
 *
 * 道しるべは画面に付いてくる (sticky)。小見出しが 2 つ未満なら立てない (行き先が 1 つの
 * 案内は要らない)。狭い画面では出さない (頭の目次がある)。
 */
function SplitProse({
  label,
  stops,
  body,
}: {
  readonly label: string;
  readonly stops: readonly Stop[];
  readonly body: React.JSX.Element;
}): React.JSX.Element {
  const current = useCurrentStop(stops);
  if (stops.length < 2) return body;
  return (
    <div className="about-split">
      {body}
      <nav className="about-rail sheet-card" aria-label={label}>
        <span className="about-rail-label">{label}</span>
        <ol className="about-rail-list">
          {stops.map((stop) => (
            <li key={stop.id}>
              <Link
                to={`#${stop.id}`}
                className="about-rail-link press-control"
                aria-current={stop.id === current ? "location" : undefined}
              >
                {stop.title}
              </Link>
            </li>
          ))}
        </ol>
      </nav>
    </div>
  );
}

/**
 * 断り書きの中身。引用の器 (アラートの枠と「ノート」の見出し) は使わず、中の文だけを出す。
 * 枠はページの側 (断り書きの札) が持つ。
 */
function Blockquoted({
  node,
  render,
}: {
  readonly node: Root;
  readonly render: (node: Root, className?: string) => React.JSX.Element;
}): React.JSX.Element {
  const inner = node.children.flatMap((child): RootContent[] =>
    child.type === "blockquote" ? child.children : [child],
  );
  return render(rootOf(inner), "about-notice-body");
}

/**
 * よくある質問。問いを押すと答えが開く。器は `<details>` で、JavaScript が無くても開く。
 * 答えは畳まれていても HTML に在る (検索エンジンにも読み上げにも届く)。
 */
function Faq({
  nodes,
  render,
}: {
  readonly nodes: readonly RootContent[];
  readonly render: (node: Root, className?: string) => React.JSX.Element;
}): React.JSX.Element {
  const { intro, items } = splitFaq(nodes);
  return (
    <div className="about-faq">
      {intro.length > 0 && render(rootOf(intro), "sheet-prose")}
      {items.map((item) => (
        <details key={item.question} className="about-faq-item sheet-card">
          <summary className="about-faq-question press-control">
            <span className="about-faq-mark" aria-hidden="true">
              Q
            </span>
            <h3 className="about-faq-text">{item.question}</h3>
          </summary>
          <div className="about-faq-answer">{render(rootOf(item.answer))}</div>
        </details>
      ))}
    </div>
  );
}
