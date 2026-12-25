import { raw } from "hast-util-raw";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import { defaultHandlers, toHast } from "mdast-util-to-hast";
import { useMemo } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import rehypeHighlight from "rehype-highlight";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import { unified } from "unified";
import { Alert } from "./alert";
import { Anchor } from "./anchor";
import { ArticleLink } from "./article-link";
import { isArticleAssetSrc } from "./asset-src";
import { CodeBlock } from "./code-block";
import { normalizeEmbedSrc } from "./embed";
import { DEFAULT_EMBED_TITLE, EmbedFrame } from "./embed-frame";
import { FootnoteReference } from "./footnote-reference";
import { HeadingLink } from "./heading-link";
import { isExternalHref } from "./href";
import { LightboxImage } from "./lightbox-image";
import { LINK_CARD_TAG, LinkCardsContext } from "./link-card-context";
import { LinkCardSlot } from "./link-card-slot";
import { mathMlAttributes, mathMlDescendants, mathMlTagNames } from "./mathml";
import { MermaidDiagram } from "./mermaid-diagram";
import {
  ARTICLE_LINK_TAG,
  collectFootnoteBodies,
  FOOTNOTE_REFERENCE_TAG,
  markPreviewAnchors,
} from "./preview-targets";
import { ScrollableTable } from "./scrollable-table";
import { PreviewLayer } from "~/frontend/components/preview/preview-layer";
import { InlineTableOfContents } from "~/frontend/components/toc/inline-table-of-contents";
import { TOC_TAG, TocHeadingsContext } from "~/frontend/components/toc/toc-context";
import type { Element, ElementContent, Root as HastRoot, RootContent } from "hast";
import type {
  FootnoteReference as MdastFootnoteReference,
  Html,
  Paragraph,
  PhrasingContent,
  Root as MdastRoot,
} from "mdast";
import type { Handler, Raw, State } from "mdast-util-to-hast";
import type { TocHeading } from "~/backend/handlers/articles/toc-headings";
import type { LinkCardMap } from "~/backend/handlers/link-cards/link-card-view";
import { ALERT_TAG_NAME } from "~/backend/services/markdown-body";
import { withLowercaseScheme } from "~/lib/http-url";
import { collectBareLinkParagraphs } from "~/lib/link-card/bare-link";

/** 見出しを渡さなかったときの既定値。毎回新しい配列を作ると文脈が無駄に揺れる。 */
const EMPTY_HEADINGS: readonly TocHeading[] = [];

/** 図に差し替えるコードブロックを包む、本文には現れない要素名。 */
const MERMAID_TAG = "mermaid-diagram";

/** Mermaid のコードブロックを表すクラス。```mermaid のフェンスから付く。 */
const MERMAID_CLASS = "language-mermaid";

/** 見出しの頭に置くリンクを表す、本文には現れない要素名。 */
const HEADING_LINK_TAG = "heading-link";

/**
 * リンクを付ける見出し。
 *
 * 目次が拾うのと同じ h2 / h3 に揃える (toc-headings.ts)。h4 以降まで付けると、節の
 * 切れ目ではなく段落の見出しにまでアイコンが並んで地の文が読みにくい。
 */
const LINKED_HEADING_TAGS: ReadonlySet<string> = new Set(["h2", "h3"]);

/*
 * sanitize に iframe を通す。本文には生の iframe (YouTube の埋め込み) が書かれており、
 * これを落とすと動画が跡形もなく消える。
 *
 * ここで許すのはタグと属性の形だけで、載せてよい相手かどうかは見ていない。src の中身は
 * 後段 (toEmbed) が決め打ちの相手に絞る。二段構えにしているのは、sanitize の
 * schema がホスト単位の判断を表せないため。
 *
 * 数式の MathML も通す。refresh 時に組んだ木を MDAST の hChildren として運んでいるので
 * (ADR 0013)、schema に無いタグ・属性はここで落ちてしまう。allowlist の中身は
 * mathml.ts を参照。`<math>` の外に単独で現れた MathML 要素は ancestors で落とす。
 */
