import type { Article } from "~/backend/domain/article";
import type { ReactionsByArticleId } from "~/backend/handlers/article-view";
import { D1ContentReactionQueryRepository } from "~/backend/infra/d1/repositories";

/** 一覧に並べる記事のリアクションを、1 回の問い合わせでまとめて引く。 */
export async function loadListedReactions(
  d1: D1Database,
  articles: readonly Article[],
): Promise<ReactionsByArticleId> {
  return new D1ContentReactionQueryRepository(d1).listByContents(
    "article",
    articles.map(({ id }) => id),
  );
}
