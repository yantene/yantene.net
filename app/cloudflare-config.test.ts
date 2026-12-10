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

  describe("previews", () => {
    const preview = config({ mode: "staging", isPreview: true }).worker;

    it("requires BASIC auth, because preview URLs are public by default", () => {
      expect(preview.env.BASIC_AUTH).toMatchObject({ type: "text", value: "required" });
      expect(preview.env.BASIC_AUTH_USER).toMatchObject({ type: "secret" });
      expect(preview.env.BASIC_AUTH_PASS).toMatchObject({ type: "secret" });
    });

    it("takes neither the domain nor the queue consumers of staging", () => {
      expect(preview).not.toHaveProperty("domains");
      expect(preview).not.toHaveProperty("triggers");
    });

    it.each([undefined, "development", "production"])("refuses mode %s", (mode) => {
      expect(() => config({ mode, isPreview: true })).toThrow(/staging only/);
    });
  });

  it("rejects a mode it does not know", () => {
    expect(() => (config as (context: object) => unknown)({ mode: "prod" })).toThrow(
      /Unknown mode/,
    );
  });
});
