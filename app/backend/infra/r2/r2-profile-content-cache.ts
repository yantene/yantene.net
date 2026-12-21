import type { CachedProfilePage, IProfileContentCache } from "~/backend/domain/profile";
import type { CachedAsset } from "~/backend/domain/shared";

const JSON_CONTENT_TYPE = "application/json";
const MARKDOWN_CONTENT_TYPE = "text/markdown; charset=utf-8";
const DEFAULT_ASSET_CONTENT_TYPE = "application/octet-stream";

/** プロフィールの写しをまとめる接頭辞。記事は `articles/<slug>/` の下に置く。 */
const CONTENT_KEY_PREFIX = "profile/";

/** 下層ページの写しの置き場。`profile/pages/<slug>.json`。 */
const PAGE_KEY_PREFIX = `${CONTENT_KEY_PREFIX}pages/`;
const PAGE_KEY_SUFFIX = ".json";

/**
 * 保存されている写しを下層ページとして読む。
 *
 * 書いたのは同期なので、形が違えば壊れている。**それらしい値で埋めずに落とす**
 * (題の無いページを黙って出さない)。
 */
function toCachedPage(value: unknown, slug: string): CachedProfilePage {
  if (typeof value !== "object" || value === null) {
    throw new Error(`stored profile page is unreadable: ${slug}`);
  }
  const { title, description, mdast } = value as Record<string, unknown>;
  if (typeof title !== "string" || mdast === undefined) {
    throw new Error(`stored profile page is unreadable: ${slug}`);
  }
  return { title, ...(typeof description === "string" ? { description } : {}), mdast };
}

/**
 * R2 をバックエンドにした {@link IProfileContentCache} 実装。
 *
 * プロフィールは 1 つしかないので、記事と違ってスラグの段が要らない。キーは
 * `profile/` 配下にまとめ、削除はプレフィックス列挙で一括で行う。
 */
export class R2ProfileContentCache implements IProfileContentCache {
  constructor(private readonly bucket: R2Bucket) {}

  private get sourceKey(): string {
    return `${CONTENT_KEY_PREFIX}source.md`;
  }

  private get mdastKey(): string {
    return `${CONTENT_KEY_PREFIX}mdast.json`;
  }

  private assetKey(path: string): string {
    return `${CONTENT_KEY_PREFIX}assets/${path}`;
  }

  /**
   * 下層ページの写し。アセット (`assets/`) とは別の前置に置く。
   *
   * **アセット API から引けない場所に置く。** あちらが読むのは `assets/` の下だけなので、
   * ここに置いたものは生では配られない。
   */
  private pageKey(slug: string): string {
    return `${PAGE_KEY_PREFIX}${slug}${PAGE_KEY_SUFFIX}`;
  }

  async putSource(markdown: string): Promise<void> {
    await this.bucket.put(this.sourceKey, markdown, {
      httpMetadata: { contentType: MARKDOWN_CONTENT_TYPE },
    });
  }

  async getSource(): Promise<string | undefined> {
    const object = await this.bucket.get(this.sourceKey);
    if (object === null) return undefined;
    return object.text();
  }

  async putMdast(mdast: unknown): Promise<void> {
    await this.bucket.put(this.mdastKey, JSON.stringify(mdast), {
      httpMetadata: { contentType: JSON_CONTENT_TYPE },
    });
  }

  async getMdast(): Promise<unknown> {
    const object = await this.bucket.get(this.mdastKey);
    if (object === null) return undefined;
    return JSON.parse(await object.text());
  }

  async putAsset(path: string, asset: CachedAsset): Promise<void> {
    await this.bucket.put(this.assetKey(path), asset.bytes, {
      httpMetadata: { contentType: asset.contentType },
    });
  }

  async getAsset(path: string): Promise<CachedAsset | undefined> {
    const object = await this.bucket.get(this.assetKey(path));
    if (object === null) return undefined;
    return {
      bytes: new Uint8Array(await object.arrayBuffer()),
      contentType: object.httpMetadata?.contentType ?? DEFAULT_ASSET_CONTENT_TYPE,
    };
  }

  async putPage(slug: string, page: CachedProfilePage): Promise<void> {
    await this.bucket.put(this.pageKey(slug), JSON.stringify(page), {
      httpMetadata: { contentType: JSON_CONTENT_TYPE },
    });
  }

  async getPage(slug: string): Promise<CachedProfilePage | undefined> {
    const object = await this.bucket.get(this.pageKey(slug));
    if (object === null) return undefined;
    return toCachedPage(JSON.parse(await object.text()), slug);
  }

  async listPageSlugs(): Promise<readonly string[]> {
    const slugs: string[] = [];
    let cursor: string | undefined;
    do {
      const listing = await this.bucket.list({ prefix: PAGE_KEY_PREFIX, cursor });
      slugs.push(
        ...listing.objects
          .map((object) => object.key.slice(PAGE_KEY_PREFIX.length))
          .filter((name) => name.endsWith(PAGE_KEY_SUFFIX))
          .map((name) => name.slice(0, -PAGE_KEY_SUFFIX.length)),
      );
      cursor = listing.truncated ? listing.cursor : undefined;
    } while (cursor !== undefined);
    // R2 が返すのはキー (`<slug>.json`) の順。`-` は `.` より前なので、そのままだと
    // `desk-setup` が `desk` より先に来る。slug の順 (符号単位) に並べ直す。
    return slugs.toSorted();
  }

  async prunePages(keep: ReadonlySet<string>): Promise<void> {
    await this.deleteUnder(
      PAGE_KEY_PREFIX,
      new Set([...keep].map((slug) => `${slug}${PAGE_KEY_SUFFIX}`)),
    );
  }

  /** 行き場を失ったアセットの写しを片付ける。`keep` に無い名前だけを消す。 */
  async pruneAssets(keep: ReadonlySet<string>): Promise<void> {
    await this.deleteUnder(this.assetKey(""), keep);
  }

  async deleteProfile(): Promise<void> {
    await this.deleteUnder(CONTENT_KEY_PREFIX);
  }

  /**
   * その前置の下を消す。`keep` に前置を落とした名前があるものは残す。
   *
   * 列挙は頁に分かれて返るので cursor を辿る。**残したものは次の頁でも列挙されない**
   * (cursor は列挙の位置であって、消した件数ではない) ので、辿り方は消す・残すに
   * よらず同じでよい。
   */
  private async deleteUnder(prefix: string, keep: ReadonlySet<string> = new Set()): Promise<void> {
    let cursor: string | undefined;
    do {
      const listing = await this.bucket.list({ prefix, cursor });
      const stale = listing.objects
        .map((object) => object.key.slice(prefix.length))
        .filter((name) => !keep.has(name));
      if (stale.length > 0) await this.bucket.delete(stale.map((name) => `${prefix}${name}`));
      cursor = listing.truncated ? listing.cursor : undefined;
    } while (cursor !== undefined);
  }
}
