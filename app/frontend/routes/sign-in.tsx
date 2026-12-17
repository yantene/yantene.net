import { redirect } from "react-router";
import type { Route } from "./+types/sign-in";
import type { CopyrightData } from "~/backend/handlers/copyright-years";
import type { JsonLdData, PageMetaBase } from "~/frontend/lib/page-meta";
import { currentAccount } from "~/backend/handlers/auth/current-account";
import { resolveCopyrightYears } from "~/backend/handlers/copyright";
import { Footer } from "~/frontend/components/layout/footer";
import { Header } from "~/frontend/components/layout/header";
import { SignInForm } from "~/frontend/components/sign-in/sign-in-form";
import { AppLayout } from "~/frontend/layouts/app-layout";
import { MainContent } from "~/frontend/components/layout/main-content";
import { webPageJsonLd } from "~/backend/handlers/json-ld";
import { buildPageMeta, translationsFor } from "~/frontend/lib/page-meta";
import { cloudflareContext, localeRouteContext } from "~/frontend/lib/route-context";
import { signInInvalidParam } from "~/lib/constants/sign-in";

/*
 * ログインの入口 (ADR 0039)。
 *
 * **ナビには出さない。** 読み手の大半には一生関係が無い。ここへの導線はフッターの
 * Sign in / Sign out (#491) か、渡されたリンクから直接。
 */

interface SignInData extends PageMetaBase, CopyrightData, JsonLdData {
  /** 打ち間違いを弾いて戻ってきたか。 */
  readonly invalid: boolean;
}

/**
 * ログイン済みならトップへ返す。
 *
 * 入っている人にこの画面を見せる意味が無いうえ、**リンクを送り直せてしまう** (1 つの
 * アドレスに同時に生かせる本数は 3 本なので、枠を食う)。いま誰かは足元の
 * Sign out で分かる。
 */
export async function loader({
  request,
  context,
}: Route.LoaderArgs): Promise<SignInData | Response> {
  const url = new URL(request.url);

  if ((await currentAccount(context.get(cloudflareContext).env, request)) !== undefined) {
    return redirect("/");
  }

  return {
    locale: context.get(localeRouteContext),
    origin: url.origin,
    copyright: resolveCopyrightYears(),
    invalid: url.searchParams.has(signInInvalidParam),
    jsonLd: webPageJsonLd(url.origin, "/sign-in"),
  };
}

export const meta: Route.MetaFunction = ({ loaderData, location }) => {
  const { locale, origin, jsonLd } = loaderData;
  const translations = translationsFor(locale);
  return buildPageMeta({
    locale,
    origin,
    pathname: location.pathname,
    jsonLd,
    title: translations.signIn.title,
    description: translations.signIn.lead,
    /*
     * 中身ではないので検索結果に出す理由が無い。**`nofollow` は立てない** —
     * ここから先 (ヘッダーのナビ) は辿ってもらってよい。
     */
    noindex: true,
  });
};

export default function SignIn({ loaderData }: Route.ComponentProps): React.JSX.Element {
  return (
    <AppLayout tone="sheet">
      <Header />
      <MainContent className="flex flex-1 flex-col">
        <SignInForm invalid={loaderData.invalid} />
      </MainContent>
      <Footer copyright={loaderData.copyright} />
    </AppLayout>
  );
}
