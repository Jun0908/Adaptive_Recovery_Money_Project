from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from xrpl.core import keypairs
from xrpl.wallet import Wallet

from logistics.data import load_dataset
from logistics.relief import historical_snapshot, tsunami_oracle
from logistics.relief_ledger import ISSUER, RLUSD, canonical
from logistics.road_purchase import (
    REPORT_PREFIX, ROAD, SOURCE_TAG, exact_requirements, expired_without_payment, route_comparison, verify_report,
)


def test_quote_binds_testnet_issuer_recipient_and_budget():
    recipient = Wallet.create().classic_address
    terms = {"scheme": "exact", "network": "xrpl:1", "asset": RLUSD, "payTo": recipient,
             "amount": "0.01", "maxTimeoutSeconds": 180,
             "extra": {"invoiceId": "road-case", "issuer": ISSUER, "sourceTag": SOURCE_TAG}}
    assert exact_requirements({"x402Version": 2, "accepts": [terms]}, recipient) == terms
    for replacement in ({"amount": "0.02"}, {"network": "xrpl:0"}, {"payTo": Wallet.create().classic_address}):
        with pytest.raises(ValueError):
            exact_requirements({"x402Version": 2, "accepts": [terms | replacement]}, recipient)


def test_expired_road_payment_requires_complete_ledger_history_for_retry():
    invoice = {"hash": "payment", "first_ledger": 90, "last_ledger": 100}
    net = SimpleNamespace(ledger=lambda: {"ledger_index": 102}, lookup=lambda _: None,
                          rpc=lambda _: {"info": {"complete_ledgers": "95-102"}})
    assert not expired_without_payment(net, invoice)
    net.rpc = lambda _: {"info": {"complete_ledgers": "89-102"}}
    assert expired_without_payment(net, invoice)
    net.lookup = lambda _: {"validated": True}
    assert not expired_without_payment(net, invoice)


def test_verified_bridge_report_recalculates_detour_and_keeps_tsunami_closures():
    dataset = load_dataset()
    oracle = tsunami_oracle(dataset, historical_snapshot())
    signer = Wallet.create()
    body = {"invoice_id": "road-case", "road_id": ROAD, "observed_at": datetime.now(UTC).isoformat(),
            "status": "open", "kind": "signed_simulation"}
    report = {**body, "signature": keypairs.sign(REPORT_PREFIX + canonical(body), signer.private_key)}
    evidence = verify_report(report, signer.public_key, "road-case")
    with pytest.raises(ValueError):
        verify_report({**report, "status": "closed"}, signer.public_key, "road-case")
    result = route_comparison(dataset, oracle, evidence)
    assert result["manual"]["before"]["minutes"] > result["manual"]["after"]["minutes"]
    assert result["tsunami"]["after"]["isolated"]
