import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from server import list_projects, parse_frontmatter, slugify


def test_parse_frontmatter_and_slugify() -> None:
    meta, body = parse_frontmatter("---\ntitle: Hello\nstatus: todo\n---\n\nBody text\n")
    assert meta["title"] == "Hello"
    assert meta["status"] == "todo"
    assert body == "Body text\n"

    used: set[str] = set()
    assert slugify("Hello World!", used) == "hello-world"
    assert slugify("Hello World!", used).startswith("hello-world-")


def test_list_projects(tmp_path: Path) -> None:
    proj = tmp_path / "work"
    proj.mkdir()
    (proj / "index.md").write_text("---\ntitle: Work\nbuckets: [todo, done]\n---\n", encoding="utf-8")

    projects = list_projects(tmp_path)
    assert projects == [{"id": "work", "title": "Work", "buckets": ["todo", "done"]}]