const sanitizeSchema = {
  ...defaultSchema,
  /*
   * id への前置は toHast に任せ、ここでは足さない。
   *
   * 両方が既定の `user-content-` を当てると、脚注の id にだけ二重に乗る。toHast は
   * id と href の両方を前置するが、sanitize が前置するのは id と aria-describedby
   * だけで href は据え置くため、`href="#user-content-fn-1"` が
   * `id="user-content-user-content-fn-1"` を探しにいって行き先を見失う (#268)。
   *
   * DOM clobbering への備えが消えるわけではない。脚注の id は toHast が
   * `user-content-` を付けたものがそのまま残る。素通しになるのは本文が生 HTML に
   * 自分で書いた id だが、生 HTML が通るのは iframe か audio か video を含むブロック
   * だけで (keepEmbedHtml)、iframe は toEmbed が属性を一から組み直して id を落とす。
   * 残るのは音源や動画の周りに書いた id で、本文を書けるのが書き手自身に限られる以上
   * (下記の link-card と同じ理由)、ここは許容する。
   *
   * 逆に toHast 側の前置を外しても直らない。id は sanitize が前置して
   * `user-content-fn-1`、href は素の `#fn-1` のままで、ずれが残る。
   */
  clobberPrefix: "",
  // link-card はこちらが組み立てた印 (linkCardParagraph が起こす) だが、本文から書けない
  // わけではない。iframe か audio か video を含む生 HTML のブロックは keepEmbedHtml が
  // 丸ごと通すので、
  // そこに並べれば要素として残る。塞いでいないのは、運ぶのが URL 1 つだけで出力は
  // LinkCardSlot がもう一度絞るうえ、本文を書けるのが書き手自身に限られるため。
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "iframe",
    "audio",
    "video",
    "source",
    LINK_CARD_TAG,
    ALERT_TAG_NAME,
    ...mathMlTagNames,
  ],
  attributes: {
    ...defaultSchema.attributes,
    iframe: ["src", "title", "allow", "allowFullScreen", "loading"],
    // 音源も iframe と同じ二段構え。ここで許すのは形だけで、src の中身は
    // 後段 (toAudio) が自分のアセット API に絞る。
    audio: ["controls", "preload"],
    // 動画も同じ。poster と ariaLabel はここを通して toVideo が絞る。ariaLabel を
    // 明示するのは、既定の schema が a / img / ul などにしか許していないためである。
    video: ["controls", "preload", "poster", "ariaLabel"],
    source: ["src", "type"],
    [LINK_CARD_TAG]: ["url"],
    // Alert も link-card と同じくこちらが組み立てた印で、同じ経路なら本文からも書ける。
    // 運ぶのは種別 1 つだけ (article-content-parser.ts が引用から起こす)。
    [ALERT_TAG_NAME]: ["kind"],
    ...Object.fromEntries(mathMlTagNames.map((tagName) => [tagName, [...mathMlAttributes]])),
  },
  ancestors: {
    ...defaultSchema.ancestors,
    ...Object.fromEntries(mathMlDescendants.map((tagName) => [tagName, ["math"]])),
  },
};

/** 本文に直接書かれた HTML が埋め込みかどうか。属性の中身までは見ない。 */
const hasIframe = (html: string): boolean => /<iframe[\s/>]/i.test(html);

/** 本文に直接書かれた HTML が音源かどうか。属性の中身までは見ない。 */
const hasAudio = (html: string): boolean => /<audio[\s/>]/i.test(html);

/** 本文に直接書かれた HTML が動画かどうか。属性の中身までは見ない。 */
const hasVideo = (html: string): boolean => /<video[\s/>]/i.test(html);

/**
 * MDAST → HAST のハンドラ差し替え。生 HTML のうち埋め込みと音源と動画だけを後段へ通す。
 *
 * 生 HTML は既定では捨てられる。過去の記事には Markdown 記法を抱えたままの p 要素や、
 * 外部スクリプト前提の Twitter 引用が残っており、要素として起こすと
 * `![](./foo.png)` のような素の文字列が本文に出てしまうため、捨てたままにしておきたい。
 * ただし埋め込みと音源と動画だけは、捨てると曲や映像が跡形もなく消える。ここで選り分ける。
 *
 * 通した先で何が残るかは rehypeSanitize と toEmbed / toAudio / toVideo が決めるので、
 * この関数は「そう書かれていそうか」だけを見れば足りる。
 */
function keepEmbedHtml(state: State, node: Html): ReturnType<Handler> {
  if (!hasIframe(node.value) && !hasAudio(node.value) && !hasVideo(node.value)) return undefined;
  const result: Raw = { type: "raw", value: node.value };
  state.patch(node, result);
  return state.applyData(node, result);
}

/**
 * MDAST → HAST のハンドラ差し替え。カード化する段落を印つきの要素に置き換える。
 *
 * 段落そのもの (ノードの同一性) で照合する。位置で数えると、脚注やリストを跨いだときに
 * ずれる。差し替えを MDAST の書き換えではなく変換時に行うのは、入力の木を汚さないため。
 */
function linkCardParagraph(targets: ReadonlyMap<Paragraph, string>): Handler {
  return (state: State, node: Paragraph): ReturnType<Handler> => {
    const url = targets.get(node);
    if (url === undefined) return defaultHandlers.paragraph(state, node);

    const result: Element = {
      type: "element",
      tagName: LINK_CARD_TAG,
      properties: { url },
      children: [],
    };
    state.patch(node, result);
    return state.applyData(node, result);
  };
}

