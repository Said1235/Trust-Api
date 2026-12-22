# Quickstart

## 1. Get what you need

- An [API key](/docs/authentication#get-a-key).
- A **throwaway** private key for Studio. A freshly generated one works, with no funds. It stays on your machine.

```bash
export TRUST_API_URL=http://localhost:3000
export TRUST_API_KEY=ta_test_...
export OWNER_PRIVATE_KEY=0x...
export OWNER_ADDRESS=0x...
```

## 2. First request

No key needed:

```bash
curl $TRUST_API_URL/v1/policy
```

Then check your key:

```bash
curl $TRUST_API_URL/v1/usage -H "Authorization: Bearer $TRUST_API_KEY"
```

## 3. Prepare a registration

```bash
curl -X POST $TRUST_API_URL/v1/reviews \
  -H "Authorization: Bearer $TRUST_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-48213-register" \
  -d "{\"owner\":\"$OWNER_ADDRESS\",\"subject\":\"Acme blender\",\"text\":\"Blends well. Use code SAVE20 at www.example.com before Friday!\"}"
```

You get `201` with `operation.id`, `operation.review_id` and `unsigned_transaction`.

## 4. Sign, submit, track

Signing cannot be done in cURL. [`examples/sign.mjs`](/docs/examples) signs the response locally:

```bash
SIGNED=$(node sign.mjs < prepared.json)
curl -X POST $TRUST_API_URL/v1/operations/$OPERATION_ID/submit \
  -H "Authorization: Bearer $TRUST_API_KEY" -H "Content-Type: application/json" \
  -d "{\"signed_transaction\":\"$SIGNED\"}"

curl $TRUST_API_URL/v1/operations/$OPERATION_ID -H "Authorization: Bearer $TRUST_API_KEY"
```

Poll every 5 seconds until `status` is `finalized` and `result_available` is `true`.

## 5. Evaluate and read

```bash
curl -X POST "$TRUST_API_URL/v1/reviews/$REVIEW_ID/evaluations" -H "Authorization: Bearer $TRUST_API_KEY"
# sign, submit and poll as above, then:
curl "$TRUST_API_URL/v1/reviews/$REVIEW_ID" -H "Authorization: Bearer $TRUST_API_KEY"
```

The complete runnable version, with retries, is in [SDKs and examples](/docs/examples).
