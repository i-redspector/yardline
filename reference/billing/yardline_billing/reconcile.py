"""Supplier invoice reconciliation and internal chargebacks."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from .ledger import DayUsage
from .rating import Contract, Rated, money, rate

ZERO = Decimal("0")


@dataclass(frozen=True)
class SupplierLine:
    code: str  # RENT | OT | DW | TRN | other
    description: str
    quantity: Decimal
    unit_price: Decimal
    billed_to: date | None = None  # last day covered, for RENT lines

    @property
    def amount(self) -> Decimal:
        return money(self.quantity * self.unit_price)


@dataclass(frozen=True)
class Finding:
    code: str
    billed: Decimal
    expected: Decimal
    reason: str
    evidence: tuple[str, ...]

    @property
    def difference(self) -> Decimal:
        return money(self.billed - self.expected)


@dataclass(frozen=True)
class Reconciliation:
    contract_id: str
    billed_total: Decimal
    expected_total: Decimal
    findings: tuple[Finding, ...]

    @property
    def disputed(self) -> Decimal:
        return money(sum((f.difference for f in self.findings if f.difference > 0), ZERO))


def reconcile(contract: Contract, usage: list[DayUsage], invoice: list[SupplierLine],
              tolerance: Decimal = Decimal("1.00")) -> tuple[Rated, Reconciliation]:
    expected = rate(contract, usage)
    exp_by = {}
    for l in expected.lines:
        exp_by.setdefault(l.code, []).append(l)
    bill_by = {}
    for l in invoice:
        bill_by.setdefault(l.code, []).append(l)

    findings: list[Finding] = []
    for code in sorted(set(exp_by) | set(bill_by)):
        e_amt = money(sum((l.amount for l in exp_by.get(code, [])), ZERO))
        b_amt = money(sum((l.amount for l in bill_by.get(code, [])), ZERO))
        if abs(e_amt - b_amt) <= tolerance:
            continue
        ev = tuple(i for l in exp_by.get(code, []) for i in l.evidence)
        findings.append(Finding(code, b_amt, e_amt, _explain(code, contract, expected, bill_by.get(code, [])), ev))

    billed_total = money(sum((l.amount for l in invoice), ZERO))
    return expected, Reconciliation(contract.id, billed_total, expected.total, tuple(findings))


def _explain(code: str, c: Contract, rated: Rated, billed: list[SupplierLine]) -> str:
    if code == "RENT":
        last = max((l.billed_to for l in billed if l.billed_to), default=None)
        if last and last > c.off_rent:
            return (f"Rent billed to {last.isoformat()}; contract was called off on "
                    f"{c.off_rent.isoformat()} ({(last - c.off_rent).days} extra days)")
        return "Rent differs from the cheapest rate combination for the billable days"
    if code == "OT":
        q = sum((l.quantity for l in billed), ZERO)
        return (f"Supplier billed {q} h overtime; telematics shows {rated.metered_hours} h against a "
                f"{rated.allowance_hours} h allowance = {rated.overtime_hours} h")
    if code == "DW":
        return "Damage waiver computed on a rent amount that includes disputed days"
    if code == "BRK":
        return "Breakdown days not credited"
    return "Amount differs from contract terms"


@dataclass(frozen=True)
class OwnedRates:
    ownership_per_hour: Decimal  # depreciation, finance, insurance spread over planned hours
    operating_per_engine_hour: Decimal  # fuel, wear parts, service
    idle_per_hour: Decimal  # fuel + wear while idling


def chargebacks(usage: list[DayUsage], rates: OwnedRates) -> dict[tuple[str | None, str | None], Decimal]:
    """Allocate owned-asset cost to (project, cost code)."""
    out: dict[tuple[str | None, str | None], Decimal] = {}
    for u in usage:
        cost = (u.engine_hours * rates.ownership_per_hour
                + u.productive_hours * rates.operating_per_engine_hour
                + u.idle_hours * rates.idle_per_hour)
        key = (u.project_id, u.cost_code)
        out[key] = money(out.get(key, ZERO) + cost)
    return out
