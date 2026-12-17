import { useTranslation } from "react-i18next";
import { HiArrowTopRightOnSquare } from "react-icons/hi2";
import { Link } from "react-router";
import type { PublicWork } from "~/backend/handlers/works/work-view";
import type { WorksPageEntry } from "~/backend/handlers/works/pages.handler";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import { MdastRenderer } from "~/frontend/components/mdast/mdast-renderer";
import { displayUrl } from "./display-url";

interface WorkShowcaseProps {
  readonly entries: readonly WorksPageEntry[];
  readonly linkCards: LinkCardMap;
  readonly siteOrigin: string;
}

/** 在り処のホスト名だけを取り出す (表紙の隅に添える)。読めなければ null。 */
function hostOf(url: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

/** 名前の見出し。在り処があれば、押すとその作品そのものへ行き、当たりは札いっぱいに広がる。 */
function WorkName({ work }: { readonly work: PublicWork }): React.JSX.Element {
  return (
    <h2 lang={work.language} className="work-showcase-name">
      {work.url === null ? (
        work.name
      ) : (
        <a href={work.url} className="work-showcase-link">
          {work.name}
        </a>
      )}
    </h2>
  );
}

/**
 * 作品の表紙。スクリーンショットの 1 枚目があればそれを出し、名前は説明の頭に置く。
 *
 * **絵が無ければ、板そのものが名前の見出しになる。** 紺の方眼 (図面の紙の目) に名前を
 * 等幅で組み、隅に在り処のホスト名を添える。灰色の空き枠を並べると絵の入れ忘れに
 * 見えるため。名前を板と説明の両方に出すと 2 度並ぶので、どちらか一方にだけ置く。
 *
 */
function WorkCover({ work }: { readonly work: PublicWork }): React.JSX.Element {
  const [shot] = work.screenshots;
  if (shot === undefined) {
    const host = hostOf(work.url);
    return (
      <div className="work-showcase-cover work-showcase-blueprint">
        {host !== null && (
          <span className="work-showcase-host" aria-hidden="true">
            {host}
          </span>
        )}
        <WorkName work={work} />
      </div>
    );
  }

  return (
    <span className="sheet-window work-showcase-cover">
      <img
        src={shot.src}
        alt={shot.alt}
        width={shot.width ?? undefined}
        height={shot.height ?? undefined}
        decoding="async"
        className="work-showcase-shot"
      />
    </span>
  );
}

/** この作品について書いた記事。題だけを並べる。1 本も無ければ何も出さない。 */
function WorkArticles({ entry }: { readonly entry: WorksPageEntry }): React.JSX.Element | null {
  const { t } = useTranslation();
  if (entry.articles.length === 0) return null;

  return (
    <div className="work-showcase-articles">
      <p className="work-showcase-articles-name">{t("works.relatedArticles")}</p>
      <ul>
        {entry.articles.map((article) => (
          <li key={article.slug}>
            <Link to={`/articles/${article.slug}`} lang={article.language}>
              {article.title}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * `/works` の並び。2 列に並べ、`featured` の作品だけを全幅の横長の札にする。
 * 作品ごとのページは持たないので (ADR 0056)、札に紹介文 (本文) と書いた記事まで載せる。
 *
 * 並びの順は書き手の `position`。**札の全体が作品そのもの (外の在り処) へ向かう。**
 * 押し場所は名前のリンクで、当たりを札いっぱいに広げてある。紹介文・記事・在り処の
 * ボタンは札の面の上に載せてあるので、その中のリンクはそれぞれの行き先へ行く。
 *
 * 各札は slug を `id` に持つ。かつての `/works/<slug>` はここの `#<slug>` へ送られる。
 */
export function WorkShowcase({
  entries,
  linkCards,
  siteOrigin,
}: WorkShowcaseProps): React.JSX.Element {
  return (
    <ul className="work-showcase">
      {entries.map((entry) => {
        const { work } = entry;
        return (
          <li
            key={work.slug}
            id={work.slug}
            className={`work-showcase-item${work.featured ? " work-showcase-featured" : ""}`}
          >
            <WorkCover work={work} />
            <div className="work-showcase-body">
              {work.screenshots.length > 0 && <WorkName work={work} />}
              <p lang={work.language} className="work-showcase-summary">
                {work.summary}
              </p>
              <MdastRenderer
                node={entry.description}
                linkCards={linkCards}
                siteOrigin={siteOrigin}
                lang={work.language}
                className="sheet-prose work-showcase-description"
              />
              {work.stack.length > 0 && (
                <ul className="work-showcase-stack">
                  {work.stack.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              )}
              <WorkArticles entry={entry} />
              {work.url !== null && (
                <a href={work.url} className="work-showcase-url sheet-pill press-control">
                  <span aria-hidden="true">
                    <HiArrowTopRightOnSquare />
                  </span>
                  {displayUrl(work.url)}
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
