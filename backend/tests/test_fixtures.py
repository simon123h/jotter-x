import json
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from server import read_task_file  # noqa: E402

TASK_FIXTURES = sorted((ROOT / "tests" / "fixtures" / "tasks").glob("*.md"))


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
