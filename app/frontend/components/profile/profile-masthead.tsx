import type { ReactNode } from "react";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import { TaglineLines } from "./tagline-lines";
import CharacterSvg from "~/frontend/assets/yantene-character.svg?react";
import { PROFILE_PHOTO } from "~/lib/profile-fallback";
import { SocialLinks } from "~/frontend/components/social/social-links";

interface ProfileMastheadProps {
  readonly profile: PublicProfile;
  /** 題のすぐ下に出す、出どころの一文 (「出典: 本人」)。 */
  readonly sourceLine: string;
  /** 題の下に出す導入 (「吉田 周平は、日本の Web 開発者」の定義文)。渡さなければ出さない。 */
  readonly lede?: ReactNode;
  /** 目次。導入の下、情報の箱の左に置く。渡さなければ出さない。 */
  readonly toc?: ReactNode;
  /**
   * 情報の箱に入れる基本データ (生誕・出身・職業の表)。渡さなければ表の欄ごと出さない。
   * 箱そのもの (絵・短い自己紹介・出ていく先) は常に出る。
   */
  readonly children?: ReactNode;
}

/**
 * /about の名乗り。百科事典の人物記事の頭に倣い、左に題と定義文と目次、右肩に情報の箱を
 * 置く (デザインシステムの面。design-system/tokens.css)。
 *
 * ProfileCard と同じく、このページの h-card を兼ねる。**印 (p-name / p-note / u-url /
 * u-photo) は ProfileCard と同じものを同じ値で置く。** 名前は見た目では和文と欧文に
 * 分かれるが、機械が読む p-name は 1 つの文字列 (displayName) のまま sr-only で持つ。
 * 分けた見た目のほうは読み上げから隠す (同じ名前が 2 回読まれる)。
 */
export function ProfileMasthead({
  profile,
  sourceLine,
  lede,
  toc,
  children,
}: ProfileMastheadProps): React.JSX.Element {
  const { nameEn } = profile.identity;

  return (
    <div className="about-masthead h-card">
      <div className="about-masthead-name">
        {/*
          題は和文の本名を大きく出す。このページは本名で探されるので、最初に目に入る字を
          本名にする。欧文の名前は脇に小さく添える。**書体は和文と同じもの (本文の書体)。**
          欧文だけ別の書体にすると、1 つの名前が 2 つの調子に割れて見える。
        */}
        <h1 className="about-masthead-heading">
          <span className="sr-only p-name">{profile.displayName}</span>
          <span className="about-masthead-native" aria-hidden="true">
            {profile.name}
          </span>
          {nameEn !== null && (
            <span className="about-masthead-display" aria-hidden="true" lang="en">
              {nameEn}
            </span>
          )}
        </h1>

        <p className="about-masthead-source">{sourceLine}</p>

        {lede !== undefined && <div className="about-masthead-lede">{lede}</div>}

        {/*
          機械に読ませるためだけの、サイト自身への参照と顔。`aria-hidden` と
          `tabIndex={-1}` は必ず対で置くこと (sr-only だけではタブ順に残り、見えない
          リンクに焦点が止まる。#287)。
        */}
        <a className="sr-only u-url" href="/" aria-hidden="true" tabIndex={-1}>
          yantene.net
        </a>
        <img className="sr-only u-photo" src={PROFILE_PHOTO} alt="" width={512} height={512} />
      </div>

      {/*
        情報の箱。上から、絵、短い自己紹介、基本データ、出ていく先。
        絵は空を切り取った窓に歩くやんてねくん。飾りなので読み上げからは隠す
        (顔は u-photo が持っている)。
      */}
      <div className="about-infobox sheet-card">
        <div className="about-masthead-figure" aria-hidden="true">
          <CharacterSvg className="about-masthead-character" />
        </div>

        <TaglineLines
          lines={profile.tagline}
          lang={profile.language}
          className="p-note about-infobox-note"
        />

        {children !== undefined && <div className="about-masthead-aside">{children}</div>}

        {profile.socials.length > 0 && (
          <SocialLinks
            links={profile.socials}
            className="about-infobox-socials"
            linkClassName="press-control text-xl"
          />
        )}
      </div>

      {toc !== undefined && <div className="about-masthead-toc">{toc}</div>}
    </div>
  );
}
