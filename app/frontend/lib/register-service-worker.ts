/**
 * Service Worker を登録する。
 *
 * 登録は inline script ではなくここから行う。CSP が `script-src 'self'` + nonce で
 * inline を許していないため (ADR 0007)。Service Worker 自体の方針は ADR 0010 を参照。
 *
 * 失敗しても読む分にはまったく困らないので、握って記録だけ残す。開発中は登録せず、
 * 居残っているものがあれば片づける (`removeLeftover`)。
 */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in globalThis.navigator)) return;
  if (import.meta.env.DEV) {
    void removeLeftover();
    return;
  }

  /*
   * 読み込みが落ち着いてから登録する。最初の描画と登録の通信がぶつからないようにするため。
   *
   * ただし load を待つだけでは足りない。このモジュールはスクリプトとして遅れて読まれるので、
   * ここに来た時点で load が終わっていることがある。その場合リスナーは二度と呼ばれないので、
   * 済んでいるなら即座に登録する。
   */
  if (document.readyState === "complete") {
    register();
    return;
  }
  globalThis.addEventListener("load", register, { once: true });
}

function register(): void {
  void globalThis.navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
    console.error("failed to register the service worker", error);
  });
}

/**
 * 開発サーバーに居残った Service Worker を、蓄えごと片づける。
 *
 * `pnpm run preview` などで同じポートを開くと、本番の Service Worker がブラウザに残る。
 * それは `.svg` を中身の変わらない画像として蓄えるが、開発サーバーの `.svg?import&react` は
 * JavaScript で、古い React を指したまま返り続ける。結果、ページ全体の hydration が落ちる。
 */
async function removeLeftover(): Promise<void> {
  const { serviceWorker } = globalThis.navigator;
  const registrations = await serviceWorker.getRegistrations();
  if (registrations.length === 0) return;

  await Promise.all(registrations.map(async (registration) => registration.unregister()));
  const keys = await globalThis.caches.keys();
  await Promise.all(keys.map(async (key) => globalThis.caches.delete(key)));
  // いま開いているページには古い蓄えが混ざっているので、読み直す。
  globalThis.location.reload();
}
