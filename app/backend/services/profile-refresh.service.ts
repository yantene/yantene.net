import type { ParsedProfileContent } from "./profile-content-parser";
import type { ParsedProfilePage } from "./profile-page-parser";
import type { ImageDimensions } from "./image-dimensions";
import type { ContentEntry, IContentStore } from "~/backend/domain/content";
import type {
  IProfileCommandRepository,
  IProfileContentCache,
  IProfileQueryRepository,
  Profile as ProfileEntity,
} from "~/backend/domain/profile";
import type { IUnpersisted } from "~/backend/domain/shared";
import { contentTypeForPath } from "./asset-content-type";
import { isSyncedAssetPath } from "./content-asset-path";
import { computeContentHash } from "./content-hash";
import { readImageDimensions } from "./image-dimensions";
import { definitionUrlsOf, withAssetUrls, withImageDimensions } from "./mdast-assets";
import { resolveProfileAssetUrl } from "./profile-asset-url";
import {
  parseProfileContent,
  ProfileContentError,
  ProfilePageContentError,
} from "./profile-content-parser";
import { parseProfilePageContent } from "./profile-page-parser";
import { InvalidProfilePageSlugError, Profile, ProfilePageSlug } from "~/backend/domain/profile";
import { collectBareLinkUrls } from "~/lib/link-card/bare-link";

/** コンテンツリポジトリの中でプロフィールが置かれる場所。`profile.md` と `profile/<asset>`。 */
const SOURCE_PATH = "profile.md";
const ASSET_PREFIX = "profile/";
/** 下層ページの拡張子。`profile/<slug>.md` が `/about/<slug>` になる。 */
const PAGE_EXTENSION = ".md";

/** プロフィールの同期結果。 */
export interface ProfileSyncResult {
  /** 書き直したか。変更が無くて読まなかったときは false。 */
  readonly synced: boolean;
  /** 掃除したか (`profile.md` がコンテンツリポジトリから消えていたとき)。 */
  readonly deleted: boolean;
  /** 読めなくてスキップした理由。読めたときは空。 */
  readonly skipped: { path: string; reason: string }[];
  /** 長い自己紹介と下層ページが参照しているカード化対象の URL (重複なし)。 */
  readonly linkedUrls: string[];
}

export interface ProfileRefreshOptions {
  /** ハッシュが一致していても読み直す。実装側の変更を既存のプロフィールに反映するとき。 */
  readonly force?: boolean;
}

interface ProfileGroup {
  readonly assets: readonly ContentEntry[];
  /** 下層ページの原文 (`profile/<slug>.md`)。アセットには数えない。 */
  readonly pages: readonly ContentEntry[];
  readonly contentHash: string;
}

/** 読み終えた下層ページ 1 枚。 */
interface ReadProfilePage {
  readonly slug: ProfilePageSlug;
  readonly parsed: ParsedProfilePage;
}

/**
 * コンテンツリポジトリ → D1 + R2 のプロフィール同期サービス。
 *
 * 形は記事の同期と同じ。`profile.md` + `profile/` の合成ハッシュで変更を検出し、
 * 変わっていれば読み直して MDAST と原文とアセットを R2 に、メタデータを D1 に書く。
 * `profile.md` が消えていれば D1 と R2 から掃除する。
 *
 * **`profile/<slug>.md` は下層ページ (`/about/<slug>`) として読む。** 題・説明・本文を
 * 1 つの写しにして R2 に置き、アセットには数えない (アセット API から原文が生で配られる
 * のを防ぐ)。変更検出は同じ合成ハッシュが持つので、下層ページを 1 枚直しただけでも
 * プロフィールごと読み直す。読めない下層ページが 1 枚でもあれば、プロフィールごと
 * スキップして前の姿を残す。
 *
 * **「`profile.md` が無い」は事故ではない** (まだ書いていないだけかもしれない) ので、
 * 記事のような件数のガードは持たない。代わりに**ツリーが丸ごと空のときだけ**掃除を拒む。
 * 記事の同期にも同じガードがあるが、あちらは D1 に記事が 1 件も入っていない環境では
 * 発火しないので、こちらを頼りにはできない。
 *
 * コンテンツ不正 (フロントマターが読めない等) はスキップして結果に記録し、**前回
 * 同期した内容を残す**。infra 障害 (コンテンツリポジトリ / R2 / D1) は握りつぶさず throw する
 * (fail-loud)。
 */
export class ProfileRefreshService {
  constructor(
    private readonly content: IContentStore,
    private readonly command: IProfileCommandRepository,
    private readonly query: IProfileQueryRepository,
    private readonly cache: IProfileContentCache,
  ) {}

