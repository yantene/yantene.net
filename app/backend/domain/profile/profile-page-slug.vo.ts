import type { IValueObject } from "~/backend/domain/shared";

// 下層ページのスラグは `/about/<slug>` に乗る識別子。規則は記事・作品のスラグと同じ
// (小文字英数字とハイフン)。正規表現を 1 本にまとめないのも同じ理由 (ReDoS 検知)。
const slugCharsPattern = /^[a-z0-9-]+$/;
const MAX_LENGTH = 200;

export class InvalidProfilePageSlugError extends Error {
  readonly name = "InvalidProfilePageSlugError";
}

/**
 * プロフィールの下層ページ (`/about/<slug>`) のスラグ。
 *
 * **大文字を小文字に寄せない。** 記事・作品のスラグは寄せるが、こちらはファイル名
 * (`profile/<slug>.md`) がそのまま URL になる。`Gear.md` を `gear` として通すと、
 * `gear.md` と並んだときに 2 つのファイルが 1 つの URL を取り合う。
 */
export class ProfilePageSlug implements IValueObject<ProfilePageSlug> {
  private constructor(private readonly value: string) {}

  static create(raw: string): ProfilePageSlug {
    if (raw.length === 0 || raw.length > MAX_LENGTH) {
      throw new InvalidProfilePageSlugError(
        `Profile page slug must be 1..${String(MAX_LENGTH)} characters long`,
      );
    }
    if (
      !slugCharsPattern.test(raw) ||
      raw.startsWith("-") ||
      raw.endsWith("-") ||
      raw.includes("--")
    ) {
      throw new InvalidProfilePageSlugError(
        "Profile page slug must be lowercase alphanumerics separated by single hyphens",
      );
    }
    return new ProfilePageSlug(raw);
  }

  /**
   * 読めればスラグ、読めなければ undefined。
   *
   * **握るのはスラグとして読めなかったときだけで、それ以外の失敗は投げる** (記事・作品の
   * スラグと同じ作法。#291)。
   */
  static parse(raw: string): ProfilePageSlug | undefined {
    try {
      return this.create(raw);
    } catch (error) {
      if (error instanceof InvalidProfilePageSlugError) return undefined;
      throw error;
    }
  }

  toString(): string {
    return this.value;
  }

  equals(other: ProfilePageSlug): boolean {
    return this.value === other.value;
  }

  toJSON(): string {
    return this.value;
  }
}

/** 下層ページの URL のパス。 */
export function profilePagePath(slug: string): string {
  return `/about/${slug}`;
}
