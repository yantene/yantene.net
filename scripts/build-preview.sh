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

# 成果物がプレビュー用で、staging の設定で組まれていることを確かめる。プレビューの URL は
# 既定で公開されるので、違う設定で組んだものを出さない。
config=.cloudflare/output/v1/config.json
grep -q '"isPreview":true' "${config}"
grep -q '"mode":"staging"' "${config}"
