"""Server-side View DSL evaluator for filtering, sorting, and limiting tasks."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from functools import cmp_to_key
from typing import Any

PRIORITY_RANK: dict[str, int] = {
    "urgent": 4,
    "high": 3,
    "medium": 2,
    "low": 1,
    "none": 0,
}

DATE_FIELDS = {"due", "planned", "updated_at", "created_at"}
_REL_DATE_RE = re.compile(r"^([+-]?\d+)d$")
_ATOM_RE = re.compile(r"^(\w+)\s+(==|!=|<=|>=|<|>|in|contains)\s+(.+)$")
_TOKEN_RE = re.compile(r"""\s*(?:(\()|(\))|(\[[^\]]*\])|("[^"]*"|'[^']*')|([^\s()]+))""")


def _resolve_date_token(token: str) -> str:
    now = datetime.now(timezone.utc).date()
    if token == "today":
        return now.isoformat()
    match = _REL_DATE_RE.match(token)
    if match:
        return (now + timedelta(days=int(match.group(1)))).isoformat()
    return token


def _get_field(task: dict[str, Any], field: str) -> Any:
    if field == "due":
        return task.get("due_date")
    if field == "planned":
        return task.get("planned_date")
    if field == "project":
        return task.get("project_id")
    return task.get(field)


def _strip_quotes(value: str) -> str:
    v = value.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
        return v[1:-1]
    return v


def _resolve_value_token(val: str, field: str, active_project_id: str | None) -> str:
    if field == "project" and val == "$active":
        return active_project_id or ""
    if field in DATE_FIELDS:
        return _resolve_date_token(val)
    return val


def _eval_atom(task: dict[str, Any], expr: str, active_project_id: str | None) -> bool:
    trimmed = expr.strip()
    if not trimmed:
        return True
    match = _ATOM_RE.match(trimmed)
    if not match:
        return True
    field, op, raw_val = match.groups()
    actual = _get_field(task, field)
    val_str = _strip_quotes(raw_val)

    if op == "contains":
        target = _resolve_value_token(val_str, field, active_project_id).lower()
        if isinstance(actual, list):
            return any(str(v).lower() == target for v in actual)
        return target in str(actual or "").lower()

    if op == "in":
        inner = raw_val.strip().lstrip("[").rstrip("]")
        items = [
            _resolve_value_token(_strip_quotes(part), field, active_project_id).lower()
            for part in inner.split(",")
            if part.strip()
        ]
        return str(actual or "").lower() in items

    if val_str == "null":
        return (actual is None) if op == "==" else (actual is not None)

    cmp_val = _resolve_value_token(val_str, field, active_project_id)
    actual_str = "" if actual is None else str(actual)[:10]

    if op == "==":
        return str(actual or "").lower() == cmp_val.lower()
    if op == "!=":
        return str(actual or "").lower() != cmp_val.lower()
    if actual is None:
        return False
    if op == "<":
        return actual_str < cmp_val
    if op == "<=":
        return actual_str <= cmp_val
    if op == ">":
        return actual_str > cmp_val
    if op == ">=":
        return actual_str >= cmp_val
    return True


def _tokenize(expr: str) -> list[str]:
    tokens: list[str] = []
    for m in _TOKEN_RE.finditer(expr):
        tok = next(g for g in m.groups() if g is not None)
        tokens.append(tok)
    return tokens


class _FilterParser:
    def __init__(self, tokens: list[str], task: dict[str, Any], active_project_id: str | None) -> None:
        self.tokens = tokens
        self.pos = 0
        self.task = task
        self.active_project_id = active_project_id

    def _peek(self) -> str | None:
        return self.tokens[self.pos] if self.pos < len(self.tokens) else None

    def _consume(self) -> str:
        tok = self.tokens[self.pos]
        self.pos += 1
        return tok

    def parse_or(self) -> bool:
        left = self.parse_and()
        while (tok := self._peek()) is not None and tok.lower() == "or":
            self._consume()
            right = self.parse_and()
            left = left or right
        return left

    def parse_and(self) -> bool:
        left = self.parse_not()
        while (tok := self._peek()) is not None and tok.lower() == "and":
            self._consume()
            right = self.parse_not()
            left = left and right
        return left

    def parse_not(self) -> bool:
        tok = self._peek()
        if tok is not None and tok.lower() == "not":
            self._consume()
            return not self.parse_not()
        if tok == "(":
            self._consume()
            val = self.parse_or()
            if self._peek() == ")":
                self._consume()
            return val
        parts: list[str] = []
        while (t := self._peek()) is not None and t not in ("(", ")") and t.lower() not in ("and", "or"):
            parts.append(self._consume())
        if not parts:
            return True
        return _eval_atom(self.task, " ".join(parts), self.active_project_id)


def matches_filter(
    task: dict[str, Any],
    filter_expr: str | None,
    active_project_id: str | None = None,
) -> bool:
    if not filter_expr or not filter_expr.strip():
        return True
    tokens = _tokenize(filter_expr)
    if not tokens:
        return True
    return _FilterParser(tokens, task, active_project_id).parse_or()


def _compare_values(va: Any, vb: Any) -> int:
    if isinstance(va, (int, float)) and isinstance(vb, (int, float)):
        return (va > vb) - (va < vb)
    sa = str(va).lower()
    sb = str(vb).lower()
    return (sa > sb) - (sa < sb)


def sort_tasks(tasks: list[dict[str, Any]], sort_expr: str | None) -> list[dict[str, Any]]:
    if not sort_expr or not sort_expr.strip():
        return tasks
    clauses: list[tuple[str, bool]] = []
    for raw in sort_expr.split(","):
        parts = raw.strip().split()
        if not parts:
            continue
        field = parts[0]
        desc = len(parts) > 1 and parts[1].lower() == "desc"
        clauses.append((field, desc))
    if not clauses:
        return tasks

    def cmp(a: dict[str, Any], b: dict[str, Any]) -> int:
        for field, desc in clauses:
            va = _get_field(a, field)
            vb = _get_field(b, field)
            if field == "priority":
                va = PRIORITY_RANK.get(str(va or "none"), 0)
                vb = PRIORITY_RANK.get(str(vb or "none"), 0)
            if va is None and vb is None:
                continue
            if va is None:
                return 1
            if vb is None:
                return -1
            c = _compare_values(va, vb)
            if c != 0:
                return -c if desc else c
        return 0

    return sorted(tasks, key=cmp_to_key(cmp))


def query_tasks(
    tasks: list[dict[str, Any]],
    *,
    filter_expr: str | None = None,
    sort_expr: str | None = None,
    limit: int | None = None,
    active_project_id: str | None = None,
) -> list[dict[str, Any]]:
    result = [t for t in tasks if matches_filter(t, filter_expr, active_project_id)]
    result = sort_tasks(result, sort_expr)
    if limit is not None and limit > 0:
        result = result[:limit]
    return result