/**
 * 脚注の参照に、渡された番号を振る。表に無い参照は toHast が振った番号のまま。
 *
 * toHast は描く木の中で参照が出てくる順に番号を振る。本文を小分けにして描くページ
 * (`/about`) では塊ごとに 1 から振り直しになるので、ページ通しの番号を外から渡す。
 * 書き換えるのは見える字だけで、id と href は識別子から作られるので塊をまたいでも
 * ぶつからない。
 */
function numberedFootnoteReference(numbers: ReadonlyMap<string, number>): Handler {
  return (state: State, node: MdastFootnoteReference): ReturnType<Handler> => {
    const sup = defaultHandlers.footnoteReference(state, node);
    const number = numbers.get(node.identifier.toUpperCase());
    if (number === undefined) return sup;

    const label = String(number);
    return {
      ...sup,
      children: sup.children.map((child) =>
        child.type === "element" && child.tagName === "a"
          ? { ...child, children: [{ type: "text", value: label }] }
          : child,
      ),
    };
  };
}

/** 脚注の一覧 (`<section data-footnotes>`) か。toHast は根の末尾に置く。 */
function isFootnoteList(node: RootContent): boolean {
  return (
    node.type === "element" &&
    node.tagName === "section" &&
    node.properties.dataFootnotes !== undefined
  );
}

/**
 * 本文と脚注の一覧のどちらを残すかを選ぶ。`all` なら両方。
 *
 * **脚注の中身を写し終えてから呼ぶこと** (`collectFootnoteBodies`)。本文だけを残すときも、
 * 触ったときのチップの中身は一覧から写すため。
 */
function keepFootnotePart(tree: HastRoot, part: FootnotePart): void {
  if (part === "all") return;
  tree.children = tree.children.filter((node) =>
    part === "list" ? isFootnoteList(node) : !isFootnoteList(node),
  );
}

/**
 * URL のスキームを小文字に揃える。**sanitize より前に通すこと。**
 *
 * hast-util-sanitize は許すスキームを大小を区別する完全一致で照合する
 * (`url.slice(0, protocol.length) === protocol`)。だから `HTTPS://example.com/` は
 * 許可リストに載っていない扱いになり、**href ごと落ちて押せない文字列になる** (#306)。
 * スキームは RFC 3986 で大小を区別しないので、揃えてから渡す。
 */
function lowercaseSchemes(node: HastRoot | RootContent): void {
  if (node.type === "element") {
    const { href, src } = node.properties;
    if (typeof href === "string") {
      node.properties.href = withLowercaseScheme(href);
    }
    if (typeof src === "string") {
      node.properties.src = withLowercaseScheme(src);
    }
  }
  if (!("children" in node)) return;
  for (const child of node.children) lowercaseSchemes(child);
}

/** 生 HTML の断片 (raw) がツリーに残っているか。 */
function hasRawNode(node: HastRoot | RootContent): boolean {
  if (node.type === "raw") return true;
  return "children" in node && node.children.some((child) => hasRawNode(child));
}

/**
 * 通した生 HTML を、実際の要素として組み直す。
 *
 * toHast が持たせる raw はまだ文字列のままで、要素ではない。ここを通さないと後段からは
 * iframe が見えず、sanitize が raw ごと捨てて本文から消える。
 *
 * ただし raw の展開はツリー全体を HTML へ直して読み直す処理なので、断片が無いときは
 * 触らない。埋め込みを持つ記事はごく一部で、他の記事まで毎回往復させる意味がないうえ、
 * 読み直しの過程でブロック要素の間の空白ノードが動くなど、無関係な差が出る。
 */
function expandRawHtml(tree: HastRoot): HastRoot {
  if (!hasRawNode(tree)) return tree;
  // raw() は任意のノードを受ける型なので戻りが広い。根を渡せば根が返る。
  return raw(tree) as HastRoot;
}

// hast (HTML AST) 段でのプラグイン。runSync で同期実行できるため SSR でもそのまま使える。
// - rehypeSanitize: 危険な URL スキーム (javascript:/data: 等) や属性を除去する。
//   raw を組み直した直後に通し、後続の slug/highlight が付ける id・className は温存する
//   (単著コンテンツだが XSS の多層防御として入れる)
// - rehypeSlug: 見出しに id を付与し目次リンクを可能にする
// - rehypeHighlight: フェンス付きコードにトークンクラスを付与する
//   (未知の言語指定はハイライトせず素通しするだけで throw しない)
const hastProcessor = unified()
  .use(rehypeSanitize, sanitizeSchema)
  .use(rehypeSlug)
  .use(rehypeHighlight);

/** img 要素: 相対 URL を解決し、遅延読み込み・非同期デコードを既定にする。 */
function transformImage(element: Element, resolve: ((src: string) => string) | undefined): void {
  const src = element.properties.src;
  if (typeof src === "string" && resolve !== undefined) {
    element.properties.src = resolve(src);
  }
  element.properties.loading = "lazy";
  element.properties.decoding = "async";
  element.properties.alt ??= "";
}

