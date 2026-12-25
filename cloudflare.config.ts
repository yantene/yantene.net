import { bindings, defineConfig, triggers } from "cf/config";

/**
 * デプロイ先の環境。Vite の mode がそのまま環境の名前になる (cf の流儀)。
 *
 * | コマンド                              | mode          |
 * | ------------------------------------- | ------------- |
 * | `vp dev`                              | `development` |
 * | `vp build` / `cf deploy`              | `production`  |
 * | `--mode staging` を付けたもの         | `staging`     |
 * | `cf d1 ...` などの API コマンド       | 無し          |
 *
 * ⚠️ **mode を付けないビルドは production の設定になる。** 手元で development の設定を
 * ビルドしたいときは `--mode development` を付ける (`pnpm run preview` がそうしている)。
 *
 * API コマンドも、mode を渡さずにこのファイルを評価する。mode が無いので
 * development に倒す。知らない mode は、黙ってどれかに倒さずに落とす (fail-loud)。
 */
type Environment = "development" | "staging" | "production";

function environmentOf(mode: string | undefined): Environment {
  switch (mode) {
    case undefined:
    case "development": {
      return "development";
    }
    case "staging": {
      return "staging";
    }
    case "production": {
      return "production";
    }
    default: {
      throw new Error(`Unknown mode "${mode}". Use one of: development, staging, production.`);
    }
  }
}

/**
 * 環境ごとに違う名前と id。ある環境にしか置かないもの (ドメイン、queue、secret の一部) は
 * 下の設定の中で環境を見て分けている。
 */
const RESOURCES = {
  development: {
    workerName: "yantene",
    // development はローカルで模擬されるので、実在する id ではない。D1 の id は UUID v4 の
    // 形でないと cf d1 migrations apply が弾く (全部 0 は通らない)。
    d1Id: "00000000-0000-4000-8000-000000000000",
    sessionsId: "00000000000000000000000000000000",
    rateLimitNamespace: "1001",
    // 手元から production のリポジトリを読まないよう staging 側を指す。
    artifactsRepo: "yantene-staging",
    basicAuth: false,
  },
  staging: {
    workerName: "yantene-staging",
    d1Id: "a49de19e-eb9c-48f6-bbb4-67e7839e1b49",
    sessionsId: "2ef09db83bcb407198426e0c14f766b7",
    rateLimitNamespace: "1002",
    // 環境ごとに別のリポジトリを読む。push の購読は 1 リポジトリに 1 つしか
    // 張れないので、同じリポジトリを両環境から自動同期できない。
    artifactsRepo: "yantene-staging",
    // ⚠️ **外さないこと。** 公開ドメインに出しているので、外すと公開前の姿が読める。
    basicAuth: true,
  },
  production: {
    workerName: "yantene-production",
    d1Id: "32bddf3b-622f-4fb7-ad09-bafdb8f2dda7",
    sessionsId: "4710c1549b9c40ba97e0c05131caff53",
    rateLimitNamespace: "1003",
    artifactsRepo: "yantene-production",
    basicAuth: false,
  },
} as const satisfies Record<Environment, unknown>;

/**
 * コンテンツリポジトリの push を受ける queue の consumer (ADR 0035)。
 * development には無い (手元は作業ツリーを読むので push が来ない)。
 */
function contentEventConsumers(
  environment: "staging" | "production",
): ReturnType<typeof triggers.queue>[] {
  const queue = `yantene-${environment}-content-events`;
  return [
    triggers.queue({
      name: queue,
      // **同時に走らせない。** refresh は「コンテンツリポジトリのいまの姿」を
      // D1 / R2 に写す処理なので、並行させると先に読んだ側が後から書き、古い姿で
      // 固まる。直列なら 2 回目は 1 回目が書き終わってから最新を読み直すので、
      // 最後の push が必ず反映される。
      maxConcurrency: 1,
      maxBatchSize: 10,
      maxBatchTimeout: 5,
      maxRetries: 3,
      // 3 回落ちたメッセージの行き先。ここが無いと黙って消え、push しても同期
      // されないことに誰も気づけない (ADR 0035)。
      deadLetterQueue: `${queue}-dlq`,
    }),
    triggers.queue({
      // 落ちた push を記録に残すだけの consumer。同期はやり直さない。
      // 名前の末尾 "-dlq" で workers/app.ts が振り分ける。
      name: `${queue}-dlq`,
      maxConcurrency: 1,
      maxBatchSize: 10,
      maxBatchTimeout: 5,
      maxRetries: 0,
    }),
  ];
}

/**
 * Workers AI を繋ぐか。staging と production は必ず繋ぐ。
 * 手元で関連記事を触るときは `REMOTE_AI=1 pnpm dev` で繋ぐ (`cf auth login` が要る)。
 */
function usesWorkersAi(environment: Environment): boolean {
  return environment !== "development" || process.env.REMOTE_AI === "1";
}

