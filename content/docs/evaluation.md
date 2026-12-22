# AI evaluation

`POST /v1/reviews/{reviewId}/evaluations`, scope `reviews:write`, no body. Then sign, submit and track as for registration. The signer must be the owner.

## What happens

1. The contract builds a fixed prompt with the four indicators and your review as data.
2. The leader validator runs its model, which may only propose literal quotes.
3. The contract keeps quotes that really occur in the text and discards the rest.
4. Other validators repeat the evaluation with their own models and agree only if the whole result matches.
5. The contract derives the classification from the findings. The model never chooses it.

Trust API does not call any model itself and does not name one: each validator runs its own.

## Indicators

`INTERNAL_CONTRADICTION`, `PROMOTIONAL_CONTENT`, `SPAM_LIKE_CONTENT`, `OFF_TOPIC_CONTENT`. At most four findings, one per indicator, each quoting 8 to 200 characters.

## Classification

| Value | Meaning |
|---|---|
| `SUSPICIOUS_INDICATORS` | at least one finding |
| `NO_CLEAR_SIGNAL` | nothing found; not proof of authenticity |
| `INSUFFICIENT_CONTEXT` | the text is too thin to judge |

There are no scores or confidence percentages. An evaluated record cannot be evaluated again.
