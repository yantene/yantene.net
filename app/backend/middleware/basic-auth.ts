import { basicAuth } from "hono/basic-auth";
import { readBasicAuthPolicy } from "~/backend/basic-auth-policy";
import type { MiddlewareHandler } from "hono";

function isFilled(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/**
 * 設定が求める環境にだけ BASIC 認証をかける。
 *
 * かけると決まっている環境で資格情報が無ければ、素通しにせず throw する (500)。
 * 設定そのものが読めないときも同じ。
 */
export const conditionalBasicAuth: MiddlewareHandler = async (context, next) => {
  const env = context.env as Env;
  if (readBasicAuthPolicy(env) === "off") {
    await next();
    return;
  }

  const user: unknown = env.BASIC_AUTH_USER;
  const pass: unknown = env.BASIC_AUTH_PASS;
  if (!isFilled(user) || !isFilled(pass)) {
    throw new Error("BASIC_AUTH is required but BASIC_AUTH_USER / BASIC_AUTH_PASS are not set.");
  }

  const middleware = basicAuth({ username: user, password: pass });
  await middleware(context, next);
};
