"""In-place recurring task rollover (compatible with Jotter spec/FORMAT.md)."""

from __future__ import annotations

import calendar
import re
from datetime import date, datetime, timedelta
from typing import Any

WEEKDAYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
_VALID_UNITS = frozenset({"day", "week", "month", "year"})
_UNTICK_RE = re.compile(r"(?m)^(\s*[-*+] \[)[xX](\])")
_DAY_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})(?:[T ].*)?$")


def _parse_day(value: Any) -> date | None:
    if not isinstance(value, str):
        return None
    m = _DAY_RE.match(value.strip())
    if not m:
        return None
    try:
        return date.fromisoformat(m.group(1))
    except ValueError:
        return None


def _parse_rule(raw: Any) -> tuple[int, str, str, tuple[str, ...]] | None:
    if not isinstance(raw, dict):
        return None
    every_raw = raw.get("every", 1)
    unit = str(raw.get("unit") or "").lower()
    from_ = str(raw.get("from") or "completion").lower()
    if not isinstance(every_raw, int) or isinstance(every_raw, bool) or every_raw < 1:
        return None
    if unit not in _VALID_UNITS or from_ not in {"due", "completion"}:
        return None
    raw_wd = raw.get("weekdays")
    weekdays: tuple[str, ...] = ()
    if isinstance(raw_wd, list) and raw_wd:
        parsed = [str(d).lower() for d in raw_wd if str(d).lower() in WEEKDAYS]
        if parsed:
            weekdays = tuple(sorted(set(parsed), key=WEEKDAYS.index))
    return every_raw, unit, from_, weekdays


def add_units(day: date, every: int, unit: str, steps: int = 1) -> date:
    """`day` plus `steps * every` units, clamping month/year steps to end of month."""
    n = every * steps
    if unit == "day":
        return day + timedelta(days=n)
    if unit == "week":
        return day + timedelta(weeks=n)
    months = n * 12 if unit == "year" else n
    year, month = divmod(day.year * 12 + day.month - 1 + months, 12)
    month += 1
    return date(year, month, min(day.day, calendar.monthrange(year, month)[1]))


def _next_weekday(anchor: date, every: int, weekdays: tuple[str, ...]) -> date:
    indices = [WEEKDAYS.index(d) for d in weekdays]
    current = anchor.weekday()
    for idx in indices:
        if idx > current:
            return anchor + timedelta(days=idx - current)
    week_start = anchor - timedelta(days=current)
    return week_start + timedelta(weeks=every, days=indices[0])


def next_occurrence(
    every: int,
    unit: str,
    from_: str,
    weekdays: tuple[str, ...],
    due: date | None,
    today: date,
) -> date:
    if unit == "week" and weekdays:
        if from_ == "due" and due is not None:
            candidate = _next_weekday(due, every, weekdays)
            while candidate < today:
                candidate = _next_weekday(candidate, every, weekdays)
            return candidate
        return _next_weekday(today, every, weekdays)
    if from_ == "due" and due is not None:
        steps = 1
        while (candidate := add_units(due, every, unit, steps)) < today:
            steps += 1
        return candidate
    return add_units(today, every, unit)


def roll_over(
    task: dict[str, Any],
    meta: dict[str, Any],
    today: date,
    default_bucket: str,
    previous_bucket: str | None = None,
) -> bool:
    """Roll a recurring task over in place. Returns False if no valid `repeat` rule exists."""
    rule = _parse_rule(meta.get("repeat"))
    if rule is None:
        return False
    every, unit, from_, weekdays = rule
    due = _parse_day(task.get("due_date"))
    following = next_occurrence(every, unit, from_, weekdays, due, today)

    planned = _parse_day(task.get("planned_date"))
    raw_reminders = meta.get("reminders") if isinstance(meta.get("reminders"), list) else []
    reminders = sorted(r for r in raw_reminders if isinstance(r, str))

    anchor = due
    if anchor is None and reminders:
        anchor = _parse_day(reminders[0][:10])
    shift = timedelta(days=(following - (anchor or planned or today)).days)

    if due is not None:
        task["due_date"] = following.isoformat()
    task["planned_date"] = (planned + shift if planned is not None else following).isoformat()
    if reminders:
        shifted: list[str] = []
        for r in reminders:
            try:
                shifted.append((datetime.fromisoformat(r) + shift).strftime("%Y-%m-%dT%H:%M"))
            except ValueError:
                shifted.append(r)
        meta["reminders"] = shifted
    task["status"] = previous_bucket or default_bucket
    task["body"] = _UNTICK_RE.sub(r"\1 \2", str(task.get("body") or ""))
    return True
