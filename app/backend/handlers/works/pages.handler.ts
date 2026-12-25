import type { PublicWork } from "./work-view";
import type { Work } from "~/backend/domain/work";
import type { PublicArticle } from "~/backend/handlers/article-view";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import type { Root } from "mdast";
import { toPublicWork } from "./work-view";
import { toPublicArticle } from "~/backend/handlers/article-view";
import { loadLinkCards } from "~/backend/handlers/link-cards/load-link-cards";
import { collectionPageJsonLd } from "~/backend/handlers/json-ld";
import { D1ArticleQueryRepository, D1WorkQueryRepository } from "~/backend/infra/d1/repositories";
import { R2WorkContentCache } from "~/backend/infra/r2/r2-work-content-cache";

/** `/works` に並ぶ作品 1 件。一覧の札に、詳しい説明と関連記事まで載せる。 */
export interface WorksPageEntry {
  readonly work: PublicWork;
  /** 詳しい説明 (本文)。 */
  readonly description: Root;
  /**
   * この作品について書いた記事。書き手が並べた順。
   *
   * **読み手に見える記事だけ。** 下書き・限定公開・取り下げ・まだ無い記事は黙って外れる。
   */
  readonly articles: readonly PublicArticle[];
}

export interface WorksPageData {
  /** 並び順 (`position` の小さい順)。まだ同期されていなければ空。 */
  readonly entries: readonly WorksPageEntry[];
  /** 説明に貼られたむき出しの URL のカード (全作品ぶん)。 */
  readonly linkCards: LinkCardMap;
  /** `/works` の構造化データ (`CollectionPage`。ADR 0048)。作品が無いあいだも出す。 */
  readonly jsonLd: Record<string, unknown>;
}

/**
 * 作品の一覧を引く。`/works` と `/about` が使う。
 *
 * **切らずに全件返す。** 作品は書き手が手で選んで置くもので、数十件に育つ前提が無い
 * (ADR 0042)。`/about` の側で「代表の N 件」に切らないのも同じ理由で、切るなら順位の
 * 定義が要るが、`position` が既にその役を果たしている。
 */
export async function loadWorks(env: Env): Promise<readonly PublicWork[]> {
  const works = await new D1WorkQueryRepository(env.D1).list();
  return works.map(toPublicWork);
}

/**
 * `/works` のデータを揃える (Composition Root)。
 *
 * 作品ごとのページは持たない (ADR 0056)。詳しい説明と関連記事もこの一覧に載せるので、
 * 作品ごとに R2 の MDAST と記事を引く。作品は手で置く数件なので、全件を並行に読む。
 *
 * D1 に在るのに R2 の MDAST が無い作品は、キャッシュの不整合として throw する
 * (fail-loud)。説明の欠けた札を黙って出すより、不整合を表面化させる。
 */
export async function loadWorksPage(env: Env, origin: string): Promise<WorksPageData> {
  const works = await new D1WorkQueryRepository(env.D1).list();
  const cache = new R2WorkContentCache(env.R2);

  const entries = await Promise.all(
    works.map(async (work): Promise<WorksPageEntry> => {
      const [mdast, articles] = await Promise.all([
        cache.getMdast(work.slug),
        loadArticlesAbout(env, work),
      ]);
      if (mdast === undefined) {
        throw new Error(`MDAST cache is missing for an indexed work: ${work.slug.toString()}`);
      }
      return { work: toPublicWork(work), description: mdast as Root, articles };
    }),
  );

  const cardsPerWork = await Promise.all(
    entries.map((entry) => loadLinkCards(env, entry.description)),
  );

  return {
    entries,
    linkCards: Object.fromEntries(cardsPerWork.flatMap((cards) => Object.entries(cards))),
    jsonLd: collectionPageJsonLd(origin, "/works"),
  };
}

/**
 * 作品について書いた記事を、読み手に見せてよいものだけ引く。
 *
 * **描画のたびに引き直す。** 同期のときに解決して覚えておくと、あとで記事を下書きに
 * 戻したときに一覧から漏れる。
 *
 * ⚠️ **管理者でも `forReaders`。** ここは slug で 1 本引く経路ではなく記事を並べる
 * 経路なので、ログインしていても読み手と同じものを出す (ADR 0040)。引くのは
 * `findBySlugs` で、通すのは `published` だけ。**`findBySlug` を回さないこと**
 * (あちらは URL を直に打った読み手のための口で、限定公開の記事も通す)。
 *
 * 並びは書き手が決めた順に直す (`findBySlugs` は順を保証しない)。
 */
async function loadArticlesAbout(env: Env, work: Work): Promise<readonly PublicArticle[]> {
  const slugs = work.articleSlugs.map((slug) => slug.toString());
  if (slugs.length === 0) return [];

  const found = await D1ArticleQueryRepository.forReaders(env.D1).findBySlugs(slugs);
  const bySlug = new Map(found.map((article) => [article.slug.toString(), article]));
  return slugs.flatMap((slug) => {
    const article = bySlug.get(slug);
    return article === undefined ? [] : [toPublicArticle(article)];
  });
}