/** 木の中で最初に現れる img 要素。文書の順 (深さ優先・行きがけ) で探す。 */
function findFirstImage(node: HastRoot | RootContent): Element | undefined {
  if (node.type === "element" && node.tagName === "img") return node;
  if (!("children" in node)) return undefined;
  for (const child of node.children) {
    const found = findFirstImage(child);
    if (found !== undefined) return found;
  }
  return undefined;
}

/**
 * 本文の最初の画像を、遅延させずに優先して取りに行かせる。
 *
 * カバー画像の無い記事では、本文の最初の画像がファーストビューでいちばん大きな絵
 * (LCP の候補) になりやすい。`loading="lazy"` のままだと、ブラウザは配置が決まるまで
 * 取りに行かず、表示が遅れる。カバー画像のある記事ではそちらが最優先を持つので、
 * 呼ばない (優先を 2 枚に割ると、どちらも速くならない)。
 *
 * transformImage の後に呼ぶこと。先に呼ぶと `loading="lazy"` で上書きされる。
 */
function prioritizeFirstImage(tree: HastRoot): void {
  const image = findFirstImage(tree);
  if (image === undefined) return;
  delete image.properties.loading;
  image.properties.fetchPriority = "high";
}

/** hast の className (配列とも文字列とも取れる) をクラスの列に均す。 */
function toClassList(value: unknown): readonly string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === "string") return value.split(" ").filter(Boolean);
  return [];
}

/**
 * a 要素: 外部リンクは別タブで開き、noreferrer 等を付けて安全にする。
 *
 * 押下の反応 (press-control) もここで足す。本文中のリンクは MDAST から起こすので
 * 書き手がクラスを付けられず、ここで足さないと本文の中だけ手応えが無くなる。
 */
function transformAnchor(element: Element, siteOrigin: string | undefined): void {
  element.properties.className = [...toClassList(element.properties.className), "press-control"];

  const href = element.properties.href;
  if (typeof href === "string" && isExternalHref(href, siteOrigin)) {
    element.properties.target = "_blank";
    element.properties.rel = ["noopener", "noreferrer", "nofollow"];
  }
}

/**
 * iframe 要素: 決めた相手の埋め込みだけを残す。
 *
 * 通してよければ載せる形に整えた要素を返し、通せなければ null を返す (呼び出し元が
 * 要素ごと取り除く)。属性を引き継がず一から組むのは、本文側が sandbox や
 * referrerpolicy を好きに書けてしまうと、ここで絞る意味がなくなるため。
 */
function toEmbed(element: Element): Element | null {
  const src = element.properties.src;
  const normalized = typeof src === "string" ? normalizeEmbedSrc(src) : null;
  if (normalized === null) return null;

  const title = element.properties.title;
  return {
    ...element,
    properties: {
      src: normalized,
      title: typeof title === "string" && title !== "" ? title : DEFAULT_EMBED_TITLE,
      loading: "lazy",
      // 出どころは伝える必要がある。YouTube は埋め込み元を見て可否を決めており、
      // no-referrer にすると再生を断られる (プレーヤーの設定エラー)。読んでいる
      // 記事のパスまでは渡らない、ブラウザ既定と同じ方針に留める。
      referrerPolicy: "strict-origin-when-cross-origin",
      allow: "accelerometer; encrypted-media; picture-in-picture; fullscreen",
      allowFullScreen: true,
    },
    children: [],
  };
}

/**
 * audio 要素: 自分のアセットを指す音源だけを残す。
 *
 * toEmbed と同じく、通せるものは一から組み直して返し、通せなければ null を返す。
 * 属性を引き継がないのは、本文側が autoplay や loop を書けてしまうと絞る意味が
 * 無くなるため。当時のページは `<embed autostart loop>` で強制再生していたが、
 * それを再現はしない。
 *
 * source が 1 つも残らなければ音源ごと落とす。鳴らない再生バーだけが残るのは、
 * 静かに壊れているのと変わらない。
 */
function toAudio(element: Element): Element | null {
  const sources = assetSourcesOf(element);
  if (sources.length === 0) return null;

  return {
    ...element,
    properties: { controls: true, preload: "none" },
    children: sources,
  };
}

/**
 * source 要素のうち、自分のアセットを指すものだけを属性を絞って組み直す。
 *
 * `type` は落とさずに残す。コーデックの違う同じ動画を並べたとき、どれを取りに行くかを
 * ブラウザが決める手がかりがこれしか無いためである (`codecs` まではこちらで見ない)。
 */
function assetSourcesOf(element: Element): Element[] {
  return element.children.flatMap((child) => {
    if (child.type !== "element" || child.tagName !== "source") return [];
    const src = child.properties.src;
    if (typeof src !== "string" || !isArticleAssetSrc(src)) return [];
    const type = child.properties.type;
    return [
      {
        ...child,
        properties: {
          src,
          ...(typeof type === "string" && type !== "" && { type }),
        },
        children: [],
      },
    ];
  });
}

