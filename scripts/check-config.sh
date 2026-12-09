#!/usr/bin/env bash
#
# 全環境の Cloudflare Workers 設定を「ビルド → cf deploy --prebuilt --dry-run」で検証する。
#
# cloudflare.config.ts は mode ごとに 1 つの設定を返す。mode の名前は環境の名前と同じ。dry-run はビルド成果物 (.cloudflare/output) を読むだけで、
# 認証も API 呼び出しも要らない。
set -euo pipefail

for mode in development staging production; do
  echo "==> ${mode}"
  pnpm exec vp build --mode "${mode}"
  # 成果物がこの mode のものか確かめる。古い成果物を dry-run して通ったことにしない。
  grep -q "\"mode\":\"${mode}\"" .cloudflare/output/v1/config.json
  pnpm exec cf deploy --prebuilt --dry-run
done

echo "✓ development / staging / production の設定を検証した"
