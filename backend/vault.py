"""Markdown task vault storage, frontmatter parsing, caching, and atomic writes."""

from __future__ import annotations

import hashlib
import os
import random
import re
import string
import tempfile
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml

from recurrence import roll_over

IGNORED_FILES = {"index.md", "readme.md"}


DEFAULT_BUCKETS = ["todo", "doing", "done"]


RESERVED_NAMES = {
    "index",
    "readme",
    "con",
    "prn",
    "aux",
    "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}


CHAR_REPLACEMENTS = str.maketrans(
    {
        "ä": "ae",
        "ö": "oe",
        "ü": "ue",
        "ß": "ss",
        "æ": "ae",
        "œ": "oe",
        "ø": "o",
        "ł": "l",
        "đ": "d",
    }
)


KNOWN_TASK_KEYS = (
    "type",
    "id",
    "project_id",
    "title",
    "status",
    "position",
    "tags",
    "due_date",
    "planned_date",
    "priority",
    "color",
    "created_at",
    "updated_at",
)


def is_task_file(name: str) -> bool:
    return name.endswith(".md") and not name.startswith(".") and name.lower() not in IGNORED_FILES


def parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    lines = text.splitlines(keepends=True)
    if not lines or lines[0].rstrip() != "---":
        return {}, text
    end_idx = next((i for i in range(1, len(lines)) if lines[i].rstrip() == "---"), None)
    if end_idx is None:
        return {}, text
    data = yaml.safe_load("".join(lines[1:end_idx]))
    if not isinstance(data, dict):
        data = {}
    body = "".join(lines[end_idx + 1 :]).lstrip("\r\n")
    return data, body


def dump_frontmatter(meta: dict[str, Any], body: str = "") -> str:
    yaml_text = yaml.safe_dump(meta, sort_keys=False, allow_unicode=True).strip()
    return f"---\n{yaml_text}\n---\n\n{body}" if body else f"---\n{yaml_text}\n---\n"


def resolve_within(base: Path, *parts: str) -> Path:
    """Resolve `base / parts` and ensure the result stays strictly inside `base`."""
    base_resolved = base.resolve()
    for part in parts:
        if not part or "/" in part or "\\" in part or "\x00" in part or part in {".", ".."}:
            raise ValueError("Invalid path segment")
    candidate = base_resolved.joinpath(*parts).resolve()
    if not candidate.is_relative_to(base_resolved) or candidate == base_resolved:
        raise ValueError("Path escapes base directory")
    return candidate


def atomic_write(path: Path, content: str) -> None:
    fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        last_err: OSError | None = None
        for attempt in range(6):
            try:
                os.replace(tmp_path, path)
                return
            except PermissionError as err:
                last_err = err
                if attempt < 5:
                    time.sleep(0.01 * (2**attempt))
        if last_err is not None:
            raise last_err
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def slugify(title: str, used_ids: set[str]) -> str:
    text = title.lower().translate(CHAR_REPLACEMENTS)
    text = unicodedata.normalize("NFKD", text)
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    if len(text) > 60:
        cut = text[:60].rsplit("-", 1)[0]
        text = cut if cut else text[:60]
    base = text or "task"
    candidate = base
    while candidate.lower() in used_ids or candidate.lower() in RESERVED_NAMES:
        suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=4))
        candidate = f"{base}-{suffix}"
    used_ids.add(candidate.lower())
    return candidate


