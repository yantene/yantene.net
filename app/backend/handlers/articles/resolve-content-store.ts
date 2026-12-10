import type { IContentStore } from "~/backend/domain/content";
import { ArtifactsContentStore } from "~/backend/infra/artifacts/artifacts-content-store";
import { LocalContentStore } from "~/backend/infra/local/local-content-store";

/**
 * Composition Root: env からコンテンツリポジトリの設定を解決して {@link IContentStore} を生成する。
 *
 * どのコンテンツリポジトリを読むかは cloudflare.config.ts の変数 `CONTENT_SOURCE` で環境ごとに決める
 * (ADR 0034)。存在ベースのフォールバック (secret があれば有効) は採らず、値が無いか
 * 知らない値なら throw する (fail-loud)。
 *
 * - `artifacts`: Cloudflare Artifacts。namespace / repo / branch は vars
 *   (`ARTIFACTS_NAMESPACE` / `ARTIFACTS_REPO` / `ARTIFACTS_BRANCH`)、アカウント ID と
 *   API トークンは secret (`ARTIFACTS_ACCOUNT_ID` / `ARTIFACTS_API_TOKEN`)。
 * - `local`: 手元のコンテンツリポジトリの作業ツリー (ADR 0047)。`pnpm dev` の Vite が出す口を
 *   var `LOCAL_CONTENT_URL` で指す。development だけが使う。
 */
export function resolveContentStore(env: Env): IContentStore {
  // 設定から導かれる型はただの文字列なので、知らない値はここで落とす。
  const source: string = env.CONTENT_SOURCE;
  if (source === "artifacts") return resolveArtifacts(env);
  if (source === "local") return resolveLocal(env);
  throw new Error(
    `CONTENT_SOURCE must be "artifacts" or "local" to read content (got ${JSON.stringify(source)}).`,
  );
}

function resolveLocal(env: Env): IContentStore {
  return new LocalContentStore({ baseUrl: readSecret(env, "LOCAL_CONTENT_URL") });
}

function resolveArtifacts(env: Env): IContentStore {
  const accountId = readSecret(env, "ARTIFACTS_ACCOUNT_ID");
  const token = readSecret(env, "ARTIFACTS_API_TOKEN");
  return new ArtifactsContentStore({
    accountId,
    namespace: env.ARTIFACTS_NAMESPACE,
    repo: env.ARTIFACTS_REPO,
    branch: env.ARTIFACTS_BRANCH,
    getAuthToken: () => Promise.resolve(token),
  });
}

/** 環境によって置いたり置かなかったりする secret と変数。型の上では無いこともある値になる。 */
type OptionalSetting = "LOCAL_CONTENT_URL" | "ARTIFACTS_ACCOUNT_ID" | "ARTIFACTS_API_TOKEN";

/** 名前で引いて、空なら throw する (secure by default)。 */
function readSecret(env: Env, name: OptionalSetting): string {
  const value: unknown = env[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${name} is required to read content from ${env.CONTENT_SOURCE}.`);
  }
  return value;
}
