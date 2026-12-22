# AI evaluation and contract workflow

The API does not evaluate anything. The evaluation is the contract's, unchanged.

| Step | Where | Deterministic |
|---|---|---|
| Validate input | API (early feedback), then contract (authority) | yes |
| `submit_review` | contract | yes, no model |
| Build the fixed prompt | contract | yes |
| `gl.nondet.exec_prompt` | leader, then each validator independently | no |
| Verify quotes and offsets | contract | yes |
| Compare the complete canonical result | validator function | yes, exact equality |
| Derive classification, store, hash | contract | yes |

`evaluate_review` uses `gl.vm.run_nondet_default`: a validator agrees only if its own run gives the same canonical result. Disagreement ends as `undetermined` and nothing is written. A leader that cannot produce a valid answer raises `[LLM_ERROR]` and the operation ends as `execution_failed`.

## Preservation

The contract file is unmodified (hash in the audit). There are no keyword rules, no second model, no scores and no change to policy `RG-POLICY-1`.

## Tested with

The model was **mocked** in every test: `genlayer-test` direct mode (fixture) and `glsim` (end to end). Real validator agreement has not been exercised.