/**
 * video 要素: 自分のアセットを指す動画だけを残す。
 *
 * toAudio と同じく、通せるものは一から組み直して返し、通せなければ null を返す。
 * source を複数保つのは、同じ映像をコーデック違いで並べてブラウザに選ばせるためである
 * (AV1 を再生できない環境は H.264 に落ちる)。
 *
 * **付ける属性は固定する。そして自動再生しない。**
 * この口はアニメーション画像を置き換えるために作ったが、置き換える相手と同じ振る舞い
 * (勝手に再生され、繰り返す) にはしない。HTML だけでは `prefers-reduced-motion` を
 * 尊重できず、本文からスクリプトを起こす経路も無いので、動いてしまってから止める形に
 * なるためである。読者が押すまでは poster の 1 枚が出ている。
 *
 * だから `controls` は必ず付ける。押す手段がないと再生できない。`playsInline` も
 * 本文側の書き方に関わらず付ける。iOS で全画面に飛ばないことを書き忘れに委ねない。
 *
 * poster は本文から受け取る。src と同じく自分のアセットに絞る。
 *
 * aria-label も本文から受け取る。**画像の alt にあたるもので、動画には他に名前が無い。**
 * `<video>` の中に書いたフォールバックの文字列は、ここが children を source だけに
 * 組み直すので残らない。poster にも alt は付けられない。
 */
function toVideo(element: Element): Element | null {
  const sources = assetSourcesOf(element);
  if (sources.length === 0) return null;

  const poster = element.properties.poster;
  const ariaLabel = element.properties.ariaLabel;
  return {
    ...element,
    properties: {
      controls: true,
      playsInline: true,
      preload: "metadata",
      ...(typeof poster === "string" && isArticleAssetSrc(poster) && { poster }),
      ...(typeof ariaLabel === "string" && ariaLabel !== "" && { ariaLabel }),
    },
    children: sources,
  };
}

/**
 * hast ツリーを再帰的に走査し、img / a / iframe / audio / video 要素へ変換を適用する。toHast が
 * 毎回新しいツリーを生成するため、ここでの破壊的変更は入力の MDAST には影響しない。
 */
function applyElementTransforms(
  node: HastRoot | RootContent,
  resolveImageUrl: ((src: string) => string) | undefined,
  siteOrigin: string | undefined,
): void {
  if (node.type === "element") {
    if (node.tagName === "img") transformImage(node, resolveImageUrl);
    else if (node.tagName === "a") transformAnchor(node, siteOrigin);
  }
  if ("children" in node) {
    // 埋め込みは形を整えたものに差し替え、通せないものはここで落とす。
    node.children = node.children.flatMap((child) => {
      if (child.type !== "element" || child.tagName !== "iframe") return [child];
      const embed = toEmbed(child);
      return embed === null ? [] : [embed];
    });
    // 音源も同じ。走査を分けているのは、1 つの flatMap に畳むと戻り値の型が
    // 子の型と Element の合併になり、children へ代入できなくなるため。
    node.children = node.children.flatMap((child) => {
      if (child.type !== "element" || child.tagName !== "audio") return [child];
      const audio = toAudio(child);
      return audio === null ? [] : [audio];
    });
    // 動画も同じ。
    node.children = node.children.flatMap((child) => {
      if (child.type !== "element" || child.tagName !== "video") return [child];
      const video = toVideo(child);
      return video === null ? [] : [video];
    });
    for (const child of node.children) {
      applyElementTransforms(child, resolveImageUrl, siteOrigin);
    }
  }
}

/** 要素の下にあるテキストを連結する。コードブロックの中身を取り出すのに使う。 */
function textOf(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map((child) => textOf(child)).join("");
  return "";
}

/**
 * Mermaid のコードブロックなら、その中身を返す。そうでなければ null を返す。
 *
 * 見るのは `<pre>` の下に `<code class="language-mermaid">` が 1 つだけある形。
 * rehype-highlight は登録の無い言語 (mermaid はそう) を素通しするので、この段でも
 * 中身は書いたままのテキストで残っている。
 */
function mermaidSource(element: Element): string | null {
  if (element.tagName !== "pre") return null;
  if (element.children.length !== 1) return null;

  const [code] = element.children;
  if (code.type !== "element" || code.tagName !== "code") return null;
  if (!toClassList(code.properties.className).includes(MERMAID_CLASS)) return null;

  return textOf(code);
}

/**
 * Mermaid のコードブロックを、図に差し替えるための要素で包む。
 *
 * 差し替えではなく「包む」のは、組み上がるまでと組めなかったときに出すものが、元の
 * コードブロックそのものだから (MermaidDiagram がそれを children として受け取る)。
 * ソースは属性として渡す。要素の中のテキストを描画時に読み直すこともできるが、
 * コピーボタンの文字まで混ざるうえ、コードブロックの組み方に依存してしまう。
 *
 * 子から先に降りてから包む。包んだ結果に降りると、その中の `<pre>` をもう一度包み続ける。
 *
 * sanitize は既に通ったあとで呼ぶ。`MERMAID_TAG` を allowlist に足さずに済むので、
 * 本文の生 HTML からこの要素を騙って書くことができない。
 */
