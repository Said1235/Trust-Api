"""Trust API quickstart in Python: register, evaluate, read.

    pip install requests eth-account
    TRUST_API_KEY=ta_test_... OWNER_PRIVATE_KEY=0x... python quickstart.py

OWNER_PRIVATE_KEY signs locally and is never sent. Use a throwaway Studio test key.
"""
import os
import time
import uuid

import requests
from eth_account import Account

API = os.environ.get("TRUST_API_URL", "http://localhost:3000")
account = Account.from_key(os.environ["OWNER_PRIVATE_KEY"])
session = requests.Session()
session.headers["Authorization"] = f"Bearer {os.environ['TRUST_API_KEY']}"


def api(method, path, **kwargs):
    for attempt in range(6):
        res = session.request(method, API + path, timeout=90, **kwargs)
        if res.ok:
            return res.json()
        if res.status_code in (429, 503) and attempt < 5:
            time.sleep(int(res.headers.get("Retry-After", 5)))
            continue
        problem = res.json()
        raise RuntimeError(f"{res.status_code} {problem['code']}: {problem['detail']}")


def sign_submit_and_wait(prepared):
    tx = prepared["unsigned_transaction"]
    signed = account.sign_transaction({
        "chainId": tx["chain_id"], "to": tx["to"], "data": tx["data"], "value": int(tx["value"]),
        "nonce": tx["nonce"], "gas": int(tx["gas"]), "gasPrice": int(tx["gas_price"]),
    })
    raw = "0x" + signed.raw_transaction.hex().removeprefix("0x")
    op = api("POST", f"/v1/operations/{prepared['operation']['id']}/submit", json={"signed_transaction": raw})
    print("  submitted:", op["transaction_id"])
    while not (op["status"] == "finalized" and op["result_available"]):
        if op["status"] in ("execution_failed", "undetermined", "canceled", "expired"):
            raise RuntimeError(f"{op['status']}: {op['error']}")
        time.sleep(5)
        op = api("GET", f"/v1/operations/{op['id']}")
        print(" ", op["status"])


print("1. Register")
registration = api("POST", "/v1/reviews", headers={"Idempotency-Key": str(uuid.uuid4())}, json={
    "owner": account.address,
    "subject": "Acme blender",
    "text": "Blends well. Use code SAVE20 at www.example.com before Friday!",
})
review_id = registration["operation"]["review_id"]
sign_submit_and_wait(registration)

print("2. Evaluate (AI evaluation on GenLayer)")
evaluation = api("POST", f"/v1/reviews/{review_id}/evaluations", headers={"Idempotency-Key": str(uuid.uuid4())})
sign_submit_and_wait(evaluation)

print("3. Result")
review = api("GET", f"/v1/reviews/{review_id}")
print(review["classification"], review["findings"])
