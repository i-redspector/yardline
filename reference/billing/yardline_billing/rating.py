"""Rental rating.

Two billing bases are supported, chosen per contract:

time   Calendar rental. Days on rent are priced with the cheapest mix of
       4-week, week and day rates (so 5 days never costs more than a week).
       Each block carries an hours allowance (8 / 40 / 160 by default).
       Metered hours above the allowance are overtime, charged at a fraction
       of the pro-rata hourly rate of the rent actually charged.

meter  Hourly hire. Each worked day bills max(minimum hours, metered hours).
       Idle hours can be billed at a reduced factor. Hours above the daily
       shift are charged at an overtime premium.

Days the asset was down for a supplier fault are never billable. Standby
days (customer hold that the contract allows) are billed at a standby
factor of the day rate and do not take part in the block optimisation.

Every invoice line carries the ledger entry ids it was computed from.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache

from .ledger import DayUsage

CENT = Decimal("0.01")
ZERO = Decimal("0")


def money(x: Decimal) -> Decimal:
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class RateCard:
    currency: str
    daily: Decimal
    weekly: Decimal
    four_week: Decimal
    hourly: Decimal = ZERO
    hours_day: Decimal = Decimal(8)
    hours_week: Decimal = Decimal(40)
    hours_four_week: Decimal = Decimal(160)
    overtime_factor: Decimal = Decimal("0.5")  # time basis: share of pro-rata hourly
    overtime_premium: Decimal = Decimal("1.5")  # meter basis: multiplier above the daily shift
    min_hours_day: Decimal = ZERO  # meter basis
    idle_factor: Decimal = Decimal(1)  # meter basis: 1 = idle billed like work
    standby_factor: Decimal = Decimal("0.5")
    damage_waiver_pct: Decimal = ZERO


@dataclass(frozen=True)
class Contract:
    id: str
    asset_id: str
    supplier: str
    basis: str  # time | meter
    on_rent: date
    off_rent: date  # inclusive; the call-off date
    rates: RateCard
    breakdown_days: frozenset[date] = frozenset()
    standby_days: frozenset[date] = frozenset()
    transport: Decimal = ZERO  # delivery + collection, flat
    hours_cap: Decimal | None = None  # commitment limit, for alerts


@dataclass(frozen=True)
class Line:
    code: str
    description: str
    quantity: Decimal
    unit: str
    unit_price: Decimal
    amount: Decimal
    evidence: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class Rated:
    contract_id: str
    lines: tuple[Line, ...]
    billable_days: int
    blocks: tuple[tuple[str, int], ...]
    allowance_hours: Decimal
    metered_hours: Decimal
    overtime_hours: Decimal

    @property
    def total(self) -> Decimal:
        return money(sum((l.amount for l in self.lines), ZERO))


def days_between(a: date, b: date) -> list[date]:
    return [a + timedelta(days=i) for i in range((b - a).days + 1)]


def best_blocks(days: int, r: RateCard) -> tuple[Decimal, tuple[tuple[str, int], ...]]:
    """Cheapest mix of day / week / 4-week blocks covering ``days`` days."""
    options = (("4-week", 28, r.four_week), ("week", 7, r.weekly), ("day", 1, r.daily))

    @lru_cache(maxsize=None)
    def solve(d: int) -> tuple[Decimal, tuple[str, ...]]:
        if d <= 0:
            return ZERO, ()
        best: tuple[Decimal, tuple[str, ...]] | None = None
        for name, size, price in options:
            cost, picks = solve(d - size)
            cand = (cost + price, picks + (name,))
            # Tie-break towards fewer blocks, i.e. the longer period.
            if best is None or cand[0] < best[0] or (cand[0] == best[0] and len(cand[1]) < len(best[1])):
                best = cand
        assert best is not None
        return best

    cost, picks = solve(days)
    counts: dict[str, int] = {}
    for p in picks:
        counts[p] = counts.get(p, 0) + 1
    order = ("4-week", "week", "day")
    return cost, tuple((n, counts[n]) for n in order if n in counts)


def allowance_for(blocks: tuple[tuple[str, int], ...], r: RateCard) -> Decimal:
    per = {"4-week": r.hours_four_week, "week": r.hours_week, "day": r.hours_day}
    return sum((per[n] * c for n, c in blocks), ZERO)


def rate(contract: Contract, usage: list[DayUsage]) -> Rated:
    if contract.basis == "time":
        return _rate_time(contract, usage)
    if contract.basis == "meter":
        return _rate_meter(contract, usage)
    raise ValueError(f"unknown basis {contract.basis!r}")


def _in_period(contract: Contract, usage: list[DayUsage]) -> list[DayUsage]:
    return [
        u for u in usage
        if u.asset_id == contract.asset_id and contract.on_rent <= u.day <= contract.off_rent
    ]


def _rate_time(c: Contract, usage: list[DayUsage]) -> Rated:
    r = c.rates
    period = days_between(c.on_rent, c.off_rent)
    standby = [d for d in period if d in c.standby_days and d not in c.breakdown_days]
    billable = [d for d in period if d not in c.breakdown_days and d not in c.standby_days]
    rent, blocks = best_blocks(len(billable), r)
    allowance = allowance_for(blocks, r)

    used = _in_period(c, usage)
    # Hours on breakdown days are the supplier's problem, not overtime.
    counted = [u for u in used if u.day not in c.breakdown_days]
    metered = sum((u.engine_hours for u in counted), ZERO)
    ot_hours = max(ZERO, metered - allowance)
    pro_rata = rent / allowance if allowance else ZERO
    ot_rate = money(pro_rata * r.overtime_factor)

    ev = tuple(i for u in counted for i in u.entry_ids)
    lines: list[Line] = []
    price = {"4-week": r.four_week, "week": r.weekly, "day": r.daily}
    for name, count in blocks:
        lines.append(Line("RENT", f"Rent, {name} rate ({len(billable)} billable days)", Decimal(count), name,
                          money(price[name]), money(price[name] * count), ev))
    if standby:
        sb_price = money(r.daily * r.standby_factor)
        lines.append(Line("STANDBY", f"Standby at {r.standby_factor:.0%} of day rate", Decimal(len(standby)),
                          "day", sb_price, money(sb_price * len(standby)), ev))
    if ot_hours > 0:
        lines.append(Line("OT", f"Overtime above {allowance} h allowance", ot_hours, "h", ot_rate,
                          money(ot_rate * ot_hours), ev))
    if c.breakdown_days:
        n = len([d for d in period if d in c.breakdown_days])
        lines.append(Line("BRK", "Supplier breakdown, not billable", Decimal(n), "day", money(ZERO), money(ZERO), ()))
    if r.damage_waiver_pct:
        base = money(rent)
        lines.append(Line("DW", f"Damage waiver {r.damage_waiver_pct}% of rent", Decimal(1), "ea",
                          money(base * r.damage_waiver_pct / 100), money(base * r.damage_waiver_pct / 100), ()))
    if c.transport:
        lines.append(Line("TRN", "Delivery and collection", Decimal(1), "ea", money(c.transport), money(c.transport), ()))
    return Rated(c.id, tuple(lines), len(billable), blocks, allowance, metered, ot_hours)


def _rate_meter(c: Contract, usage: list[DayUsage]) -> Rated:
    r = c.rates
    used = [u for u in _in_period(c, usage) if u.day not in c.breakdown_days]
    work = idle = minimum_top_up = ot = ZERO
    ev: list[str] = []
    for u in used:
        if u.engine_hours == 0:
            continue  # no minimum on days the machine never ran
        day_work, day_idle = u.productive_hours, u.idle_hours
        billed = day_work + day_idle
        if billed < r.min_hours_day:
            minimum_top_up += r.min_hours_day - billed
            billed = r.min_hours_day
        ot += max(ZERO, billed - r.hours_day)
        work += day_work
        idle += day_idle
        ev.extend(u.entry_ids)
    evt = tuple(ev)
    lines = [Line("WORK", "Productive hours", work, "h", money(r.hourly), money(work * r.hourly), evt)]
    if idle:
        price = money(r.hourly * r.idle_factor)
        lines.append(Line("IDLE", f"Idle hours at {r.idle_factor:.0%}", idle, "h", price, money(idle * price), evt))
    if minimum_top_up:
        lines.append(Line("MIN", f"Top-up to {r.min_hours_day} h daily minimum", minimum_top_up, "h",
                          money(r.hourly), money(minimum_top_up * r.hourly), evt))
    if ot:
        prem = money(r.hourly * (r.overtime_premium - 1))
        lines.append(Line("OT", f"Overtime premium above {r.hours_day} h/day", ot, "h", prem, money(ot * prem), evt))
    if c.transport:
        lines.append(Line("TRN", "Delivery and collection", Decimal(1), "ea", money(c.transport), money(c.transport), ()))
    metered = sum((u.engine_hours for u in used), ZERO)
    return Rated(c.id, tuple(lines), len([u for u in used if u.engine_hours > 0]), (), ZERO, metered, ot)