function wrapMermaidBlocks(node: HastRoot | RootContent): void {
  if (!("children" in node)) return;

  for (const child of node.children) wrapMermaidBlocks(child);

  node.children = node.children.map((child) => {
    if (child.type !== "element") return child;
    const source = mermaidSource(child);
    if (source === null) return child;

    return {
      type: "element",
      tagName: MERMAID_TAG,
      properties: { source },
      children: [child],
    } satisfies Element;
  });
}

/**
 * 本文に目次の差し込み口を空ける。置くのは最初の h2 の直前。
 *
 * リード文 → 目次 → 本編、という順になる。本文の頭に置くと、読み始める前に目次を
 * 読ませることになり、書き出しの一行が目次の下に隠れる。
 *
 * h2 が 1 つも無ければ何もしない。差し込み先が無いというだけでなく、節に割れていない
 * 記事に目次を出しても指せるものが無い。h3 だけで書かれた記事もここでは出ないが、
 * それは目次の要る長さの記事が h2 を使わずに書かれたということで、直すのは本文の側。
 *
 * 見るのは根の直下だけ。引用やリストの中の h2 を数えると、目次が指せない位置
 * (toc-headings.ts が拾わない見出し) に差し込み口が空く。
 *
 * sanitize は既に通ったあとで呼ぶ (wrapMermaidBlocks と同じ)。TOC_TAG を allowlist に
 * 足さずに済むので、本文の生 HTML からこの要素を騙って書くことができない。
 */
function insertInlineToc(tree: HastRoot): void {
  const index = tree.children.findIndex(
    (child) => child.type === "element" && child.tagName === "h2",
  );
  if (index < 0) return;

  const slot: Element = { type: "element", tagName: TOC_TAG, properties: {}, children: [] };
  tree.children = tree.children.toSpliced(index, 0, slot);
}

/**
 * 見出しの末尾に、その見出し自身へのリンクを足す。
 *
 * 節の在り処を URL として持ち帰るためのもの。中身は HeadingLink が描く。
 *
 * **頭ではなく末尾に置く。** 頭に置くと、アイコンのぶんだけ見出しの字が本文より右へ
 * ずれる。溝を空けて 1 行目を戻せば見出しの中では揃うが、今度は見出しの塊ごと本文から
 * ずれる。末尾なら、1 行目も折り返した行も本文と同じ位置から始まる。
 *
 * 外側の余白へぶら下げる形でも揃うが、ページの左右の余白が 24px しかないので、携帯では
 * 15px のアイコンが画面の縁にへばりつく (端から 1.6px)。
 *
 * **見出しを丸ごと包まない。** 包む形にすると、リンクや脚注を含む見出し
 * (`## [foo](...)` や `## 節[^1]`) で a が入れ子になる。HTML の構文解析は入れ子の a を
 * 兄弟に開いてしまうので、サーバーが組んだ木とブラウザが読んだ木が食い違い、
 * hydration ごと落ちる。頭に 1 つ足すだけなら、中身が何であっても形は変わらない。
 *
 * **applyElementTransforms より後に呼ぶこと。** 先に足すと transformAnchor がこの
 * リンクにも press-control を足し、アイコンが押下のたびに沈む。本文のリンクに手応えを
 * 与えるための仕掛けで、行の頭の印に当てるものではない。
 *
 * 見るのは根の直下だけ。目次の抽出 (toc-headings.ts) が同じところしか見ておらず、
 * 引用やリストの中の見出しに独りでにリンクが付くと、目次に出ないものだけが押せる
 * という食い違いになる。
 *
 * sanitize は既に通ったあとで呼ぶ (wrapMermaidBlocks と同じ理由)。足すのはこちらが
 * 見つけた見出しだけなので、本文の生 HTML からこの形を騙って書くことはできない。
 */
function appendHeadingLinks(tree: HastRoot): void {
  for (const node of tree.children) {
    if (node.type !== "element") continue;
    if (!LINKED_HEADING_TAGS.has(node.tagName)) continue;

    const { id } = node.properties;
    // id の無い見出し (rehype-slug は字を持たない見出しに振らない) は行き先が無い。
    if (typeof id !== "string" || id === "") continue;

    const link: Element = {
      type: "element",
      tagName: HEADING_LINK_TAG,
      properties: { anchor: id },
      children: [],
    };
    node.children = [...node.children, link];
  }
}