export default defineConfig((ctx) => {
  const environment = environmentOf(ctx.mode);
  const resources = RESOURCES[environment];
  const { isPreview } = ctx;
  // プレビューは繋いだ先の D1 / R2 / KV を本体と共有する。production に繋いだプレビューは
  // 公開中のデータを書き換えられるので、作らせない。
  if (isPreview && environment !== "staging") {
    throw new Error(`Previews are built with --mode staging only (got "${environment}").`);
  }
  // プレビューの URL は既定で公開される。どの環境の設定で組んでも BASIC 認証を求める。
  const basicAuth = isPreview || resources.basicAuth;

  return {
    worker: {
      name: resources.workerName,
      compatibilityDate: "2026-01-27",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "./workers/app.ts",
      observability: {
        enabled: true,
      },
      // staging は workers.dev も残す。PR ごとの preview が URL を workers.dev 上に作るため。
      // production は開かない。同じ内容が 2 つの URL で引けると、検索エンジンから見て
      // 重複コンテンツになるため。
      // バージョンごとの URL (previewUrls) も同じ線引きで、黙って既定に任せない。
      ...(environment === "staging" && { workersDev: true, previewUrls: true }),
      ...(environment === "production" && { workersDev: false, previewUrls: false }),
      // staging は BASIC 認証があるので、公開ドメインに出しても中身は見えない。
      // プレビューはドメインも queue の consumer も持たない (本体のものを奪わせない)。
      // push での同期はプレビューでは走らない。
      ...(environment === "staging" && !isPreview && { domains: ["staging.yantene.net"] }),
      ...(environment === "production" && { domains: ["yantene.net"] }),
      ...(environment !== "development" &&
        !isPreview && { triggers: contentEventConsumers(environment) }),
      env: {
        // secret。値は Cloudflare 側に置く (cf workers secrets update)。手元は .dev.vars。
        // ⚠️ **ここに宣言していない secret は、手元の .dev.vars に書いても Worker に渡らない。**
        // secret を足したら必ずここにも足すこと。
        //
        // 同期エンドポイント (POST /api/v1/refresh) の保護。
        REFRESH_SECRET: bindings.secret(),
        // BASIC 認証 (アプリの認証とは独立した層)。かける環境は上の RESOURCES の basicAuth が
        // 決める (プレビューは常にかける)。かけると決めた環境に資格情報が無ければ、
        // 素通しにせず落とす。
        BASIC_AUTH: bindings.text(basicAuth ? "required" : "off"),
        BASIC_AUTH_USER: basicAuth && bindings.secret(),
        BASIC_AUTH_PASS: basicAuth && bindings.secret(),
        // コンテンツリポジトリ (Cloudflare Artifacts) の読み取り (ADR 0034)。手元は作業ツリーを
        // 読むので要らない。手元から Artifacts を読みたいときは、この条件を外して .dev.vars に置く。
        ARTIFACTS_ACCOUNT_ID: environment !== "development" && bindings.secret(),
        ARTIFACTS_API_TOKEN: environment !== "development" && bindings.secret(),
        APP_ENV: bindings.text(environment),
        // どのコンテンツリポジトリを読むか (ADR 0034)。無い値・知らない値なら refresh が
        // throw する (fail-loud)。手元は作業ツリーを読む (ADR 0047)。
        CONTENT_SOURCE: bindings.text(environment === "development" ? "local" : "artifacts"),
        // `pnpm dev` の Vite が作業ツリーを出す口 (vite/content-bridge.ts)。dev サーバーの
        // ポートを変えたら合わせる。読む先は環境変数 CONTENT_DIR (既定は content/)。
        LOCAL_CONTENT_URL:
          environment === "development" && bindings.text("http://localhost:5173/__content"),
        // Cloudflare Artifacts (コンテンツリポジトリ) の参照。手元では CONTENT_SOURCE を
        // "artifacts" に替えたときだけ使う。アカウント ID と API トークン (Artifacts > Read) は
        // 上の secret で与える。
        ARTIFACTS_NAMESPACE: bindings.text("yantene"),
        ARTIFACTS_REPO: bindings.text(resources.artifactsRepo),
        ARTIFACTS_BRANCH: bindings.text("main"),
        // ログイン (ADR 0039)。ここに書いたアドレスだけが入れて、管理者として扱われる。
        // リアクションの通知 (#593) の宛先も兼ねる。
        ADMIN_EMAIL: bindings.text("contact@yantene.net"),
        // メールの差出人。送信専用のサブドメインで、返信は受け取らない。
        MAIL_FROM: bindings.text("no-reply@mail.yantene.net"),
        // マイグレーションは ./migrations (cf d1 migrations apply の既定の場所) に置く。
        D1: bindings.d1({
          name: `yantene-${environment}`,
          id: resources.d1Id,
        }),
        // KV: 読み手のセッション (ADR 0011)。
        SESSIONS: bindings.kv({
          id: resources.sessionsId,
        }),
        // R2: パース済み MDAST と画像アセットのキャッシュ (ADR 0005)。
        R2: bindings.r2({
          name: `yantene-${environment}`,
        }),
        // Email Sending: マジックリンク (ADR 0039) とリアクションの通知 (#593) の配信。
        // 送信元のドメインは先に Email Sending を有効にしておくこと。
        EMAIL: bindings.sendEmail({}),
        // Workers AI: 記事のベクトル (関連記事の並び)。モデルは infra 側が持つ。
        // 手元で動く版が無く、置くと dev サーバーが起動のたびにリモートへ繋ぎに行き、
        // ログインを求める。使うのは関連記事のベクトルを作るときだけなので、手元では既定で外す。
        AI: usesWorkersAi(environment) && bindings.ai({}),
        // Rate Limiting: ログインの依頼の連打を止める (ADR 0039)。**窓は 10 秒か 60 秒しか
        // 選べない**ので、担えるのは瞬間的な連打まで。受信箱を埋めさせない側の上限は
        // 生きているトークンの本数で別に持つ。namespace は環境ごとに分ける。
        RATE_LIMIT: bindings.rateLimit({
          namespace: resources.rateLimitNamespace,
          simple: {
            limit: 5,
            period: 60,
          },
        }),
      },
    },
  };
});
