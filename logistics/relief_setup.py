"""Provision disposable XRPL Testnet wallets and export signed demo claims."""
import argparse
import json
import os
from pathlib import Path

import httpx
from xrpl.transaction import submit_and_wait
from xrpl.models.transactions import Transaction
from xrpl.wallet import Wallet, generate_faucet_wallet

from .data import ROOT
from .relief_ledger import LedgerError, Testnet

WALLETS = ROOT / "data/local/relief-wallets.json"
ROLES = ("city", "foundation", "household-a", "household-b", "authority", "operator")


def save_private(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(".tmp")
    with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as file:
        json.dump(value, file, indent=2)
    temp.replace(path)


def send(ledger, role, **fields):
    tx = Transaction.from_xrpl({"Account": ledger.account(role), **fields})
    result = submit_and_wait(tx, ledger.client, ledger.wallets[role]).result
    if not result.get("validated") or result.get("meta", {}).get("TransactionResult") != "tesSUCCESS":
        raise LedgerError("Setup transaction did not validate successfully")
    return result


def fund(ledger, role):
    try:
        generate_faucet_wallet(ledger.client, wallet=ledger.wallets[role])
    except httpx.HTTPStatusError as error:
        if error.response.status_code != 429 or role == "city":
            raise
        # Reuse faucet XRP already credited to a wallet from this drill.
        city = ledger.rpc("account_info", account=ledger.account("city"), ledger_index="validated")
        if int(city["account_data"]["Balance"]) < 12_000_000:
            raise
        send(ledger, "city", TransactionType="Payment", Destination=ledger.account(role), Amount="4000000")


def provision(path):
    config = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"seeds": {}}
    for role in ROLES:
        config["seeds"].setdefault(role, Wallet.create().seed)
    save_private(path, config)
    ledger = Testnet(config)
    for role in ROLES:
        try:
            ledger.rpc("account_info", account=ledger.account(role), ledger_index="validated")
        except LedgerError as error:
            if str(error) != "actNotFound":
                raise
            fund(ledger, role)
        if role not in {"authority", "operator"} and ledger.line(role) is None:
            send(ledger, role, TransactionType="TrustSet", LimitAmount=ledger.amount(100000))
        print(role, ledger.account(role), flush=True)


def fixture(source, destination):
    if source.resolve() == destination.resolve():
        raise ValueError("Choose a separate file for the fixture issuer")
    config = json.loads(destination.read_text(encoding="utf-8")) if destination.exists() else (
        json.loads(source.read_text(encoding="utf-8")))
    config["seeds"].setdefault("issuer", Wallet.create().seed)
    config.update(issuer=Wallet.from_seed(config["seeds"]["issuer"]).classic_address, currency="ARM")
    save_private(destination, config)
    ledger = Testnet(config)
    try:
        account = ledger.rpc("account_info", account=config["issuer"], ledger_index="validated")
    except LedgerError as error:
        if str(error) != "actNotFound":
            raise
        fund(ledger, "issuer")
        account = ledger.rpc("account_info", account=config["issuer"], ledger_index="validated")
    if not account["account_flags"]["defaultRipple"]:
        send(ledger, "issuer", TransactionType="AccountSet", SetFlag=8)
    if not account["account_flags"]["allowTrustLineLocking"]:
        send(ledger, "issuer", TransactionType="AccountSet", SetFlag=17)
    provision(destination)
    for role in ("city", "foundation"):
        if ledger.balance(role) < 250:
            send(ledger, "issuer", TransactionType="Payment", Destination=ledger.account(role),
                 Amount=ledger.amount(500))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--wallets", type=Path, default=WALLETS)
    parser.add_argument("--fixture", type=Path, help="Create a separately labeled protocol test asset")
    args = parser.parse_args()
    if args.fixture:
        fixture(args.wallets, args.fixture)
    else:
        provision(args.wallets)
