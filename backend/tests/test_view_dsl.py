import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from view_dsl import FilterSyntaxError, matches_filter, query_tasks, validate_filter


def _base_task(**overrides):
    task = {
        "id": "t1",
        "project_id": "work",
        "title": "Ship DSL",
        "status": "todo",
        "position": 1000,
        "tags": ["core"],
        "due_date": None,
        "planned_date": None,
        "priority": "high",
        "color": None,
        "body": "",
        "created_at": "2020-01-01T00:00:00+00:00",
        "updated_at": "2020-01-01T00:00:00+00:00",
    }
    task.update(overrides)
    return task


def test_filter_operators_and_active_project() -> None:
    t = _base_task()
    assert matches_filter(t, "status != archive")
    assert matches_filter(t, 'tags contains "core" and priority in [high, urgent]')
    assert not matches_filter(t, "due != null or planned != null")
    assert matches_filter(t, "project == $active", "work")
    assert not matches_filter(t, "project == $active", "personal")
    assert matches_filter(t, "project in [$active, shared]", "work")
    assert not matches_filter(t, "project == $active", None)
    assert matches_filter(t, "not status == done")


def test_relative_dates_sort_and_limit() -> None:
    today = datetime.now().date().isoformat()
    recent = _base_task(
        id="t1",
        status="done",
        priority="urgent",
        created_at=f"{today}T09:00:00+00:00",
        updated_at=f"{today}T10:00:00+00:00",
    )
    old = _base_task(id="t2", status="done", priority="low")
    mid = _base_task(id="t3", status="todo", priority="high", position=500)

    assert [t["id"] for t in query_tasks([recent, old], filter_expr="created_at >= -7d")] == ["t1"]
    assert [
        t["id"]
        for t in query_tasks([recent, old, mid], filter_expr="status == done and updated_at >= -7d")
    ] == ["t1"]
    assert [
        t["id"] for t in query_tasks([old, recent, mid], sort_expr="priority desc", limit=2)
    ] == ["t1", "t3"]


def test_parentheses_and_not_grouping() -> None:
    work_planned = _base_task(id="t1", project_id="work", planned_date="2026-12-30")
    personal_planned = _base_task(id="t2", project_id="personal", planned_date="2026-12-30")
    work_no_date = _base_task(id="t3", project_id="work", due_date=None, planned_date=None)

    expr = "project == $active and (due != null or planned != null)"
    assert [
        t["id"]
        for t in query_tasks(
            [work_planned, personal_planned, work_no_date],
            filter_expr=expr,
            active_project_id="work",
        )
    ] == ["t1"]
    assert matches_filter(work_no_date, "not (due != null or planned != null)")
    assert not matches_filter(work_planned, "not (due != null or planned != null)")
    assert matches_filter(work_planned, "not (status == done or status == archive)")
    # Quoted value containing 'and' / 'or' must stay intact.
    t_quoted = _base_task(tags=["work and play"])
    assert matches_filter(t_quoted, 'tags contains "work and play"')


def test_free_text_fallback_and_syntax_errors() -> None:
    t = _base_task(title="Buy milk", body="Whole milk from corner store")
    assert matches_filter(t, "milk")
    assert matches_filter(t, "corner store")
    assert matches_filter(t, "milk and status == todo")
    assert not matches_filter(t, "gaegea")
    assert not matches_filter(t, "gaegea and status == todo")

    for bad in [
        "(status == todo",
        "status == todo)",
        "()",
        "status == todo and",
        "or status == todo",
        "not",
        "status === done",
        "status = done",
    ]:
        try:
            validate_filter(bad)
            raise AssertionError(f"Expected FilterSyntaxError for: {bad!r}")
        except FilterSyntaxError:
            pass
