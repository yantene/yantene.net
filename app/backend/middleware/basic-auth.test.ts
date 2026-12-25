import { describe, expect, it } from "vitest";
import { createTestApp } from "~/backend/test-app";

function env(values: Record<string, unknown>): Env {
  return values as unknown as Env;
}

const required = env({ BASIC_AUTH: "required", BASIC_AUTH_USER: "u", BASIC_AUTH_PASS: "p" });

describe("conditionalBasicAuth (full app)", () => {
  it("challenges with WWW-Authenticate so browsers show the auth dialog", async () => {
    const res = await createTestApp().request("/health", {}, required);
    expect(res.status).toBe(401);
    // RFC 7235: チャレンジヘッダが無いとブラウザは BASIC 認証ダイアログを出さない。
    expect(res.headers.get("WWW-Authenticate")).toMatch(/^Basic/);
  });

  it("allows the request with correct credentials", async () => {
    const res = await createTestApp().request(
      "/health",
      { headers: { Authorization: `Basic ${btoa("u:p")}` } },
      required,
    );
    expect(res.status).toBe(200);
  });

  it("is off only when the configuration says so", async () => {
    const res = await createTestApp().request("/health", {}, env({ BASIC_AUTH: "off" }));
    expect(res.status).toBe(200);
  });

  it("ignores stray credentials when the configuration says off", async () => {
    const res = await createTestApp().request(
      "/health",
      {},
      env({ BASIC_AUTH: "off", BASIC_AUTH_USER: "u", BASIC_AUTH_PASS: "p" }),
    );
    expect(res.status).toBe(200);
  });

  // 「secret があれば有効、無ければ素通し」をやめた。secret を入れ忘れた環境
  // (作りたての Worker、secret を引き継がないプレビュー) が丸裸で公開されるため。
  it.each([
    ["no credentials", { BASIC_AUTH: "required" }],
    ["no password", { BASIC_AUTH: "required", BASIC_AUTH_USER: "u" }],
    ["no user", { BASIC_AUTH: "required", BASIC_AUTH_PASS: "p" }],
    ["empty credentials", { BASIC_AUTH: "required", BASIC_AUTH_USER: "", BASIC_AUTH_PASS: "" }],
  ])("refuses to serve when required but misconfigured: %s", async (_name, values) => {
    const res = await createTestApp().request(
      "/health",
      { headers: { Authorization: `Basic ${btoa("u:p")}` } },
      env(values),
    );
    expect(res.status).toBe(500);
  });

  it.each([
    ["missing", {}],
    ["unknown value", { BASIC_AUTH: "on" }],
    ["credentials alone", { BASIC_AUTH_USER: "u", BASIC_AUTH_PASS: "p" }],
  ])("refuses to serve when the policy is unreadable: %s", async (_name, values) => {
    const res = await createTestApp().request(
      "/health",
      { headers: { Authorization: `Basic ${btoa("u:p")}` } },
      env(values),
    );
    expect(res.status).toBe(500);
  });
});
