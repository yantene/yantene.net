import { describe, expect, it } from "vitest";
import config from "../cloudflare.config";

type WorkerEnv = ReturnType<typeof config>["worker"]["env"];

function envOf(mode: string | undefined): WorkerEnv {
  const resolved = config({ mode, isPreview: false });
  return resolved.worker.env;
}

/**
 * ⚠️ staging の BASIC 認証は外さない (CLAUDE.md)。設定から外れたら、ここで落とす。
 * 画面には何も出ない変更なので、テストでしか気づけない。
 */
describe("cloudflare.config.ts", () => {
  it("requires BASIC auth on staging and declares its credentials", () => {
    const env = envOf("staging");
    expect(env.BASIC_AUTH).toMatchObject({ type: "text", value: "required" });
    expect(env.BASIC_AUTH_USER).toMatchObject({ type: "secret" });
    expect(env.BASIC_AUTH_PASS).toMatchObject({ type: "secret" });
  });

  it.each(["development", "production"])("turns BASIC auth off on %s", (mode) => {
    const env = envOf(mode);
    expect(env.BASIC_AUTH).toMatchObject({ type: "text", value: "off" });
    expect(env.BASIC_AUTH_USER).toBe(false);
  });

  it.each([undefined, "development", "staging", "production"])(
    "says something about BASIC auth in mode %s",
    (mode) => {
      expect(envOf(mode).BASIC_AUTH).toBeTruthy();
    },
  );

  it("rejects a mode it does not know", () => {
    expect(() => (config as (context: object) => unknown)({ mode: "prod" })).toThrow(
      /Unknown mode/,
    );
  });
});
