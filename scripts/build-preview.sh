#!/usr/bin/env bash
#
# Worker Preview 用にビルドする (cf previews deploy --prebuilt に渡す成果物を作る)。
#
# ⚠️ CLOUDFLARE_PREVIEW_BUILD は @cloudflare/vite-plugin が読む変数で、公式の手順には出てこない。
# 表の手段は `cf previews deploy` (--prebuilt 無し) にビルドを任せることだが、cf は React Router を
# 見つけると `react-router build` を呼び、これが --mode を受けないので staging の設定で組めない
# (cf build --mode が使えないのと同じ理由)。プラグインを上げてこの変数が効かなくなったら、
# 下の検査が落ちる。
set -euo pipefail

CLOUDFLARE_PREVIEW_BUILD=true pnpm exec vp build --mode staging

# 成果物がプレビュー用で、staging の設定で組まれ、BASIC 認証を求めることを確かめる。
# プレビューの URL は既定で公開されるので、違う設定で組んだものを出さない。
output=.cloudflare/output/v1

if ! jq -e '.buildContext.isPreview == true and .buildContext.mode == "staging"' \
  "${output}/config.json" > /dev/null; then
  echo "x プレビュー用 (staging) の成果物になっていない: $(cat "${output}/config.json")" >&2
  exit 1
fi

if ! jq -e '.env.BASIC_AUTH.value == "required"' \
  "${output}/workers/default/worker.config.json" > /dev/null; then
  echo "x プレビューの成果物が BASIC 認証を求めていない (env.BASIC_AUTH)" >&2
  exit 1
fi
