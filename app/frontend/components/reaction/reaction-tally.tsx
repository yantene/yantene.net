import { useTranslation } from "react-i18next";
import { emojiSvgPath } from "~/lib/emoji-svg";
import type { ReactionCount } from "./reaction-state";

/** 札に出す絵文字の種類の上限。溢れたぶんは種類の数だけを言う。 */
const SHOWN_KINDS = 5;

interface ReactionTallyProps {
  /** 多い順。一覧の古い応答には欄ごと無いことがあり、付いていないのと同じに扱う。 */
  readonly reactions: readonly ReactionCount[] | undefined;
}

/**
 * 記事の札に添える、付いているリアクションの並び。
 *
 * **押せない。** 札は全体が記事へのリンクなので、押す場所は記事の側 (ReactionBar) に
 * 任せて、ここは見せるだけにする。縁を付けないのも、押せる札と見分けるため。
 * リンクの中に置けるよう、器は span で組む。
 *
 * 1 つも付いていなければ何も出さない。
 */
export function ReactionTally({ reactions }: ReactionTallyProps): React.JSX.Element | null {
  const { t } = useTranslation();
  if (reactions === undefined || reactions.length === 0) return null;

  const hiddenKinds = reactions.length - SHOWN_KINDS;

  return (
    <span className="reaction-tally">
      <span className="sr-only">{t("reaction.reactionsLabel")}</span>
      {reactions.slice(0, SHOWN_KINDS).map(({ emoji, count }) => (
        <span key={emoji} className="reaction-tally-item">
          <img
            className="reaction-tally-emoji"
            src={emojiSvgPath(emoji)}
            alt={emoji}
            width={16}
            height={16}
            loading="lazy"
            decoding="async"
          />
          {count}
        </span>
      ))}
      {hiddenKinds > 0 && <span className="reaction-tally-item">+{hiddenKinds}</span>}
    </span>
  );
}
