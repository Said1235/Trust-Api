#!/usr/bin/env bash
# curl + jq. Signing needs a key, so it happens locally through sign.mjs (npm install viem).
#   TRUST_API_KEY=ta_test_... OWNER_ADDRESS=0x... OWNER_PRIVATE_KEY=0x... ./quickstart.sh
set -euo pipefail
API="${TRUST_API_URL:-http://localhost:3000}"
AUTH="Authorization: Bearer $TRUST_API_KEY"
HERE="$(cd "$(dirname "$0")" && pwd)"

run() { # $1 = prepared JSON
  local id signed status
  id=$(jq -r .operation.id <<<"$1")
  signed=$(node "$HERE/sign.mjs" <<<"$1")
  curl -sS --fail-with-body -X POST "$API/v1/operations/$id/submit" -H "$AUTH" \
    -H 'Content-Type: application/json' -d "{\"signed_transaction\":\"$signed\"}" | jq -r .transaction_id
  while :; do
    sleep 5
    status=$(curl -sS --fail-with-body "$API/v1/operations/$id" -H "$AUTH" | jq -r '"\(.status) \(.result_available)"')
    echo "  $status"
    case "$status" in
      "finalized true") return 0 ;;
      execution_failed*|undetermined*|canceled*|expired*) return 1 ;;
    esac
  done
}

prepared=$(curl -sS --fail-with-body -X POST "$API/v1/reviews" -H "$AUTH" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: reg-$(date +%s)-$RANDOM" \
  -d "{\"owner\":\"$OWNER_ADDRESS\",\"subject\":\"Acme blender\",\"text\":\"Blends well. Use code SAVE20 at www.example.com before Friday!\"}")
review_id=$(jq -r .operation.review_id <<<"$prepared")
run "$prepared"

prepared=$(curl -sS --fail-with-body -X POST "$API/v1/reviews/$review_id/evaluations" -H "$AUTH" \
  -H "Idempotency-Key: eval-$(date +%s)-$RANDOM")
run "$prepared"

curl -sS --fail-with-body "$API/v1/reviews/$review_id" -H "$AUTH" | jq .