  async refresh(options: ProfileRefreshOptions = {}): Promise<ProfileSyncResult> {
    const tree = await this.content.listTree();
    const group = groupProfile(tree);
    const stored = await this.query.findSourceHash();

    if (group === undefined) {
      if (stored === undefined) return idle();
      // 空のツリーを「消してよい」の合図として受け取らない。ブランチの取り違えや
      // コンテンツリポジトリ側の事故で何も無い応答が返ると、掃除の経路がそのまま削除になる。
      // 記事の同期の同じガードは D1 に記事が 1 件も入っていない環境では発火しないので、
      // ここでも独立に見る (`profile.md` だけを消したときはツリーに他の中身が在るので通る)。
      if (tree.length === 0) {
        throw new Error("refusing to delete the profile: the content tree is empty");
      }
      // コンテンツリポジトリから消えたら D1 と R2 から掃除する。記事と違って閲覧数のような
      // こちらにしか無いものを持たないので、消しても取り返しがつかないものは無い。
      await this.command.delete();
      await this.cache.deleteProfile();
      return { synced: false, deleted: true, skipped: [], linkedUrls: [] };
    }

    if (options.force !== true && stored === group.contentHash) return idle();

    try {
      return {
        synced: true,
        deleted: false,
        skipped: [],
        linkedUrls: [...(await this.sync(group))],
      };
    } catch (error) {
      if (error instanceof ProfileContentError) {
        // 読めなかったプロフィールは掃除の対象にしない。誤字 1 つで、出ている
        // プロフィールと記事末尾の筆者紹介が消える。
        return {
          synced: false,
          deleted: false,
          skipped: [{ path: pathOf(error), reason: error.message }],
          linkedUrls: [],
        };
      }
      throw error;
    }
  }

  /**
   * プロフィールを同期する。まず読み取り・検証を済ませ、成功したら R2 へ書き、
   * 行き場を失ったアセットを片付け、最後に D1 を更新する。
   *
   * **D1 の upsert を最後に置くのが肝。** contentHash が入った時点で「同期済み」に
   * なり、次の refresh は読まずに飛ばす。だから upsert より前に済ませておかないものは、
   * 失敗しても二度と直らない (記事と同じ決め)。
   */
  private async sync(group: ProfileGroup): Promise<readonly string[]> {
    const bytes = await this.content.readFile(SOURCE_PATH);
    if (bytes === undefined) {
      // ツリーには在るのに読めない = infra 障害。fail-loud で送出。
      throw new Error(`source file could not be read: ${SOURCE_PATH}`);
    }
    const markdown = new TextDecoder().decode(bytes);
    const parsed = parseProfileContent(markdown);
    // 書き始める前に検証を終える。途中で引き返すと、R2 だけが新しい姿になる。
    const profile = buildProfile(group, parsed);
    const pages = await this.readPages(group);

    // アセットを先に処理して寸法を得てから MDAST に埋める (レイアウトシフト対策)。
    const dimensions = await this.cacheAssets(group);
    const linked = withAssetUrls(parsed.mdast, resolveProfileAssetUrl);
    const sized = withImageDimensions(linked, dimensions, definitionUrlsOf(linked));

    const sizedPages = pages.map((page) => {
      const linkedPage = withAssetUrls(page.parsed.mdast, resolveProfileAssetUrl);
      return {
        ...page,
        mdast: withImageDimensions(linkedPage, dimensions, definitionUrlsOf(linkedPage)),
      };
    });

    await this.cache.putMdast(sized);
    await this.cache.putSource(markdown);
    for (const page of sizedPages) {
      await this.cache.putPage(page.slug.toString(), {
        title: page.parsed.title,
        ...(page.parsed.description === undefined ? {} : { description: page.parsed.description }),
        mdast: page.mdast,
      });
    }
    await this.cache.pruneAssets(assetPathsOf(group));
    await this.cache.prunePages(new Set(pages.map((page) => page.slug.toString())));
    await this.command.upsert(profile, parsed.history);

    return [
      ...collectBareLinkUrls(sized),
      ...sizedPages.flatMap((page) => [...collectBareLinkUrls(page.mdast)]),
    ];
  }

  /**
   * 下層ページをすべて読んで解析する。**何も書き込まない。**
   *
   * 1 枚でも読めなければ、どのファイルかを添えて {@link ProfilePageContentError} を送出する。
   * 読めた分だけを出すと、書き手には直したつもりの誤りが残り、画面からはページが 1 枚
   * 黙って消える。
   */
  private async readPages(group: ProfileGroup): Promise<readonly ReadProfilePage[]> {
    const pages: ReadProfilePage[] = [];
    for (const entry of group.pages) {
      const slug = pageSlugOf(entry.path);
      const bytes = await this.content.readFile(entry.path);
      if (bytes === undefined) {
        // ツリーには在るのに読めない = infra 障害。fail-loud で送出。
        throw new Error(`source file could not be read: ${entry.path}`);
      }
      pages.push({ slug, parsed: parsePage(entry.path, new TextDecoder().decode(bytes)) });
    }
    return pages;
  }