/** 見出しの id を外す。rehype-slug が振ったもので、どの深さの見出しにも付いている。 */
function removeHeadingIds(node: HastRoot | RootContent): void {
  if (node.type === "element" && /^h[1-6]$/.test(node.tagName)) delete node.properties.id;
  if (!("children" in node)) return;
  for (const child of node.children) removeHeadingIds(child);
}

/**
 * 描く部分。`all` は本文と脚注の一覧、`body` は本文だけ、`list` は脚注の一覧だけ。
 */
export type FootnotePart = "all" | "body" | "list";

export interface MdastRendererProps {
  /** レンダリング対象の MDAST (Markdown AST) ルート。 */
  readonly node: MdastRoot;
  /**
   * 画像 URL を解決する関数。相対パスをアセット API URL に変換したい場合に注入する。
   * 省略時は素通し (URL は既に解決済みという前提)。
   */
  readonly transformImageUrl?: (src: string) => string;
  /** ルート要素に付与する追加クラス。 */
  readonly className?: string;
  /**
   * 本文に貼られたむき出しの URL のカード。URL をキーに引く。
   *
   * 渡さなければカード化しない (素のリンクのまま描く)。取得は refresh の仕事で、
   * ここでは表に在るものだけを差し替える。
   */
  readonly linkCards?: LinkCardMap;
  /**
   * 本文に差し込む目次の見出し (サーバー側で抽出したもの)。
   *
   * 渡さなければ差し込まない。右カラムに目次を出せる幅では、本文の中にもう 1 つ置く
   * 必要が無いので、出し分けは CSS が持つ (inline-table-of-contents.css)。
   *
   * リンクカードと同じく、hast に運べるのは印だけなので中身は文脈に載せる。描画の
   * 途中に React の要素を差し込むには hast の段で位置を決めるしかなく、その位置を
   * 知っているのはここだけ。
   */
  readonly headings?: readonly TocHeading[];
  /**
   * このサイトの出どころ (`https://yantene.net` 等)。
   *
   * 本文に絶対 URL で書かれた自分のサイトへのリンクを、内部として扱うために使う。
   * **渡さなければ絶対 URL はすべて外部** (別タブ + `rel`) になる (#318)。
   */
  readonly siteOrigin?: string;
  /**
   * 本文の言語 (BCP 47)。器の `<article>` に `lang` として付ける。
   *
   * 渡すのは中身の DTO が持つ `language` (記事・プロフィール・作品)。**UI の言語では
   * ない。** `<html lang>` は読み手が選んだ UI の言語に従うので、ここで言い直さないと
   * 英語の UI で読み上げを使う人に日本語の本文が英語の声で読まれる。
   *
   * 脚注のチップとドロワーは `document.body` の下に出て `<article>` から外れるので、
   * そちらにも同じ値を渡す (PreviewLayer)。
   */
  readonly lang: string;
  /**
   * 本文の最初の画像の読み込み方。既定の `lazy` では、すべての画像を遅延して読む。
   *
   * `priority` にすると、最初の 1 枚だけは遅延させず、優先して取りに行く。**カバー画像の
   * 無い記事で使う。** カバー画像があればそれが先頭の絵なので、本文の画像は既定のまま。
   */
  readonly firstImage?: "lazy" | "priority";
  /**
   * 脚注の参照に振る番号。識別子 (大文字) をキーに引く。
   *
   * 渡さなければ、描く木の中で参照が出てくる順に振る (記事ページはこちら)。本文を
   * 小分けにして描くページで、番号をページ通しにするために渡す。
   */
  readonly footnoteNumbers?: ReadonlyMap<string, number>;
  /**
   * 本文と脚注の一覧のどちらを描くか。既定は `all` (両方)。
   *
   * 本文を小分けにして描くページは、塊を `body` で、末尾の一覧を `list` で描く。
   * `body` でも、木に定義を添えておけば触ったときのチップは出る。
   */
  readonly footnotePart?: FootnotePart;
  /**
   * 見出しに id と、見出し自身へのリンクを付けるか。既定は付ける。
   *
   * 同じ本文を 1 つのページに 2 度描くとき (スライドと読み物) に、片方で切る。両方が
   * 付けると同じ id が並び、リンクが先に出たほうへ飛ぶ。
   */
  readonly headingAnchors?: boolean;
}

/**
 * MDAST を React 要素に変換して描画する (MDAST → HAST → React)。
 * サーバー側では本文を HTML 化せず MDAST のまま渡し、ここでレンダリングする (ADR 0005)。
 */
