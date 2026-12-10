import json
import time

from Crypto.Hash import SHA256
from Crypto.PublicKey import ECC
from Crypto.Signature import DSS
from fastapi.testclient import TestClient

from logistics.data import load_dataset
from logistics.main import create_app


def test_desk_prevents_registration_replacement_and_duplicate_receipts(tmp_path, monkeypatch):
    monkeypatch.delenv("RELIEF_CONFIG", raising=False)
    monkeypatch.setenv("RELIEF_STATE", str(tmp_path / "bluetruth.json"))
    dataset = load_dataset("")
    client = TestClient(create_app(dataset))
    phone = ECC.generate(curve="P-256")
    enroll = {"device": "a" * 32, "public_key": phone.public_key().export_key(format="DER").hex()}
    permit = client.post("/api/bluetruth/enroll", json=enroll).json()
    policy = json.loads(permit["manifest"])
    headers = {"X-BlueTruth-Desk": permit["token"]}
    now = int(time.time())

    def handover(nonce):
        challenge = "\n".join([
            "ARM/bluetruth/v1", policy["desk"], policy["grant"], policy["did"],
            "water", "1", "b" * 32, nonce, str(now), str(now + 60),
        ])
        signature = DSS.new(phone, "fips-186-3").sign(SHA256.new(challenge.encode())).hex()
        return {"proof": {"challenge": challenge, "signature": signature}, "started_at": now, "completed_at": now}

    first = handover("c" * 32)
    invalid = {**first, "proof": {**first["proof"], "signature": "0" * 128}}
    assert client.post("/api/bluetruth/receipt", headers=headers, json=invalid).status_code == 422
    assert client.post("/api/bluetruth/receipt", json=first).status_code == 403
    receipt = client.post("/api/bluetruth/receipt", headers=headers, json=first).json()
    assert receipt["status"] == "practice"

    restarted = TestClient(create_app(dataset))
    assert restarted.post("/api/bluetruth/enroll", json={**enroll, "device": "d" * 32}).status_code == 409
    assert restarted.post("/api/bluetruth/receipt", headers=headers, json=first).json() == receipt
    assert restarted.post("/api/bluetruth/receipt", headers=headers, json=handover("e" * 32)).status_code == 409