  /**
   * アセットを R2 に書き込みつつ、画像の寸法を集めて返す。
   * 読めなかった・寸法を判別できなかったものは表に載せない。
   */
  private async cacheAssets(group: ProfileGroup): Promise<ReadonlyMap<string, ImageDimensions>> {
    const dimensions = new Map<string, ImageDimensions>();
    for (const asset of group.assets) {
      const bytes = await this.content.readFile(asset.path);
      if (bytes === undefined) continue;
      const relPath = asset.path.slice(ASSET_PREFIX.length);
      await this.cache.putAsset(relPath, { bytes, contentType: contentTypeForPath(relPath) });
      const size = readImageDimensions(bytes);
      // キーは解決後の URL。本文の側も同じ解決を通るので、符号化の揺れを気にせず
      // 突き合わせられる (#297)。
      if (size !== undefined) dimensions.set(resolveProfileAssetUrl(`./${relPath}`), size);
    }
    return dimensions;
  }
}

function idle(): ProfileSyncResult {
  return { synced: false, deleted: false, skipped: [], linkedUrls: [] };
}

/** 読めなかったファイルのパス。下層ページならそのファイル、それ以外は `profile.md`。 */
function pathOf(error: ProfileContentError): string {
  return error instanceof ProfilePageContentError ? error.path : SOURCE_PATH;
}

/**
 * `profile.md` と、その脇の `profile/` 配下をまとめる。無ければ undefined。
 *
 * `profile/` の直下の `.md` は下層ページ、それ以外はアセット。**合成ハッシュには両方を
 * 混ぜる** (下層ページを分ける前と同じ中身。分けたことでハッシュを動かさない)。
 */
function groupProfile(tree: readonly ContentEntry[]): ProfileGroup | undefined {
  const source = tree.find((entry) => entry.path === SOURCE_PATH);
  if (source === undefined) return undefined;
  const synced = tree.filter(
    (entry) =>
      entry.path.startsWith(ASSET_PREFIX) &&
      isSyncedAssetPath(entry.path.slice(ASSET_PREFIX.length)),
  );
  return {
    assets: synced.filter((entry) => !isPagePath(entry.path)),
    pages: synced.filter((entry) => isPagePath(entry.path)),
    contentHash: computeContentHash(source, synced),
  };
}

/**
 * 下層ページの原文か。`profile/` の**直下**の `.md` だけ。
 *
 * 名前が slug として読めるかはここでは見ない。読めない名前 (`Desk_Setup.md`) を
 * アセットに回すと、原文がアセット API から生で配られる。下層ページの候補として拾い、
 * 読めない名前は同期の誤りとして報告する ({@link pageSlugOf})。
 */
function isPagePath(path: string): boolean {
  const relative = path.slice(ASSET_PREFIX.length);
  return !relative.includes("/") && relative.endsWith(PAGE_EXTENSION);
}

/** 下層ページのパスから slug を読む。読めない名前・予約された名前は内容の誤り。 */
function pageSlugOf(path: string): ProfilePageSlug {
  const name = path.slice(ASSET_PREFIX.length, -PAGE_EXTENSION.length);
  try {
    return ProfilePageSlug.create(name);
  } catch (error) {
    if (error instanceof InvalidProfilePageSlugError) {
      throw new ProfilePageContentError(path, error.message);
    }
    throw error;
  }
}

/** 下層ページを解析する。読めなければ、どのファイルかを添えて送出し直す。 */
function parsePage(path: string, markdown: string): ParsedProfilePage {
  try {
    return parseProfilePageContent(markdown);
  } catch (error) {
    if (error instanceof ProfileContentError) {
      throw new ProfilePageContentError(path, error.message);
    }
    throw error;
  }
}

/** プロフィールがコンテンツリポジトリに持っているアセットの相対パス。 */
function assetPathsOf(group: ProfileGroup): ReadonlySet<string> {
  return new Set(group.assets.map((asset) => asset.path.slice(ASSET_PREFIX.length)));
}

/**
 * 解析済みの内容から Profile エンティティを組み立てる純関数。
 * 顔写真の URL がアセット API の形にならなければコンテンツ不正として送出する。
 */
function buildProfile(
  group: ProfileGroup,
  parsed: ParsedProfileContent,
): ProfileEntity<IUnpersisted> {
  try {
    return Profile.create({
      name: parsed.name,
      identity: parsed.identity,
      tagline: parsed.tagline,
      socials: parsed.socials,
      sourceHash: group.contentHash,
    });
  } catch (error) {
    // VO の検証はパーサ側で済んでいるが、将来足す欄がここで落ちても内容の誤りとして扱う。
    throw new ProfileContentError(error instanceof Error ? error.message : String(error));
  }
}