export function MdastRenderer({
  node,
  transformImageUrl,
  className,
  linkCards,
  headings,
  siteOrigin,
  lang,
  firstImage = "lazy",
  footnoteNumbers,
  footnotePart = "all",
  headingAnchors = true,
}: MdastRendererProps): React.JSX.Element {
  const cardsByUrl = useMemo(() => new Map(Object.entries(linkCards ?? {})), [linkCards]);

  /*
   * 差し込むかどうかだけを取り出しておく。見出しの列そのものを木の組み直しの依存に
   * すると、loader が毎回作り直す配列で本文が丸ごと組み直される。中身は文脈で渡すので、
   * 木のほうが知る必要があるのは「差し込み口を空けるか」の一点しかない。
   */
  const hasToc = (headings?.length ?? 0) > 0;

  const content = useMemo(() => {
    // カードにするのは、中身が揃っている URL の段落だけ。表に無ければ素のリンクのまま
    // 描く (取れなかったリンクが本文から消えないように)。
    const targets = new Map<Paragraph, string>();
    for (const { paragraph, url } of collectBareLinkParagraphs(node)) {
      if (cardsByUrl.has(url)) targets.set(paragraph, url);
    }

    // allowDangerousHtml で生 HTML を hast へ運べるようにし、実際に何を運ぶかは
    // keepEmbedHtml が選ぶ (既定の挙動どおり、埋め込み以外の生 HTML は捨てる)。
    const hast = toHast(node, {
      allowDangerousHtml: true,
      handlers: {
        html: keepEmbedHtml,
        paragraph: linkCardParagraph(targets),
        ...(footnoteNumbers === undefined
          ? {}
          : { footnoteReference: numberedFootnoteReference(footnoteNumbers) }),
      },
    }) as HastRoot;
    const expanded = expandRawHtml(hast);
    // sanitize がスキームを大小を区別して照合するので、その手前で揃える (#306)。
    lowercaseSchemes(expanded);
    const transformed = hastProcessor.runSync(expanded);
    applyElementTransforms(transformed, transformImageUrl, siteOrigin);
    if (firstImage === "priority") prioritizeFirstImage(transformed);
    // リンクの付け替え (press-control・外部リンクの rel) を終えてから印を付ける。
    markPreviewAnchors(transformed, siteOrigin);
    wrapMermaidBlocks(transformed);
    if (headingAnchors) appendHeadingLinks(transformed);
    else removeHeadingIds(transformed);
    /*
     * 差し込み口は見出しにリンクを足した後に空ける。どちらも根の直下しか見ないので順に
     * 依存は無いが、目次の印を数えないで済むぶん、この順のほうが読みやすい。
     */
    if (hasToc) insertInlineToc(transformed);

    const toElement = (tree: HastRoot): React.JSX.Element =>
      toJsxRuntime(tree, {
        Fragment,
        jsx,
        jsxs,
        components: {
          pre: CodeBlock,
          table: ScrollableTable,
          img: LightboxImage,
          iframe: EmbedFrame,
          a: Anchor,
          [LINK_CARD_TAG]: LinkCardSlot,
          [ALERT_TAG_NAME]: Alert,
          [MERMAID_TAG]: MermaidDiagram,
          [TOC_TAG]: InlineTableOfContents,
          [HEADING_LINK_TAG]: HeadingLink,
          [FOOTNOTE_REFERENCE_TAG]: FootnoteReference,
          [ARTICLE_LINK_TAG]: ArticleLink,
        },
      }) as React.JSX.Element;

    /*
     * 脚注の中身を、チップとドロワーに出すために取り出しておく。**変換をすべて終えた
     * 木から写す**ので、リンクも数式も画像も本文と同じ描き方になる (preview-targets.ts)。
     * 本文には足さない。出すのは読み手が触ってからで、置き場は本文の外 (PreviewLayer)。
     */
    const footnotes = new Map<string, React.ReactNode>(
      [...collectFootnoteBodies(transformed)].map(([id, body]) => [id, toElement(body)]),
    );
    keepFootnotePart(transformed, footnotePart);

    return { body: toElement(transformed), footnotes };
  }, [
    node,
    transformImageUrl,
    cardsByUrl,
    hasToc,
    siteOrigin,
    firstImage,
    footnoteNumbers,
    footnotePart,
    headingAnchors,
  ]);

  return (
    <article lang={lang} className={`mdast-prose prose max-w-none ${className ?? ""}`.trim()}>
      <LinkCardsContext value={cardsByUrl}>
        <TocHeadingsContext value={headings ?? EMPTY_HEADINGS}>
          <PreviewLayer footnotes={content.footnotes} lang={lang}>
            {content.body}
          </PreviewLayer>
        </TocHeadingsContext>
      </LinkCardsContext>
    </article>
  );
}

type InlineMathNode = Extract<PhrasingContent, { type: "inlineMath" }>;

/**
 * 文中の数式 1 つ。本文の器 (`<article>`) を置けない場所 (スライドの題など) で使う。
 *
 * 通す道は本文と同じ (同期のときに埋めた MathML を sanitize してから出す)。
 */
export function InlineMath({ node }: { readonly node: InlineMathNode }): React.JSX.Element {
  const tree = hastProcessor.runSync(toHast({ type: "root", children: [node] }) as HastRoot);
  return toJsxRuntime(tree, { Fragment, jsx, jsxs }) as React.JSX.Element;
}
