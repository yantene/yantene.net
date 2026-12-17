import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sampleProfile } from "./profile-fixture";
import { ProfileMasthead } from "./profile-masthead";
import type { PublicProfile } from "~/backend/handlers/profile/profile-view";
import { PROFILE_PHOTO } from "~/lib/profile-fallback";

/*
 * /about の名乗りが持つ h-card の形。ProfileCard から引き継いだ印なので、同じ値で
 * 置かれていることをここで固定する (壊れても画面には何も出ず、橋が架からなくなるだけ)。
 */
const profile: PublicProfile = {
  ...sampleProfile,
  name: "吉田 周平",
  displayName: "吉田 周平 (Shuhei YOSHIDA)",
  identity: { ...sampleProfile.identity, nameEn: "Shuhei YOSHIDA" },
};

function renderMasthead(children?: React.ReactNode): HTMLElement {
  const { container } = render(
    <ProfileMasthead profile={profile} sourceLine="出典: 本人">
      {children}
    </ProfileMasthead>,
  );
  return container;
}

function marked(container: HTMLElement, className: string): Element[] {
  return [...container.querySelectorAll(`:scope .${className}`)];
}

describe("ProfileMasthead の microformats2", () => {
  it("h-card を 1 つ置く", () => {
    expect(marked(renderMasthead(), "h-card")).toHaveLength(1);
  });

  it("名前は 1 つの文字列で持たせる", () => {
    // 見た目は欧文と和文に分かれるが、機械が読む名前は分けない。
    const names = marked(renderMasthead(), "p-name");
    expect(names).toHaveLength(1);
    expect(names[0]?.textContent).toBe(profile.displayName);
  });

  it("分けて見せる名前は読み上げから隠す", () => {
    const heading = renderMasthead().querySelector("h1");
    const visible = [...(heading?.children ?? [])].filter(
      (child) => !child.classList.contains("p-name"),
    );
    expect(visible.length).toBeGreaterThan(0);
    for (const part of visible) expect(part.getAttribute("aria-hidden")).toBe("true");
  });

  it("顔・サイトを持たせる", () => {
    const container = renderMasthead();

    const [photo] = marked(container, "u-photo");
    expect(photo?.getAttribute("src")).toBe(PROFILE_PHOTO);
    expect(photo?.getAttribute("alt")).toBe("");

    const [url] = marked(container, "u-url");
    expect(url?.getAttribute("href")).toBe("/");
    expect(url?.getAttribute("aria-hidden")).toBe("true");
    expect(url?.getAttribute("tabindex")).toBe("-1");
  });

  /* 短い自己紹介はトップに出している文なので、/about では繰り返さない。 */
  it("短い自己紹介は出さない", () => {
    const container = renderMasthead();

    expect(marked(container, "p-note")).toHaveLength(0);
    expect(container.textContent).not.toContain("東京で Web 開発者をやっています。");
  });

  it("相互リンクのある先にだけ rel=me を付ける", () => {
    const me = [...renderMasthead().querySelectorAll(':scope a[rel~="me"]')].map((link) =>
      link.getAttribute("href"),
    );
    expect(me).toEqual(profile.socials.filter((social) => social.isMe).map((social) => social.url));
  });

  it("脇の欄は、渡されたときだけ出す", () => {
    expect(renderMasthead().querySelector(".about-masthead-aside")).toBeNull();
    expect(renderMasthead(<p>導入</p>).querySelector(".about-masthead-aside")).not.toBeNull();
  });
});
