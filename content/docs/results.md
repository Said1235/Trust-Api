# Results and evidence

## Read a record

`GET /v1/reviews/{reviewId}`, scope `reviews:read`, where `reviewId` is `owner:nonce`.

- `finality=final` (default): durable state only.
- `finality=latest`: includes provisional state that an appeal can still change; `provisional` is `true`.

## Findings

Each has `reason_code`, `start_offset`, `end_offset` and `quote`. Offsets are Unicode code points, so in JavaScript slice `Array.from(text)`, not the string.

## Fingerprints

- `source_sha256`: SHA-256 of the UTF-8 text.
- `result_hash`: SHA-256 of the canonical JSON of the result.

`integrity` reports whether this server could reproduce both, and whether every quote and the classification are consistent. It shows the returned data is internally consistent. It does not show that the judgment is correct.

## Dossier

The record itself is the dossier. Use `owner:nonce` to retrieve it. Records are public on the network, so any valid key can read any record it can name.
