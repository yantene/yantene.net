#!/usr/bin/env bash
set -euo pipefail

if ! command -v jq &> /dev/null; then
  echo "Error: jq is required but not installed. Please install jq."
  exit 1
fi

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <database_id> [cf flags...]"
  echo "  e.g. $0 00000000-0000-4000-8000-000000000000 --local"
  exit 1
fi

# 1 番目を DB の id として取り出し、残りは cf d1 raw へそのまま透過する。
# ⚠️ cf は --local を付けない限りリモートの DB に当たる (wrangler とは既定が逆)。
DB_ID="$1"
shift
cf_args=("$@")

tables=$(pnpm exec cf d1 raw "$DB_ID" \
  "${cf_args[@]}" \
  --sql "SELECT name FROM sqlite_master WHERE type='table';" \
  | jq -r ".[0].results.rows[][0]")

statements="PRAGMA foreign_keys = OFF;"
for table in $tables; do
  if [[ $table != _cf_* && $table != "sqlite_sequence" ]]; then
    statements+=" DROP TABLE IF EXISTS \"$table\";"
  fi
done
statements+=" DELETE FROM sqlite_sequence;"

pnpm exec cf d1 raw "$DB_ID" "${cf_args[@]}" --sql "$statements" > /dev/null

echo "All tables dropped (except _cf_* and sqlite_sequence) from database '$DB_ID'."
