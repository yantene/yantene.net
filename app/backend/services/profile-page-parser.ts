import type { Root } from "mdast";
import { MathSyntaxError } from "./latex-to-mathml";
import { parseMarkdownBody } from "./markdown-body";
import { optionalString, ProfileContentError, requireString } from "./profile-content-parser";

/** プロフィールの下層ページ (`profile/<slug>.md`) を読んだもの。 */
export interface ParsedProfilePage {
  /** ページの題。 */
  readonly title: string;
  /** 説明文。書いていなければ持たない。 */
  readonly description?: string;
  /** フロントマターを除いた本文の MDAST。 */
  readonly mdast: Root;
}

/** フロントマターに書ける欄。これ以外は書き損じとして弾く。 */
const KNOWN_FIELDS: ReadonlySet<string> = new Set(["title", "description"]);

/**
 * 下層ページの Markdown を解析する。
 *
 * 読めない値は {@link ProfileContentError} に包んで送出する (プロフィール本体と同じ型。
 * 同期はどちらもプロフィールごとスキップして前の姿を残す)。
 *
 * **知らない欄は弾く。** 欄は題と説明の 2 つだけなので、それ以外は書き損じか、まだ
 * 読めない欄。黙って捨てると `descripton` が「説明の無いページ」として静かに通る。
 */
export function parseProfilePageContent(markdown: string): ParsedProfilePage {
  let parsed;
  try {
    parsed = parseMarkdownBody(markdown);
  } catch (error) {
    if (error instanceof MathSyntaxError) throw new ProfileContentError(error.message);
    throw error;
  }

  const { frontmatter } = parsed;
  const unknown = Object.keys(frontmatter).filter((field) => !KNOWN_FIELDS.has(field));
  if (unknown.length > 0) {
    throw new ProfileContentError(`frontmatter has unknown fields: ${unknown.join(", ")}`);
  }

  const description = optionalString(frontmatter.description, "description");
  return {
    title: requireString(frontmatter.title, "title"),
    ...(description === undefined ? {} : { description }),
    mdast: parsed.mdast,
  };
}
