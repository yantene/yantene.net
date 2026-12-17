import type { PublicHistoryChapter, PublicProfile } from "./profile-view";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import type { HistoryEntry } from "~/backend/domain/profile";
import type { Root } from "mdast";
import { aboutSubPageJsonLd, profilePageJsonLd } from "~/backend/handlers/json-ld";
import { toPublicHistory, toPublicProfile } from "./profile-view";
import { loadLinkCards } from "~/backend/handlers/link-cards/load-link-cards";
import { isProfileDataError, ProfilePageSlug, profilePagePath } from "~/backend/domain/profile";
import { errorToContext } from "~/backend/domain/shared";
import { ConsoleLogger } from "~/backend/infra/console/console-logger";
import { D1ProfileQueryRepository } from "~/backend/infra/d1/repositories";
import { R2ProfileContentCache } from "~/backend/infra/r2/r2-profile-content-cache";
import { DEFAULT_CONTENT_LANGUAGE } from "~/lib/content-language";

export interface AboutPageData {
  /** まだ同期されていなければ null。ページは「準備中」に倒れる。 */
  readonly profile: PublicProfile | null;
  /** 長い自己紹介。プロフィールが無ければ null。 */
  readonly mdast: Root | null;
  /**
   * 経歴。章ごとに畳んである。書いていなければ空 (節ごと出さない)。
   *
   * **出るのはここだけ。** トップと記事の末尾は読まないので `PublicProfile` には
   * 載せていない (ADR 0044)。
   */
  readonly history: readonly PublicHistoryChapter[];
  /** 長い自己紹介に貼られたむき出しの URL のカード。 */
  readonly linkCards: LinkCardMap;
  /**
   * 下層ページ (`/about/<slug>`) の一覧。slug の昇順。無ければ空。`/about` から下層へ
   * 張るのに使う。
   *
   * **経歴の年表 (`/about/history`) は入れない。** あちらは `profile/<slug>.md` から来る
   * ページではなく、在るかどうかは `history` が空かどうかで決まる。
   */
  readonly subPages: readonly AboutSubPageLink[];
  /** `/about` の構造化データ (`ProfilePage`)。同期の前も出す (書き手は殻だけ)。 */
  readonly jsonLd: Record<string, unknown>;
}

/** 下層ページへの導線 1 本ぶん。本文は運ばない。 */
export interface AboutSubPageLink {
  readonly slug: string;
  readonly title: string;
}

/**
 * 下層ページの slug と題を、slug の昇順で引く。
 *
 * 題は 1 枚ずつの写しの中にあるので、列挙してから 1 枚ずつ読む (下層ページは数枚の
 * 想定)。列挙と読み出しのあいだに消えたページは黙って外す。
 */
async function loadSubPageLinks(cache: R2ProfileContentCache): Promise<AboutSubPageLink[]> {
  const slugs = await cache.listPageSlugs();
  const pages = await Promise.all(
    slugs.map(async (slug) => ({ slug, page: await cache.getPage(slug) })),
  );
  return pages.flatMap(({ slug, page }) =>
    page === undefined ? [] : [{ slug, title: page.title }],
  );
}

/**
 * 短いプロフィールだけを引く。トップのヒーロー、記事の末尾、作品のページ (作った人の
 * 名前) などが使う。
 *
 * まだ同期されていなければ null。呼ぶ側は落とさずに描くこと (プロフィールが無いことは
 * 記事が読めない理由にならない)。
 *
 * **保存されている行が読めないときも null に倒す。** たとえば `social-platforms.ts` から
 * 先を 1 つ落とすと、その先を持つ既存の行は VO に戻せなくなる。投げっぱなしにすると
 * トップと全記事ページが 500 になり、しかも同期は読めないフロントマターを弾いて旧行を
 * 残すので、コンテンツ側を直しても復旧しない。読み手には既定の h-card を見せ、
 * 起きたことは `error` で記録に残す。D1 そのものの障害は throw し直す (握りつぶさない)。
 */
export async function loadProfile(env: Env): Promise<PublicProfile | null> {
  const profile = await degradeOnUnreadableRows(
    () => new D1ProfileQueryRepository(env.D1).find(),
    undefined,
    "stored profile could not be read; falling back to the default h-card",
  );
  return profile === undefined ? null : toPublicProfile(profile);
}

/**
 * 保存されている行が読めないときに、そこだけ「無い」ことにして読み進める。
 *
 * D1 に入っている行が VO に戻せなくなる筋がある。たとえば `social-platforms.ts` から
 * 先を 1 つ落とすと、その先を持つ既存の行は読めない。**投げっぱなしにするとページごと
 * 500 になり、しかも同期は読めないフロントマターを弾いて旧行を残すので、コンテンツ側を
 * 直しても復旧しない。**
 *
 * 黙って劣化させないために、倒すときは必ず `error` で記録に残す。**D1 そのものの障害は
 * throw し直す** (握りつぶさない)。
 */
