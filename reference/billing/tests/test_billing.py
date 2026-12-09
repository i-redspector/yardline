from datetime import date
from decimal import Decimal as D

import pytest

from yardline_billing.example import (C07_CONTRACT, EX214_CONTRACT, EX214_SUPPLIER_INVOICE, L31_RATES,
                                      c07_ledger, ex214_ledger, l31_ledger)
from yardline_billing.ledger import Entry, Ledger, LedgerError
from yardline_billing.rating import RateCard, best_blocks, rate
from yardline_billing.reconcile import chargebacks, reconcile

CARD = RateCard(currency="USD", daily=D("1150"), weekly=D("3450"), four_week=D("9800"))


def entry(**kw):
    base = dict(id="e1", asset_id="A", day=date(2026, 11, 2), engine_hours=D("8"), productive_hours=D("6"),
                idle_hours=D("2"), source="telematics", author="ingest")
    base.update(kw)
    return Entry(**base)


# ---- block optimisation -------------------------------------------------
@pytest.mark.parametrize("days,cost,blocks", [
    (1, "1150", (("day", 1),)),
    (2, "2300", (("day", 2),)),
    (3, "3450", (("week", 1),)),       # three day rates equal a week: take the week
    (5, "3450", (("week", 1),)),       # capped at the weekly rate
    (8, "4600", (("week", 1), ("day", 1))),
    (11, "6900", (("week", 2),)),
    (20, "9800", (("4-week", 1),)),    # three weeks would be 10,350
    (29, "10950", (("4-week", 1), ("day", 1))),
])
def test_best_blocks(days, cost, blocks):
    c, b = best_blocks(days, CARD)
    assert c == D(cost)
    assert b == blocks


# ---- ledger -------------------------------------------------------------
def test_telematics_ok_is_auto_approved_and_gap_is_not():
    led = Ledger()
    assert led.append(entry()).status == "approved"
    assert led.append(entry(id="e2", quality="gap")).status == "pending"


def test_hours_must_add_up():
    with pytest.raises(LedgerError):
        entry(productive_hours=D("7"))


def test_author_cannot_approve_own_adjustment():
    led = Ledger()
    led.append(entry())
    led.append(entry(id="a1", source="adjustment", adjusts="e1", author="site.lead",
                     engine_hours=D("1"), productive_hours=D("1"), idle_hours=D("0")))
    with pytest.raises(LedgerError):
        led.approve("a1", "site.lead")
    led.approve("a1", "fleet.manager")
    [u] = led.effective()
    assert u.engine_hours == D("9") and u.entry_ids == ("e1", "a1")


def test_pending_adjustment_is_ignored_by_rating_view():
    led = Ledger()
    led.append(entry())
    led.append(entry(id="a1", source="adjustment", adjusts="e1", author="x",
                     engine_hours=D("-2"), productive_hours=D("-2"), idle_hours=D("0")))
    assert led.effective()[0].engine_hours == D("8")


def test_replay_is_idempotent_but_conflicting_id_is_rejected():
    led = Ledger()
    led.append(entry())
    led.append(entry())  # same delivery again
    assert len(led.entries()) == 1
    with pytest.raises(LedgerError):
        led.append(entry(engine_hours=D("9"), productive_hours=D("7")))


def test_adjustment_cannot_reference_unknown_entry():
    with pytest.raises(LedgerError):
        Ledger().append(entry(id="a1", source="adjustment", adjusts="nope",
                              engine_hours=D("1"), productive_hours=D("1"), idle_hours=D("0")))


# ---- worked examples (numbers quoted in the proposal) -------------------
def test_ex214_time_basis_and_reconciliation():
    usage = ex214_ledger().effective("EX-214")
    expected, rec = reconcile(EX214_CONTRACT, usage, EX214_SUPPLIER_INVOICE)
    assert expected.billable_days == 11
    assert expected.blocks == (("week", 2),)
    assert expected.allowance_hours == D("80")
    assert expected.metered_hours == D("87.5")   # breakdown-day 0.6 h excluded, 2.0 h gap filled
    assert expected.overtime_hours == D("7.5")
    assert expected.total == D("8821.48")
    assert rec.billed_total == D("10907.38")
    assert rec.disputed == D("2085.90")
    assert {f.code for f in rec.findings} == {"RENT", "OT", "DW"}
    # every rated rent/OT line links back to ledger entries
    for l in expected.lines:
        if l.code in {"RENT", "OT"}:
            assert "A-EX214-2026-11-12" in l.evidence


def test_c07_meter_basis():
    r = rate(C07_CONTRACT, c07_ledger().effective("C-07"))
    by = {l.code: l for l in r.lines}
    assert by["WORK"].amount == D("1702.00")
    assert by["IDLE"].amount == D("314.50")
    assert by["MIN"].quantity == D("0.9")       # 3.1 h day topped up to 4 h
    assert by["OT"].quantity == D("1.5")        # 9.5 h day, 1.5 h above 8
    assert r.total == D("2921.75")


def test_l31_chargebacks_split_by_project():
    out = chargebacks(l31_ledger().effective("L-31"), L31_RATES)
    assert out[("P-RIV", "02-220 Backfill")] == D("1149.10")
    assert out[("P-HBR", "03-110 Culvert base")] == D("484.00")
