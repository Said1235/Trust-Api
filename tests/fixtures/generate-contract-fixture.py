"""Regenerates contract-direct.json by running the real contract (LLM mocked) with genlayer-test direct mode.

    pip install genlayer-test==0.30.0
    cp contracts/ReviewGuard.py tests/fixtures/generate-contract-fixture.py /tmp/rg/ && cd /tmp/rg
    mv generate-contract-fixture.py test_fixture.py && pytest -q test_fixture.py
"""
import json

def test_dump(direct_vm, direct_deploy, direct_alice):
    c = direct_deploy("ReviewGuard.py")
    direct_vm.sender = direct_alice
    text = "Great blender 😀 — visit http://promo.example now! Café quality, works well."
    key = c.submit_review("Acme blender", "fx-1", text)
    owner = key.split(":")[0]
    submitted = c.get_review(owner, "fx-1")
    direct_vm.mock_llm(r"REVIEWGUARD-ASSESS", "```json\n" + json.dumps({"assessment_state":"ASSESSABLE","findings":[{"reason_code":"PROMOTIONAL_CONTENT","quote":"visit http://promo.example now"}]}) + "\n```")
    c.evaluate_review(owner, "fx-1")
    evaluated = c.get_review(owner, "fx-1")
    missing = c.get_review(owner, "nope")
    policy = c.get_policy()
    with direct_vm.expect_revert("NONCE_USED"):
        c.submit_review("Acme blender", "fx-1", text)
    with direct_vm.expect_revert("ALREADY_EVALUATED"):
        c.evaluate_review(owner, "fx-1")
    json.dump(dict(submitted=submitted, evaluated=evaluated, missing=missing, policy=policy), open("fixture.json","w"), ensure_ascii=False, indent=1)
