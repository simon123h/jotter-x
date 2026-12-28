import json
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from datetime import date

from recurrence import roll_over
from server import read_task_file

TASK_FIXTURES = sorted((ROOT / "tests" / "fixtures" / "tasks").glob("*.md"))
REPEAT_CASES = json.loads(
    (ROOT / "tests" / "fixtures" / "repeat" / "roll.json").read_text(encoding="utf-8")
)["cases"]


@pytest.mark.parametrize("md_path", TASK_FIXTURES, ids=lambda p: p.name)
def test_task_fixture_parses(md_path: Path) -> None:
    data = json.loads(md_path.with_suffix(".json").read_text(encoding="utf-8"))
    expected = data.get("expected")
    if not isinstance(expected, dict) or "title" not in expected:
        with pytest.raises(yaml.YAMLError):
            read_task_file(md_path, "proj")
        return

    task = read_task_file(md_path, "proj")
    assert task["title"] == expected["title"]
    assert task["status"] == expected["bucket"]
    assert task["body"] == expected["body"]


@pytest.mark.parametrize("case", REPEAT_CASES, ids=lambda c: c["name"])
def test_repeat_roll_fixture(case: dict) -> None:
    raw = case["task"]
    expected = case["expected"]
    meta = {
        "repeat": raw.get("repeat"),
        "reminders": list(raw.get("reminders") or []),
    }
    task = {
        "status": "done",
        "due_date": raw.get("due_date"),
        "planned_date": raw.get("planned_date"),
        "body": raw.get("body", ""),
    }
    rolled = roll_over(
        task,
        meta,
        date.fromisoformat(case["today"]),
        default_bucket=case.get("default_bucket", "backlog"),
        previous_bucket=raw.get("previous_bucket"),
    )
    assert rolled is True
    assert task["status"] == expected["bucket"]
    assert task["due_date"] == expected["due_date"]
    assert task["planned_date"] == expected["planned_date"]
    assert meta["reminders"] == expected["reminders"]
    assert task["body"] == expected["body"]
