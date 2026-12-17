import { useTranslation } from "react-i18next";
import { HiOutlineScale } from "react-icons/hi2";
import { Link } from "react-router";
import type { CopyrightYears } from "~/backend/handlers/copyright-years";
import { SignInState } from "./sign-in-state";

interface FooterProps {
  /**
   * 著作権表示に出す期間。ここで時計を読まず loader が決めた値を受け取るのは、
   * SSR とクライアントで必ず同じ年を出すため (理由は handlers/copyright.ts にある)。
   */
  readonly copyright: CopyrightYears;
}

/** 折り返さない空き。並の空白と違い、ここで行が分かれない。 */
const NBSP = "\u{A0}";

/**
 * 期間を著作権表示の形に組む。同じ年なら 1 つだけ出す (「2026 – 2026」は書かない)。
 *
 * サイトの日付は ISO 8601 で書くが、ここだけは例外で、著作権表示の慣例に従う。
 * 区切りは en ダッシュ。年の範囲に使う約物で、ハイフンより意味が狭い。左右に空きを
 * 入れるのは、和文の地の文に挟まると詰めたままでは字面が繋がって見えるため。
 *
 * 空きは NBSP (U+00A0)。並の空白だと、狭い画面や文字を大きくしたときに
 * 「© 2019 –」で折れて、ダッシュが行末に取り残される。
 */
function formatCopyrightYears({ from, to }: CopyrightYears): string {
  if (from === to) return String(from);

  return `${String(from)}${NBSP}–${NBSP}${String(to)}`;
}

// ページの足元の地面。地平線を一本引くだけに留める (見た目は footer.css が持つ)。
export function Footer({ copyright }: FooterProps): React.JSX.Element {
  const { t } = useTranslation();

  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        {/*
          "Copyright" と "All rights reserved." は和文のサイトでも英語のまま置くのが
          通例なので、翻訳リソースには持たせず、名前と同じくここに直に書く。
          法的な効力はどちらにも無い (ベルヌ条約の下では書かなくても権利は生じる) が、
          誰の著作物で、いつからいつまでのものかを読み手に示す表示として出す。
        */}
        <p className="text-xs text-foreground/80">
          Copyright &copy; {formatCopyrightYears(copyright)} やんてね All rights reserved.
        </p>
        {/*
          全ページの足元に置く常設の導線。読み終えて出ていく場所に、何の上に立っているかを
          示す。**フィードはここには置かない。** 帯 (ヘッダー) が持っていて、足元にもう一度
          出すと同じ行き先が 1 ページに 2 つ並ぶ。
        */}
        {/*
          名前を与える。ヘッダーにも nav があるので、無名のままだと支援技術の
          ランドマーク一覧に「navigation」が 2 つ並び、どちらがどこか区別できない。
        */}
        <nav aria-label={t("footer.navLabel")} className="site-footer-links">
          {/*
            絵文字と書体の帰属はライセンスのページが持つ。CC BY 4.0 は、媒体の都合が
            あるときは帰属をまとめた場所へのリンクで条件を満たせると定めている
            (4.0 の 3(a)(2))。足元に全部を並べるより、リンク 1 本のほうが読める。
          */}
          {/* 絵の意味は文字が持つので、読み上げには渡さない。 */}
          <Link
            to="/legal"
            className="press-control inline-flex items-center gap-1.5 text-xs text-foreground/80 underline-offset-4 transition-colors hover:text-primary hover:underline"
          >
            <HiOutlineScale aria-hidden="true" />
            {t("footer.legal")}
          </Link>
          {/*
            ログインの入口。**ナビには出さない**方針なので、常設の導線はここだけ
            (#490)。出ている字が Sign in か Sign out かが、そのままログイン状態の
            表示を兼ねる。
          */}
          <SignInState />
        </nav>
      </div>
    </footer>
  );
}
