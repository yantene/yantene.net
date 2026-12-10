/**
 * この環境に BASIC 認証をかけるかどうか。`cloudflare.config.ts` の変数 `BASIC_AUTH` が決める。
 *
 * **secret があるかどうかでは決めない。** 「あれば有効、無ければ素通し」にすると、secret を
 * 入れ忘れた環境 (作りたての Worker、secret を引き継がないプレビュー) が、誰にも気づかれずに
 * 丸裸で公開される。
 */
export type BasicAuthPolicy = "required" | "off";

/**
 * 設定を読む。読めない値 (未設定を含む) は throw する。
 *
 * どちらかに倒さないのは、倒した先が「かけない」なら公開され、「かける」なら secret の無い
 * 環境で理由の分からない 401 になるため。設定の間違いは設定の間違いとして落とす。
 */
export function readBasicAuthPolicy(env: Env): BasicAuthPolicy {
  const value: unknown = env.BASIC_AUTH;
  if (value === "required" || value === "off") return value;
  throw new Error(`BASIC_AUTH must be "required" or "off" (got ${JSON.stringify(value)}).`);
}

/**
 * 応答が BASIC 認証の内側から出ていくか。クロールの可否と共有キャッシュの可否を決めるのに使う。
 *
 * 読めない値は内側として扱う (クロールさせない、共有キャッシュに載せない)。こちらは倒した先が
 * 安全側なので throw しない。
 */
export function isBehindBasicAuth(env: Env): boolean {
  return (env.BASIC_AUTH as unknown) !== "off";
}
