import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { registerServiceWorker } from "./register-service-worker";

// Vitest では import.meta.env.DEV が立つので、開発中の振る舞いを確かめることになる。
function stubBrowser(registrations: readonly { unregister: () => Promise<boolean> }[]): {
  readonly register: Mock;
  readonly reload: Mock;
  readonly deleteCache: Mock;
} {
  const register = vi.fn();
  const reload = vi.fn();
  const deleteCache = vi.fn(async () => true);
  vi.stubGlobal("navigator", {
    serviceWorker: { register, getRegistrations: async () => registrations },
  });
  vi.stubGlobal("caches", { keys: async () => ["assets-v3", "pages-v3"], delete: deleteCache });
  vi.stubGlobal("location", { reload });
  return { register, reload, deleteCache };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("開発中の Service Worker", () => {
  it("居残ったものを蓄えごと片づけて読み直し、新しくは登録しない", async () => {
    const unregister = vi.fn(async () => true);
    const { register, reload, deleteCache } = stubBrowser([{ unregister }]);

    registerServiceWorker();

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledOnce();
    });
    expect(unregister).toHaveBeenCalledOnce();
    expect(deleteCache.mock.calls).toEqual([["assets-v3"], ["pages-v3"]]);
    expect(register).not.toHaveBeenCalled();
  });

  it("居残りが無ければ何もしない (読み直しが繰り返されない)", async () => {
    const { reload, deleteCache } = stubBrowser([]);

    registerServiceWorker();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(reload).not.toHaveBeenCalled();
    expect(deleteCache).not.toHaveBeenCalled();
  });
});
