import autumn from "~/frontend/assets/profile-icons/autumn.svg";
import flat from "~/frontend/assets/profile-icons/flat.webp";
import illustrated from "~/frontend/assets/profile-icons/illustrated.webp";
import outlined from "~/frontend/assets/profile-icons/outlined.webp";
import pastel from "~/frontend/assets/profile-icons/pastel.svg";
import photoSticker from "~/frontend/assets/profile-icons/photo-sticker.webp";
import simplified from "~/frontend/assets/profile-icons/simplified.svg";
import summer from "~/frontend/assets/profile-icons/summer.svg";
import traced from "~/frontend/assets/profile-icons/traced.webp";
import winter from "~/frontend/assets/profile-icons/winter.svg";

export interface PastIcon {
  /** 翻訳リソース (`about.icons.<id>`) の鍵を兼ねる。 */
  readonly id:
    | "photoSticker"
    | "traced"
    | "illustrated"
    | "outlined"
    | "flat"
    | "summer"
    | "autumn"
    | "winter"
    | "simplified"
    | "pastel";
  readonly src: string;
  /** 使い始めた日 (ISO 8601)。終わりは、次のアイコンを使い始めた日になる。 */
  readonly from: string;
}

/**
 * これまでのアイコン。**古い順。** いまのアイコン (歩くやんてねくん) はここに入れず、
 * 並べる側が末尾に足す。足すときは正方形の絵を
 * `assets/profile-icons/` に置く (ベクタは svg、ラスタは webp)。
 *
 * 日付の出どころは、替えたときの本人のツイート、github.com/yantene/icons の履歴、
 * Wayback Machine に残る X と GitHub のプロフィール。`traced` と `illustrated` と `simplified` の
 * 始まりは X に画像を上げた日。`illustrated` の絵は 2013-11-03 に背景を消したあとの版。
 * `photoSticker` は写真を取り込んだ日、`pastel` は絵を作った日を始まりとする。
 */
export const PAST_ICONS: readonly PastIcon[] = [
  { id: "photoSticker", src: photoSticker, from: "2011-12-20" },
  { id: "traced", src: traced, from: "2012-09-28" },
  { id: "illustrated", src: illustrated, from: "2013-05-05" },
  { id: "outlined", src: outlined, from: "2014-02-19" },
  { id: "flat", src: flat, from: "2014-07-22" },
  { id: "summer", src: summer, from: "2015-07-18" },
  { id: "autumn", src: autumn, from: "2015-09-13" },
  { id: "winter", src: winter, from: "2015-12-27" },
  { id: "simplified", src: simplified, from: "2021-07-30" },
  { id: "pastel", src: pastel, from: "2023-08-30" },
];

/** いまのアイコンを使い始めた日。 */
export const CURRENT_ICON_FROM = "2026-09-06";