def _to_float(value: Any, default: float = 1000.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _extract_buckets(meta: dict[str, Any]) -> list[str]:
    raw = meta.get("buckets")
    if isinstance(raw, list) and raw:
        return [str(b["name"]) if isinstance(b, dict) and b.get("name") else str(b) for b in raw]
    return list(DEFAULT_BUCKETS)


def _merge_buckets(
    existing_raw: Any,
    requested: list[Any],
    rename: tuple[str, str] | None = None,
) -> list[Any]:
    """Update bucket order/names while preserving rich dict metadata from Jotter index.md."""
    by_name = {
        str(b["name"]): b
        for b in (existing_raw if isinstance(existing_raw, list) else [])
        if isinstance(b, dict) and b.get("name")
    }
    if rename and rename[0] in by_name and rename[1] not in by_name:
        by_name[rename[1]] = {**by_name[rename[0]], "name": rename[1]}
    return [dict(by_name[str(b)]) if str(b) in by_name else str(b) for b in requested]


def list_projects(vault_dir: Path) -> list[dict[str, Any]]:
    projects: list[dict[str, Any]] = []
    for entry in sorted(vault_dir.iterdir()):
        if not entry.is_dir() or entry.name.startswith("."):
            continue
        index_path = entry / "index.md"
        title = entry.name
        buckets = list(DEFAULT_BUCKETS)
        pos = 1000.0
        if index_path.is_file():
            meta, _ = parse_frontmatter(index_path.read_text(encoding="utf-8"))
            if meta.get("archived") is True:
                continue
            if meta.get("title"):
                title = str(meta["title"])
            buckets = _extract_buckets(meta)
            pos = _to_float(meta.get("position"))
        projects.append({"id": entry.name, "title": title, "buckets": buckets, "position": pos})
    projects.sort(key=lambda p: (p["position"], p["title"].lower()))
    return projects


_TASK_CACHE: dict[Path, tuple[int, dict[str, Any]]] = {}


_CACHE_LOCK = threading.Lock()


def list_tasks(proj_dir: Path, project_id: str, skip_errors: bool = False) -> list[dict[str, Any]]:
    entries: list[tuple[Path, int]] = []
    with os.scandir(proj_dir) as it:
        for entry in it:
            if not is_task_file(entry.name):
                continue
            entries.append((Path(entry.path), entry.stat(follow_symlinks=False).st_mtime_ns))

    tasks: list[dict[str, Any]] = []
    misses: list[tuple[Path, int]] = []
    with _CACHE_LOCK:
        for path, mtime in entries:
            cached = _TASK_CACHE.get(path)
            if cached and cached[0] == mtime:
                tasks.append(dict(cached[1]))
            else:
                misses.append((path, mtime))

    def _load(item: tuple[Path, int]) -> tuple[Path, int, dict[str, Any]] | None:
        path, mtime = item
        try:
            return (path, mtime, read_task_file(path, project_id))
        except yaml.YAMLError:
            if skip_errors:
                return None
            raise

    if misses:
        if len(misses) > 1:
            with ThreadPoolExecutor(max_workers=min(8, len(misses))) as pool:
                loaded = [res for res in pool.map(_load, misses) if res is not None]
        else:
            res = _load(misses[0])
            loaded = [res] if res is not None else []
        with _CACHE_LOCK:
            for path, mtime, task in loaded:
                _TASK_CACHE[path] = (mtime, task)
                tasks.append(dict(task))

    return tasks


def body_hash(body: str) -> str:
    return hashlib.sha256(body.strip("\n").encode("utf-8")).hexdigest()


def read_task_file(
    path: Path,
    project_id: str,
    parsed: tuple[dict[str, Any], str] | None = None,
) -> dict[str, Any]:
    meta, body = (
        parsed if parsed is not None else parse_frontmatter(path.read_text(encoding="utf-8"))
    )
    due = meta.get("due_date") or meta.get("dueDate")
    planned = meta.get("planned_date") or meta.get("plannedDate")
    tags = meta.get("tags") if isinstance(meta.get("tags"), list) else []
    pos = _to_float(meta.get("position")) or 1000.0

    created = meta.get("created_at") or meta.get("createdAt")
    updated = meta.get("updated_at") or meta.get("updatedAt")
    rec = meta.get("repeat") or meta.get("recurrence") or meta.get("rrule")
    return {
        "id": path.stem,
        "project_id": project_id,
        "title": str(meta.get("title") or "Untitled Task"),
        "status": str(meta.get("status") or meta.get("bucket") or "todo"),
        "position": pos,
        "tags": [str(t) for t in tags],
        "due_date": str(due)[:10] if due else None,
        "planned_date": str(planned) if planned else None,
        "priority": str(meta.get("priority") or "none").lower(),
        "color": str(meta["color"]) if meta.get("color") else None,
        "created_at": str(created) if created else None,
        "updated_at": str(updated) if updated else None,
        "recurrence": str(rec) if rec else None,
        "repeat": meta.get("repeat") if isinstance(meta.get("repeat"), dict) else None,
        "body": body,
        "body_hash": body_hash(body),
    }


def write_task_file(
    path: Path, data: dict[str, Any], existing_meta: dict[str, Any] | None = None
) -> None:
    meta: dict[str, Any] = dict(existing_meta or {})
    now = datetime.now(UTC).isoformat(timespec="seconds")
    meta["type"] = "task"
    meta["id"] = data["id"]
    meta["project_id"] = data["project_id"]
    meta["title"] = data["title"]
    meta["status"] = data["status"]
    meta["position"] = data["position"]
    for key in ("tags", "due_date", "planned_date", "color", "repeat"):
        if data.get(key):
            meta[key] = data[key]
        else:
            meta.pop(key, None)
    if data.get("priority") and data["priority"] != "none":
        meta["priority"] = data["priority"]
    else:
        meta.pop("priority", None)
    meta.setdefault("created_at", now)
    meta["updated_at"] = now

    ordered = {k: meta[k] for k in KNOWN_TASK_KEYS if k in meta}
    for k, v in meta.items():
        if k not in ordered:
            ordered[k] = v

    body = data.get("body", "").strip("\n")
    content = dump_frontmatter(ordered, f"{body}\n" if body else "")
    atomic_write(path, content)


def purge_old_done(vault_dir: Path, days: int) -> tuple[int, int, float, float]:
    t0 = time.perf_counter()
    cutoff = datetime.now(UTC).timestamp() - days * 86_400 if days > 0 else None
    loaded = 0
    purged = 0
    purge_elapsed = 0.0
    for proj_dir in vault_dir.iterdir():
        if not proj_dir.is_dir() or proj_dir.name.startswith("."):
            continue
        for task in list_tasks(proj_dir, proj_dir.name, skip_errors=True):
            if cutoff and task["status"].lower() == "done" and task.get("updated_at"):
                try:
                    if datetime.fromisoformat(task["updated_at"]).timestamp() < cutoff:
                        md_file = proj_dir / f"{task['id']}.md"
                        tp0 = time.perf_counter()
                        md_file.unlink()
                        with _CACHE_LOCK:
                            _TASK_CACHE.pop(md_file, None)
                        purge_elapsed += time.perf_counter() - tp0
                        purged += 1
                        continue
                except ValueError:
                    pass
            loaded += 1
    load_elapsed = max(0.0, time.perf_counter() - t0 - purge_elapsed)
    return loaded, purged, load_elapsed, purge_elapsed


class VaultNotFoundError(LookupError):
    """Raised when a referenced project or task does not exist."""


class VaultConflictError(RuntimeError):
    """Raised when an optimistic body-hash check fails."""

    def __init__(self, current_body_hash: str) -> None:
        super().__init__("conflict")
        self.current_body_hash = current_body_hash


def create_project(vault_dir: Path, raw_title: Any) -> dict[str, Any]:
    title = str(raw_title or "Untitled Project").strip() or "Untitled Project"
    used_ids = {p.name.lower() for p in vault_dir.iterdir() if p.is_dir()}
    project_id = slugify(title, used_ids)
    proj_dir = resolve_within(vault_dir, project_id)
    proj_dir.mkdir(parents=True, exist_ok=True)
    buckets = list(DEFAULT_BUCKETS)
    atomic_write(proj_dir / "index.md", dump_frontmatter({"title": title, "buckets": buckets}))
    return {"id": project_id, "title": title, "buckets": buckets}


def update_project(vault_dir: Path, pid: str, updates: dict[str, Any]) -> dict[str, Any]:
    proj_dir = resolve_within(vault_dir, pid)
    if not proj_dir.is_dir():
        raise VaultNotFoundError("Project not found")
    index_path = proj_dir / "index.md"
    meta: dict[str, Any] = {}
    body = ""
    if index_path.is_file():
        meta, body = parse_frontmatter(index_path.read_text(encoding="utf-8"))
    if isinstance(updates.get("title"), str) and updates["title"].strip():
        meta["title"] = updates["title"].strip()
    if "position" in updates:
        meta["position"] = float(updates["position"])
    rename = updates.get("rename_bucket")
    rename_pair: tuple[str, str] | None = None
    if isinstance(rename, dict) and rename.get("from") and rename.get("to"):
        old_b, new_b = str(rename["from"]), str(rename["to"])
        rename_pair = (old_b, new_b)
        for p in proj_dir.glob("*.md"):
            if not is_task_file(p.name):
                continue
            parsed = parse_frontmatter(p.read_text(encoding="utf-8"))
            t = read_task_file(p, pid, parsed)
            if t["status"] == old_b:
                t["status"] = new_b
                write_task_file(p, t, parsed[0])
    requested = updates.get("buckets")
    if isinstance(requested, list):
        meta["buckets"] = _merge_buckets(meta.get("buckets"), requested, rename_pair)
    elif rename_pair:
        old_b, new_b = rename_pair
        renamed = [new_b if b == old_b else b for b in _extract_buckets(meta)]
        meta["buckets"] = _merge_buckets(meta.get("buckets"), renamed, rename_pair)
    atomic_write(index_path, dump_frontmatter(meta, body))
    return {"id": pid, "buckets": _extract_buckets(meta)}


def create_task(vault_dir: Path, pid: str, payload: dict[str, Any]) -> dict[str, Any]:
    proj_dir = resolve_within(vault_dir, pid)
    if not proj_dir.is_dir():
        raise VaultNotFoundError("Project not found")
    used_ids = {p.stem.lower() for p in vault_dir.glob("*/*.md")}
    title = str(payload.get("title") or "Untitled Task").strip() or "Untitled Task"
    task_id = slugify(title, used_ids)
    task = {
        "id": task_id,
        "project_id": pid,
        "title": title,
        "status": str(payload.get("status") or "todo"),
        "position": float(payload.get("position") or 1000),
        "tags": payload.get("tags") or [],
        "due_date": payload.get("due_date"),
        "planned_date": payload.get("planned_date"),
        "priority": payload.get("priority") or "none",
        "color": payload.get("color"),
        "repeat": payload.get("repeat") if isinstance(payload.get("repeat"), dict) else None,
        "body": payload.get("body") or "",
    }
    task["body_hash"] = body_hash(task["body"])
    write_task_file(proj_dir / f"{task_id}.md", task)
    return task


def update_task(vault_dir: Path, pid: str, tid: str, updates: dict[str, Any]) -> dict[str, Any]:
    task_path = resolve_within(vault_dir, pid, f"{tid}.md")
    if not task_path.is_file():
        raise VaultNotFoundError("Task not found")
    parsed = parse_frontmatter(task_path.read_text(encoding="utf-8"))
    existing_meta = parsed[0]
    current = read_task_file(task_path, pid, parsed)
    expected_hash = updates.get("expected_body_hash")
    if isinstance(expected_hash, str) and expected_hash and expected_hash != current["body_hash"]:
        raise VaultConflictError(current["body_hash"])
    prev_status = current["status"]
    for key in (
        "title",
        "status",
        "position",
        "tags",
        "due_date",
        "planned_date",
        "priority",
        "color",
        "repeat",
        "body",
    ):
        if key in updates:
            current[key] = updates[key]
    target_proj = str(updates.get("project_id") or pid)
    if target_proj == pid and prev_status != "done" and current["status"] == "done":
        proj_buckets = list(DEFAULT_BUCKETS)
        proj_index = task_path.parent / "index.md"
        if proj_index.is_file():
            idx_meta, _ = parse_frontmatter(proj_index.read_text(encoding="utf-8"))
            proj_buckets = _extract_buckets(idx_meta)
        roll_over(
            current,
            existing_meta,
            datetime.now().date(),
            proj_buckets[0],
            previous_bucket=prev_status if prev_status != "archive" else None,
        )
    if target_proj != pid:
        target_dir = resolve_within(vault_dir, target_proj)
        target_task_path = resolve_within(target_dir, f"{tid}.md")
        if not target_dir.is_dir():
            raise VaultNotFoundError("Target project not found")
        target_buckets = list(DEFAULT_BUCKETS)
        target_index = target_dir / "index.md"
        if target_index.is_file():
            idx_meta, _ = parse_frontmatter(target_index.read_text(encoding="utf-8"))
            target_buckets = _extract_buckets(idx_meta)
        if current["status"] not in target_buckets:
            current["status"] = target_buckets[0]
        current["project_id"] = target_proj
        write_task_file(target_task_path, current, existing_meta)
        task_path.unlink()
        with _CACHE_LOCK:
            _TASK_CACHE.pop(task_path, None)
    else:
        write_task_file(task_path, current, existing_meta)
    current["body_hash"] = body_hash(current["body"])
    return current


def delete_task(vault_dir: Path, pid: str, tid: str) -> None:
    task_path = resolve_within(vault_dir, pid, f"{tid}.md")
    if not task_path.is_file():
        raise VaultNotFoundError("Task not found")
    task_path.unlink()
    with _CACHE_LOCK:
        _TASK_CACHE.pop(task_path, None)
