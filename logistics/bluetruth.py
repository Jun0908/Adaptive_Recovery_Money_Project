"""Provision one offline distribution desk and anchor its receipt on XRPL Testnet."""
import json
import time
from hashlib import sha256
from secrets import token_hex

import httpx
from Crypto.PublicKey import ECC
from Crypto.Signature import DSS
from Crypto.Hash import SHA256
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from xrpl.core import keypairs

from .relief import secrets_equal
from .relief_ledger import LedgerError, canonical

DESK = "karakuwa-01"
DID = "did:example:kesennuma-household-a"
GRANT = "kesennuma-supply-v1"
MEMO_TYPE = "bluetruth.receipt.sha256"


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Enrollment(StrictModel):
    device: str = Field(pattern=r"^[a-f0-9]{32}$")
    public_key: str = Field(pattern=r"^[a-f0-9]{182}$")


class Proof(StrictModel):
    challenge: str = Field(max_length=1024)
    signature: str = Field(pattern=r"^[a-f0-9]{128}$")


class Handover(StrictModel):
    proof: Proof
    started_at: int = Field(gt=0)
    completed_at: int = Field(gt=0)


def parse_p256(public_key):
    try:
        key = ECC.import_key(bytes.fromhex(public_key))
        if key.curve == "NIST P-256" and not key.has_private():
            return key
    except (ValueError, TypeError):
        pass
    raise HTTPException(422, "A P-256 public key in SPKI format is required")


def verify_handover(handover, registration):
    challenge = handover.proof.challenge
    fields = challenge.split("\n")
    base = ["ARM/bluetruth/v1", DESK, GRANT, DID, "water", "1"]
    if len(fields) != 10 or fields[:6] != base or any(
        len(value) != 32 or any(ch not in "0123456789abcdef" for ch in value) for value in fields[6:8]
    ):
        raise HTTPException(422, "Invalid handover challenge")
    try:
        issued, expires = map(int, fields[8:])
        permit = json.loads(registration["permit"]["manifest"])
        if not (permit["issued_at"] <= issued <= handover.started_at <= expires <= permit["expires_at"]
                and 0 < expires - issued <= 90
                and handover.started_at <= handover.completed_at <= int(time.time()) + 30):
            raise ValueError("Invalid receipt timestamps")
        key = parse_p256(permit["public_key"])
        DSS.new(key, "fips-186-3").verify(SHA256.new(challenge.encode()), bytes.fromhex(handover.proof.signature))
    except ValueError as error:
        raise HTTPException(422, "Invalid handover signature or timestamps") from error


def bluetruth_router(service):
    router = APIRouter(prefix="/api/bluetruth")

    @router.post("/enroll")
    def enroll(enrollment: Enrollment, request: Request):
        service.check_admin(request)
        parse_p256(enrollment.public_key)
        with service.lock:
            row = service.state.get("bluetruth")
            if row:
                if row["device"] != enrollment.device or row["public_key"] != enrollment.public_key:
                    raise HTTPException(409, "The desk is already registered. Restore its ledger before accepting new claims.")
                return row["permit"]
            now = int(time.time())
            wallet = service.net.wallets["operator"] if service.net else service.practice_wallet
            # Chrome imports the manifest issuer as an Ed25519 verification key.
            if not wallet.public_key.startswith("ED"):
                from xrpl.wallet import Wallet
                wallet = Wallet.create()
            manifest = canonical({
                "desk": DESK, "grant": GRANT, "did": DID, "item": "water", "quantity": 1,
                "device": enrollment.device, "public_key": enrollment.public_key,
                "mode": "testnet" if service.net else "practice", "issued_at": now, "expires_at": now + 7 * 86400,
            })
            permit = {"manifest": manifest.decode(), "signature": keypairs.sign(manifest, wallet.private_key),
                      "issuer_key": wallet.public_key[2:], "token": token_hex(32)}
            service.state["bluetruth"] = {**enrollment.model_dump(), "permit": permit}
            service.save()
            return permit

    @router.post("/receipt")
    def receipt(handover: Handover, request: Request, response: Response):
        with service.lock:
            row = service.state.get("bluetruth")
            if not row or not secrets_equal(request.headers.get("X-BlueTruth-Desk"), row["permit"]["token"]):
                raise HTTPException(403, "The registered desk is required")
            verify_handover(handover, row)
            digest = sha256(canonical(handover.model_dump())).hexdigest()
            previous = row.get("receipt")
            if previous and previous != digest:
                raise HTTPException(409, "This household has already received this grant")
            if not previous:
                row["receipt"] = digest
                service.save()
            if not service.net:
                return {"status": "practice", "digest": digest}
            try:
                validated = service.transact(
                    "bluetruth-" + digest, "operator",
                    {"TransactionType": "AccountSet", "Memos": [{"Memo": {
                        "MemoType": MEMO_TYPE.encode().hex().upper(), "MemoData": digest.upper(),
                    }}]},
                )
            except (LedgerError, httpx.HTTPError, OSError) as error:
                raise HTTPException(503, "Testnet confirmation is pending. Retry the same receipt.") from error
            if validated is None:
                response.status_code = 202
                return {"status": "pending", "digest": digest}
            return {"status": "validated", "digest": digest, "hash": validated["hash"], "ledger": validated["ledger"]}

    return router
