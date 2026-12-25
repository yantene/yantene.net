import type { CachedAsset } from "~/backend/domain/shared";

/**
 * 下層ページ (`/about/<slug>`) 1 枚の写し。題・説明・本文を 1 つにまとめて持つ。
 *
 * **3 つを別々に置かない。** 題だけ新しく本文が前のまま、という姿が表に出る余地を
 * 作らないため (1 枚ぶんの書き込みが 1 回で済む)。
 */
export interface CachedProfilePage {
  /** ページの題。h1 と `<title>` に出る。 */
  readonly title: string;
  /** 説明文 (`<meta name="description">`)。書いていなければ持たない。 */
  readonly description?: string;
  /** パース済み MDAST (JSON 化可能なオブジェクト)。 */
  readonly mdast: unknown;
}

/**
 * プロフィールの長い自己紹介 (原文 Markdown・パース済み MDAST) と顔写真のキャッシュ。
 *
 * 記事と同じ置き方だが、プロフィールは 1 つしかないのでスラグを取らない。通常リクエストは
 * このキャッシュから配信し、コンテンツリポジトリには触らない。
 */
export interface IProfileContentCache {
  /** 原文の Markdown (フロントマターを含む、書かれたそのまま) を保存する。 */
  putSource(markdown: string): Promise<void>;
  /** 原文の Markdown を取得する。無ければ undefined。 */
  getSource(): Promise<string | undefined>;

  /** パース済み MDAST (JSON 化可能なオブジェクト) を保存する。 */
  putMdast(mdast: unknown): Promise<void>;
  /** パース済み MDAST を取得する。無ければ undefined (unknown に含まれる)。 */
  getMdast(): Promise<unknown>;

  /** アセットを保存する (path は `profile/` 以下の相対パス)。 */
  putAsset(path: string, asset: CachedAsset): Promise<void>;
  /** アセットを取得する。無ければ undefined。 */
  getAsset(path: string): Promise<CachedAsset | undefined>;

  /**
   * アセットのうち `keep` に無いものを消す。
   *
   * **原文と MDAST は消さない。** 消してから書き直す形にすると、途中で落ちたときに
   * プロフィールが消えたまま残る (記事と同じ #310 の決め)。
   */
  pruneAssets(keep: ReadonlySet<string>): Promise<void>;

  /** 下層ページを保存する (slug は `profile/<slug>.md` の `<slug>`)。 */
  putPage(slug: string, page: CachedProfilePage): Promise<void>;
  /** 下層ページを取得する。無ければ undefined。 */
  getPage(slug: string): Promise<CachedProfilePage | undefined>;
  /** 保存されている下層ページの slug。符号単位の昇順。 */
  listPageSlugs(): Promise<readonly string[]>;
  /** 下層ページのうち `keep` に無いものを消す。 */
  prunePages(keep: ReadonlySet<string>): Promise<void>;

  /** プロフィールのキャッシュ (原文・MDAST・全アセット・下層ページ) を削除する。 */
  deleteProfile(): Promise<void>;
}
