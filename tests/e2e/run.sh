#!/usr/bin/env bash
# End-to-end run of the real stack against glsim, the local GenLayer simulator:
# HTTP API -> genlayer-js -> glsim RPC -> the unchanged ReviewGuard.py. Only the LLM is mocked.
#   pip install 'genlayer-test[sim]==0.30.0' requests eth-account      (needs curl and jq)
#   npm run e2e:glsim                  # set PYTHON=/path/to/venv/bin/python if not the default
set -euo pipefail
cd "$(dirname "$0")/../.."
PYTHON="${PYTHON:-python3}"; ROOT=$(pwd)
RPC=http://127.0.0.1:4100; API=http://localhost:3100
WORK=$(mktemp -d)
cp contracts/ReviewGuard.py "$WORK/"
cleanup() { kill -- "-${WEB:-0}" 2>/dev/null || true; kill "${SIM:-}" 2>/dev/null || true; rm -rf "$WORK"; }
trap cleanup EXIT

rpc() { curl -sS --noproxy '*' -X POST "$RPC/api" -H 'content-type: application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$2}"; }

(cd "$WORK" && exec "$PYTHON" "$ROOT/tests/e2e/glsim-v04.py" --port 4100 --chain-id 61999 --no-browser) >"$WORK/glsim.log" 2>&1 & SIM=$!
for _ in $(seq 60); do rpc eth_chainId '[]' >/dev/null 2>&1 && break; sleep 1; done

export CONTRACT_ADDRESS=$(rpc sim_deploy "{\"code_path\":\"$WORK/ReviewGuard.py\"}" | jq -r .result.contract_address)
echo "contract deployed on glsim: $CONTRACT_ADDRESS"
REPLY='```json\n{\"assessment_state\":\"ASSESSABLE\",\"findings\":[{\"reason_code\":\"PROMOTIONAL_CONTENT\",\"quote\":\"Use code SAVE20 at www.example.com\"}]}\n```'
rpc sim_installMocks "{\"llm_mocks\":{\"REVIEWGUARD-ASSESS\":\"$REPLY\"},\"strict\":true}"; echo

export GENLAYER_RPC_URL="$RPC/api" PUBLIC_BASE_URL="$API" TURSO_DATABASE_URL="${E2E_DATABASE_URL:-file:$WORK/api.db}" TRUST_API_ENV=development
export API_KEY_PEPPER=$(openssl rand -hex 32) RATE_LIMIT_READ_PER_MINUTE=600 RATE_LIMIT_WRITE_PER_MINUTE=100 LOG_LEVEL=error
unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy
setsid node_modules/.bin/next dev -p 3100 >"$WORK/web.log" 2>&1 & WEB=$!
for _ in $(seq 90); do curl -sf "$API/v1/health" >/dev/null 2>&1 && break; sleep 1; done
curl -sS "$API/v1/health"; echo

export TRUST_API_URL="$API"
export TRUST_API_KEY=$(npx tsx scripts/keys.ts create --name e2e | grep '^ta_')
export OWNER_PRIVATE_KEY=0x$(openssl rand -hex 32)
export OWNER_ADDRESS=$(node -e 'import("viem/accounts").then(v=>console.log(v.privateKeyToAccount(process.env.OWNER_PRIVATE_KEY).address))')

status=0
for run in "node examples/quickstart.mjs" "npx tsx examples/quickstart.ts" "$PYTHON examples/quickstart.py" "bash examples/quickstart.sh"; do
  echo "=== $run"
  timeout 180 $run || { status=1; echo "FAILED: $run"; tail -20 "$WORK/web.log"; tail -20 "$WORK/glsim.log"; break; }
done
echo "=== policy"; curl -sS "$API/v1/policy" | head -c 300; echo
exit $status
