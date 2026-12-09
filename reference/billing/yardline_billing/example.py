"""Worked examples used in the proposal. Run: python -m yardline_billing.example"""
from __future__ import annotations

from datetime import date
from decimal import Decimal as D

from .ledger import Entry, Ledger
from .rating import Contract, RateCard, rate
from .reconcile import OwnedRates, SupplierLine, chargebacks, reconcile

# 30 t excavator EX-214, rented in from Ridgeway Plant Hire (sample data).
EX214_HOURS = [
    # day, engine, productive, idle
    ("2026-11-02", "9.6", "7.9", "1.7"),
    ("2026-11-03", "10.1", "8.4", "1.7"),
    ("2026-11-04", "9.2", "7.1", "2.1"),
    ("2026-11-05", "9.8", "8.0", "1.8"),
    ("2026-11-06", "8.9", "6.6", "2.3"),
    ("2026-11-07", "4.5", "3.9", "0.6"),
    ("2026-11-09", "9.4", "7.5", "1.9"),
    ("2026-11-10", "0.6", "0.0", "0.6"),  # breakdown day: diagnostic run only
    ("2026-11-11", "10.3", "8.8", "1.5"),
    ("2026-11-12", "7.7", "6.2", "1.5"),  # tracker gap, corrected below
    ("2026-11-13", "6.0", "4.9", "1.1"),
]


def ex214_ledger() -> Ledger:
    led = Ledger()
    for day, e, p, i in EX214_HOURS:
        quality = "gap" if day == "2026-11-12" else "ok"
        led.append(Entry(
            id=f"L-EX214-{day}", asset_id="EX-214", day=date.fromisoformat(day),
            engine_hours=D(e), productive_hours=D(p), idle_hours=D(i),
            source="telematics", author="ingest", project_id="P-RIV", cost_code="02-315 Trenching",
            contract_id="RC-5521", quality=quality,
            evidence=(f"telemetry:EX-214:{day}", f"trips:EX-214:{day}"),
        ))
    # The 11-12 entry has a 2 h tracker gap. The site lead photographs the hour
    # meter and the gap is filled by an adjustment, approved by someone else.
    led.approve("L-EX214-2026-11-12", "fleet.manager")
    led.append(Entry(
        id="A-EX214-2026-11-12", asset_id="EX-214", day=date(2026, 11, 12),
        engine_hours=D("2.0"), productive_hours=D("1.6"), idle_hours=D("0.4"),
        source="adjustment", author="site.lead", adjusts="L-EX214-2026-11-12",
        reason="Tracker offline 13:05-15:05; hour meter photo 4,812.6 -> 4,822.3",
        evidence=("photo:hourmeter:EX-214:2026-11-12",),
    ))
    led.approve("A-EX214-2026-11-12", "fleet.manager")
    return led


EX214_CONTRACT = Contract(
    id="RC-5521", asset_id="EX-214", supplier="Ridgeway Plant Hire", basis="time",
    on_rent=date(2026, 11, 2), off_rent=date(2026, 11, 13),
    rates=RateCard(currency="USD", daily=D("1150"), weekly=D("3450"), four_week=D("9800"),
                   damage_waiver_pct=D("12")),
    breakdown_days=frozenset({date(2026, 11, 10)}),
    transport=D("770"),
)

EX214_SUPPLIER_INVOICE = [
    SupplierLine("RENT", "Rent 02/11-16/11, 2 wk + 1 day", D("1"), D("8050"), billed_to=date(2026, 11, 16)),
    SupplierLine("OT", "Overtime hours", D("26"), D("43.13")),
    SupplierLine("DW", "Damage waiver 12%", D("1"), D("966")),
    SupplierLine("TRN", "Delivery and collection", D("1"), D("770")),
]

# 50 t mobile crane C-07, hourly hire with a 4 h daily minimum.
C07_CONTRACT = Contract(
    id="RC-5530", asset_id="C-07", supplier="Summit Lifting", basis="meter",
    on_rent=date(2026, 11, 16), off_rent=date(2026, 11, 18),
    rates=RateCard(currency="USD", daily=D("0"), weekly=D("0"), four_week=D("0"), hourly=D("185"),
                   min_hours_day=D("4"), idle_factor=D("0.5"), overtime_premium=D("1.5")),
    transport=D("600"),
)


def c07_ledger() -> Ledger:
    led = Ledger()
    for day, e, p, i in [("2026-11-16", "3.1", "2.4", "0.7"),
                         ("2026-11-17", "9.5", "6.8", "2.7"),
                         ("2026-11-18", "0", "0", "0")]:
        led.append(Entry(id=f"L-C07-{day}", asset_id="C-07", day=date.fromisoformat(day),
                         engine_hours=D(e), productive_hours=D(p), idle_hours=D(i),
                         source="telematics", author="ingest", project_id="P-NGT",
                         cost_code="05-120 Steel erection", evidence=(f"telemetry:C-07:{day}",)))
    return led


def l31_ledger() -> Ledger:
    led = Ledger()
    rows = [("2026-11-16", "P-RIV", "02-220 Backfill", "7.5", "5.9", "1.6"),
            ("2026-11-17", "P-RIV", "02-220 Backfill", "8.2", "6.0", "2.2"),
            ("2026-11-18", "P-HBR", "03-110 Culvert base", "6.4", "5.5", "0.9")]
    for day, proj, cc, e, p, i in rows:
        led.append(Entry(id=f"L-L31-{day}", asset_id="L-31", day=date.fromisoformat(day),
                         engine_hours=D(e), productive_hours=D(p), idle_hours=D(i),
                         source="telematics", author="ingest", project_id=proj, cost_code=cc))
    return led


L31_RATES = OwnedRates(ownership_per_hour=D("38"), operating_per_engine_hour=D("41"), idle_per_hour=D("17"))


def main() -> None:
    usage = ex214_ledger().effective("EX-214")
    expected, rec = reconcile(EX214_CONTRACT, usage, EX214_SUPPLIER_INVOICE)
    print("EX-214 time-basis rental")
    print(f"  blocks {expected.blocks}  allowance {expected.allowance_hours} h  metered {expected.metered_hours} h"
          f"  overtime {expected.overtime_hours} h")
    for l in expected.lines:
        print(f"  {l.code:<6} {l.description:<48} {l.quantity:>6} {l.unit:<3} {l.unit_price:>9} {l.amount:>10}")
    print(f"  expected total {expected.total}   billed {rec.billed_total}   disputed {rec.disputed}")
    for f in rec.findings:
        print(f"  ! {f.code}: billed {f.billed} expected {f.expected} diff {f.difference} - {f.reason}")

    c = rate(C07_CONTRACT, c07_ledger().effective("C-07"))
    print("\nC-07 meter-basis hire")
    for l in c.lines:
        print(f"  {l.code:<6} {l.description:<48} {l.quantity:>6} {l.unit:<3} {l.unit_price:>9} {l.amount:>10}")
    print(f"  total {c.total}")

    print("\nL-31 owned loader chargebacks")
    for k, v in chargebacks(l31_ledger().effective("L-31"), L31_RATES).items():
        print(f"  {k[0]} / {k[1]}: {v}")


if __name__ == "__main__":
    main()