async function degradeOnUnreadableRows<T>(
  read: () => Promise<T>,
  fallback: T,
  message: string,
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (!isProfileDataError(error)) throw error;
    new ConsoleLogger({ component: "profile" }).error(message, errorToContext(error));
    return fallback;
  }
}

/**
 * `/about` のデータを揃える (Composition Root)。
 *
 * プロフィールが無いときは 404 にせず null を返す。ヘッダーのナビが常に指している
 * 行き先なので、初回同期の前に「そんなページは無い」と答えるのは嘘になる。
 *
 * **保存されている行が読めないときも落とさない。** 読む口を 2 つに分けてあるので、
 * 倒れ方も分かれる — プロフィールが読めなければページごと「準備中」に、経歴だけが
 * 読めなければその節だけを落とす。以前はどちらも root の ErrorBoundary に落ちていて、
 * トップと記事ページが既定の h-card に倒れるのに `/about` だけ 500 になっていた (#519)。
 */
export async function loadAboutPage(env: Env, origin: string): Promise<AboutPageData> {
  const query = new D1ProfileQueryRepository(env.D1);
  const cache = new R2ProfileContentCache(env.R2);
  const [profile, history, mdast] = await Promise.all([
    degradeOnUnreadableRows(
      () => query.find(),
      undefined,
      "stored profile could not be read; falling back to the coming-soon page",
    ),
    /*
     * ⚠️ **経歴が読めなくても、ページの残りは出す。** 読む口を分けてあるので、ここで
     * 倒れても名前と自己紹介は出せる。節が 1 つ消えるだけで済むものを、
     * ページごと落とす理由が無い。
     */
    degradeOnUnreadableRows(
      () => query.findHistory(),
      [] as readonly HistoryEntry[],
      "stored history could not be read; dropping the history section",
    ),
    cache.getMdast(),
  ]);

  if (profile === undefined) {
    return {
      profile: null,
      mdast: null,
      history: [],
      linkCards: {},
      // プロフィールが無ければ下層ページは 404 になる。行き先の無い導線を返さない。
      subPages: [],
      jsonLd: profilePageJsonLd(origin, null),
    };
  }
  if (mdast === undefined) {
    // D1 に行があるのに本文が無いのは同期の壊れ方。黙って空のページを出さない。
    throw new Error("profile is indexed in D1 but its body is missing from R2");
  }

  const publicProfile = toPublicProfile(profile);
  return {
    profile: publicProfile,
    mdast: mdast as Root,
    history: toPublicHistory(history),
    linkCards: await loadLinkCards(env, mdast as Root),
    subPages: await loadSubPageLinks(cache),
    /*
     * `ProfilePage` で包み、主題に書き手を置く (ADR 0048)。
     */
    jsonLd: profilePageJsonLd(origin, publicProfile),
  };
}

/** 経歴の年表のページのパス。下層ページの slug としては予約してある (`ProfilePageSlug`)。 */
const HISTORY_PAGE_PATH = "/about/history";

export interface AboutHistoryPageData {
  /** まだ同期されていなければ null。ページは「準備中」に倒れる。 */
  readonly profile: PublicProfile | null;
  /** 経歴。章ごとに畳んである。書いていなければ空 (ページは「準備中」に倒れる)。 */
  readonly history: readonly PublicHistoryChapter[];
  /** このページの構造化データ (`WebPage`)。中身が無いあいだも出す。 */
  readonly jsonLd: Record<string, unknown>;
}

/**
 * `/about/history` (経歴の年表) のデータを揃える (Composition Root)。
 *
 * 中身はプロフィールのフロントマター (`history`) で、`/about` が読むのと同じ口
 * (`findHistory`) から引く。
 *
 * **倒れ方は `/about` に揃える。** プロフィールがまだ同期されていない・保存されている
 * 行が読めないときは、404 にも 500 にもせず中身の無い状態を返す (ページは「準備中」)。
 * 経歴を 1 件も書いていないときも同じ姿になる。ここは決まった場所なので、置き終わる前に
 * 「そんなページは無い」とは答えない。
 */
export async function loadAboutHistoryPage(
  env: Env,
  origin: string,
): Promise<AboutHistoryPageData> {
  const query = new D1ProfileQueryRepository(env.D1);
  const [profile, history] = await Promise.all([
    degradeOnUnreadableRows(
      () => query.find(),
      undefined,
      "stored profile could not be read; falling back to the coming-soon page",
    ),
    degradeOnUnreadableRows(
      () => query.findHistory(),
      [] as readonly HistoryEntry[],
      "stored history could not be read; falling back to the coming-soon page",
    ),
  ]);

  if (profile === undefined || history.length === 0) {
    const publicProfile = profile === undefined ? null : toPublicProfile(profile);
    return {
      profile: publicProfile,
      history: [],
      jsonLd: aboutSubPageJsonLd(origin, HISTORY_PAGE_PATH, publicProfile),
    };
  }

  const publicProfile = toPublicProfile(profile);
  return {
    profile: publicProfile,
    history: toPublicHistory(history),
    jsonLd: aboutSubPageJsonLd(origin, HISTORY_PAGE_PATH, publicProfile, publicProfile.language),
  };
}

