import type { ReactNode } from "react";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import { IconSlider } from "./icon-slider";
import { PROFILE_PHOTO } from "~/lib/profile-fallback";
import { SocialLinks } from "~/frontend/components/social/social-links";

/** このサイトで名乗っている名前。題に出す。 */
const HANDLE = "やんてね";
const HANDLE_EN = "yantene";

interface ProfileMastheadProps {
  readonly profile: PublicProfile;
  /** 題の下に出す導入 (「吉田 周平は、日本の Web 開発者」の定義文)。渡さなければ出さない。 */
  readonly lede?: ReactNode;
  /** 目次。導入の下、情報の箱の左に置く。渡さなければ出さない。 */
  readonly toc?: ReactNode;
  /**
   * 情報の箱に入れる基本データ (生誕・出身・職業の表)。渡さなければ表の欄ごと出さない。
   * 箱そのもの (絵・出ていく先) は常に出る。
   */
  readonly children?: ReactNode;
}

/**
 * /about の名乗り。百科事典の人物記事の頭に倣い、左に題と定義文と目次、右肩に情報の箱を
 * 置く (デザインシステムの面。design-system/tokens.css)。
 *
 * ProfileCard と同じく、このページの h-card を兼ねる。**印 (p-name / u-url / u-photo) は
 * ProfileCard と同じものを同じ値で置く。** 短い自己紹介 (p-note) は置かない。トップに
 * 出している文なので、このページでは繰り返さない。 題は「やんてね」で、
 * 機械が読む p-name は本名 (displayName) のまま sr-only で持つ。
 */
export function ProfileMasthead({
  profile,
  lede,
  toc,
  children,
}: ProfileMastheadProps): React.JSX.Element {
  return (
    <div className="about-masthead h-card">
      <div className="about-masthead-name">
        {/*
          題は本名ではなく「やんてね」。このサイトで名乗っている名前で、読み手が知っているのも
          こちら。本名は右の情報の箱に「本名」の欄として書く (コンテンツの表)。欧文の綴りは
          脇に小さく添える。**書体は和文と同じもの (本文の書体)。**
          機械が読む p-name は本名 (displayName) のまま変えず、題の外に sr-only で持つ。
        */}
        <h1 className="about-masthead-heading">
          <span className="about-masthead-native">{HANDLE}</span>
          <span className="about-masthead-display" aria-hidden="true" lang="en">
            {HANDLE_EN}
          </span>
        </h1>
        <span className="sr-only p-name">{profile.displayName}</span>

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
        情報の箱。上から、歴代のアイコン (いまのものから始まる)、基本データ、出ていく先。
        機械に渡す顔は u-photo が持っている。
      */}
      <div className="about-infobox sheet-card">
        <IconSlider />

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
