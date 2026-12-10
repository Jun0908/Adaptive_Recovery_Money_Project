import hashlib
import json
import secrets
from decimal import Decimal

from xrpl.clients import JsonRpcClient
from xrpl.models.transactions import Transaction
from xrpl.transaction import autofill, sign
from xrpl.wallet import Wallet

RPC = "https://s.altnet.rippletest.net:51234/"
RLUSD = "524C555344000000000000000000000000000000"
ISSUER = "rpcFL7MzZvGYFCihoUx9nrhhgAp4nSDdvG"
RIPPLE_EPOCH = 946684800


class LedgerError(RuntimeError):
    pass


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def escrow_proof():
    secret = secrets.token_bytes(32)
    # PREIMAGE-SHA-256, ASN.1 DER condition and fulfillment.
    return (b"\xA0\x25\x80\x20" + hashlib.sha256(secret).digest() + b"\x81\x01\x20").hex().upper(), (
        b"\xA0\x22\x80\x20" + secret).hex().upper()


class Testnet:
    def __init__(self, config):
        self.client = JsonRpcClient(RPC)
        self.issuer = config.get("issuer", ISSUER)
        self.currency = config.get("currency", RLUSD)
        self.asset = "RLUSD" if (self.issuer, self.currency) == (ISSUER, RLUSD) else "Test fixture token"
        self.wallets = {role: Wallet.from_seed(seed) for role, seed in config["seeds"].items()}

    def rpc(self, method, **params):
        from xrpl.models.requests import GenericRequest

        data = self.client.request(GenericRequest(method=method, **params)).result
        if data.get("status") == "error" or "error" in data:
            raise LedgerError(data.get("error", "Ledger RPC error"))
        return data

    def account(self, role):
        return self.wallets[role].classic_address

    def ledger(self):
        return self.rpc("ledger", ledger_index="validated")["ledger"]

    def amount(self, value):
        return {"issuer": self.issuer, "currency": self.currency, "value": str(value)}

    def line(self, role):
        result = self.rpc("account_lines", account=self.account(role), peer=self.issuer, ledger_index="validated")
        return next((line for line in result["lines"] if line["currency"] == self.currency), None)

    def balance(self, role):
        line = self.line(role)
        return Decimal(line["balance"]) if line else Decimal(0)

    def prepare(self, role, fields):
        tx = Transaction.from_xrpl({"Account": self.account(role), **fields})
        signed = sign(autofill(tx, self.client), self.wallets[role])
        return {"hash": signed.get_hash(), "blob": signed.blob(), "last_ledger": signed.last_ledger_sequence}

    def lookup(self, hash_value):
        try:
            return self.rpc("tx", transaction=hash_value, api_version=2)
        except LedgerError as error:
            if str(error) == "txnNotFound":
                return None
            raise

    def submit(self, pending):
        result = self.lookup(pending["hash"])
        if result and result.get("validated"):
            return self.receipt(result)
        if int(self.ledger()["ledger_index"]) > pending["last_ledger"]:
            # A validated ledger range must cover the transaction's entire validity window.
            ranges = self.rpc("server_info")["info"]["complete_ledgers"]
            if any(int(lo) <= pending["first_ledger"] and int(hi) >= pending["last_ledger"]
                   for lo, hi in (part.split("-") for part in ranges.split(",") if "-" in part)):
                raise LedgerError("Transaction expired without validation")
            return None
        submitted = self.rpc("submit", tx_blob=pending["blob"])
        code = submitted.get("engine_result", "")
        if code.startswith("tem"):
            raise LedgerError(code)
        return None

    @staticmethod
    def receipt(result):
        return {"hash": result.get("hash") or result.get("tx_json", {}).get("hash"),
                "ledger": result["ledger_index"], "result": result["meta"]["TransactionResult"],
                "nodes": result["meta"].get("AffectedNodes", [])}