/** 下層ページ 1 枚の、画面に出す側の姿。 */
export interface PublicProfilePage {
  readonly slug: string;
  /** ページの題。h1 と `<title>` に出る。 */
  readonly title: string;
  /** 説明文。書いていなければ null (`<meta name="description">` はサイトの既定に倒れる)。 */
  readonly description: string | null;
  /** 題と本文の言語 (BCP 47)。画面はこれを器の `lang` に付ける。 */
  readonly language: string;
}

export interface AboutSubPageData {
  /** 書き手。`<title>` に名前を出すために運ぶ。ページが無いときは null。 */
  readonly profile: PublicProfile | null;
  /** 見つからなければ null。ページは 404 の姿になる。 */
  readonly page: PublicProfilePage | null;
  readonly mdast: Root | null;
  /** 本文に貼られたむき出しの URL のカード。 */
  readonly linkCards: LinkCardMap;
  /** 構造化データ (`WebPage`)。**見つからないページは名乗らない** (null)。 */
  readonly jsonLd: Record<string, unknown> | null;
}

const SUB_PAGE_NOT_FOUND: AboutSubPageData = {
  profile: null,
  page: null,
  mdast: null,
  linkCards: {},
  jsonLd: null,
};

/**
 * `/about/<slug>` (プロフィールの下層ページ) のデータを揃える (Composition Root)。
 *
 * 中身はコンテンツリポジトリの `profile/<slug>.md`。同期が題・説明・本文を 1 つの写しに
 * して R2 に置いてある。
 *
 * **無い slug は 404 の状態を返す** (throw しない)。slug として読めない字も、R2 に
 * 触らずに同じ状態へ倒す。
 *
 * **プロフィールがまだ同期されていないときも 404。** `/about` と `/about/history` は
 * 決まった場所なので「準備中」に倒すが、こちらは書き手が置いて初めて在る場所で、
 * 置かれていない slug を「準備中」と言う理由が無い。
 *
 * ⚠️ **R2 に在ることを配信の条件にしない。D1 の行も確かめる** (アセットと同じ。#316)。
 * 同期が下層ページの書き込みまで進んで upsert の手前で落ちると、D1 に行の無いページが
 * R2 に残る。保存されている行が読めないときも、名前を出せないので同じく 404 に倒す。
 */
export async function loadAboutSubPage(
  env: Env,
  origin: string,
  rawSlug: string,
): Promise<AboutSubPageData> {
  const slug = ProfilePageSlug.parse(rawSlug);
  if (slug === undefined) return SUB_PAGE_NOT_FOUND;

  const [profile, stored] = await Promise.all([
    degradeOnUnreadableRows(
      () => new D1ProfileQueryRepository(env.D1).find(),
      undefined,
      "stored profile could not be read; answering the sub page as not found",
    ),
    new R2ProfileContentCache(env.R2).getPage(slug.toString()),
  ]);
  if (profile === undefined || stored === undefined) return SUB_PAGE_NOT_FOUND;

  const publicProfile = toPublicProfile(profile);
  const mdast = stored.mdast as Root;
  return {
    profile: publicProfile,
    page: {
      slug: slug.toString(),
      title: stored.title,
      description: stored.description ?? null,
      language: DEFAULT_CONTENT_LANGUAGE,
    },
    mdast,
    linkCards: await loadLinkCards(env, mdast),
    jsonLd: aboutSubPageJsonLd(
      origin,
      profilePagePath(slug.toString()),
      publicProfile,
      DEFAULT_CONTENT_LANGUAGE,
    ),
  };
}

/**
 * `/about` の下にあるページのパス。sitemap が使う。
 *
 * 経歴の年表は、経歴を 1 件でも書いてあるときだけ (空なら「準備中」で `noindex` が立つ)。
 * 下層ページは R2 に置いてある分すべて。
 *
 * ⚠️ **プロフィールが同期されているかはここでは見ない。** 呼ぶ側 (sitemap) が `/about`
 * を載せる条件と一緒に見て、プロフィールが在るときだけ呼ぶ。同期されていないのに
 * 呼ぶと、D1 に行の無い下層ページ (同期が途中で落ちた残り) を載せてしまう。
 */
export async function loadAboutSubPaths(env: Env): Promise<readonly string[]> {
  const [history, slugs] = await Promise.all([
    degradeOnUnreadableRows(
      () => new D1ProfileQueryRepository(env.D1).findHistory(),
      [] as readonly HistoryEntry[],
      "stored history could not be read; leaving the history page out of the sitemap",
    ),
    new R2ProfileContentCache(env.R2).listPageSlugs(),
  ]);
  return [...(history.length === 0 ? [] : [HISTORY_PAGE_PATH]), ...slugs.map(profilePagePath)];
}
