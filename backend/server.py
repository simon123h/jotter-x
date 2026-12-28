"""Minimal HTTP API for managing a Jotter-compatible Markdown vault."""

from __future__ import annotations

import argparse
import hashlib
import json
import mimetypes
import os
import sys
import threading
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

from recurrence import roll_over
from vault import (
    _CACHE_LOCK,
    _TASK_CACHE,
    DEFAULT_BUCKETS,
    _extract_buckets,
    _merge_buckets,
    atomic_write,
    body_hash,
    dump_frontmatter,
    is_task_file,
    list_projects,
    list_tasks,
    parse_frontmatter,
    purge_old_done,
    read_task_file,
    resolve_within,
    slugify,
    write_task_file,
)

_LOOPBACK_HOSTS = {"127.0.0.1", "::1", "localhost"}


def _host_without_port(raw_host: str) -> str:
    host = raw_host.strip().lower()
    if host.startswith("["):
        end = host.find("]")
        return host[1:end] if end != -1 else host
    return host.split(":", 1)[0]


def _safe_loopback_origin(origin: str | None) -> str | None:
    """Return a sanitized loopback Origin string, or None if invalid/non-loopback."""
    if not origin or "\r" in origin or "\n" in origin:
        return None
    parsed = urlparse(origin)
    host = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or host not in _LOOPBACK_HOSTS:
        return None
    try:
        port = f":{parsed.port}" if parsed.port is not None else ""
    except ValueError:
        return None
    bracketed = f"[{host}]" if ":" in host else host
    return f"{parsed.scheme}://{bracketed}{port}"


def is_local_request_allowed(
    bind_host: str, host_header: str | None, origin_header: str | None
) -> bool:
    if _host_without_port(bind_host) not in _LOOPBACK_HOSTS:
        return True
    if host_header and _host_without_port(host_header) not in _LOOPBACK_HOSTS:
        return False
    return not (origin_header and _safe_loopback_origin(origin_header) is None)


class VaultHandler(BaseHTTPRequestHandler):
    vault_dir: Path
    static_dir: Path | None = None

    def log_message(self, format: str, *args: Any) -> None:
        ts = datetime.now().strftime("%H:%M:%S")
        if len(args) >= 2 and isinstance(args[0], str) and " " in args[0]:
            req = " ".join(args[0].split(" ", 2)[:2])
            sys.stderr.write(f"[{ts}] {req} {args[1]}\n")
        else:
            sys.stderr.write(f"[{ts}] {format % args if args else format}\n")

    def _send_json(self, status: int, payload: Any) -> None:
        self.send_response(status)
        safe_origin = _safe_loopback_origin(self.headers.get("Origin"))
        if safe_origin:
            self.send_header("Access-Control-Allow-Origin", safe_origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if status == HTTPStatus.NO_CONTENT:
            self.end_headers()
            return
        raw = json.dumps(payload).encode("utf-8")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _guard_local(self) -> bool:
        bind_host = str(self.server.server_address[0])
        if not is_local_request_allowed(
            bind_host, self.headers.get("Host"), self.headers.get("Origin")
        ):
            self._send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden"})
            return False
        return True

    def _bad_request(self, msg: str = "Invalid path") -> None:
        self._send_json(HTTPStatus.BAD_REQUEST, {"error": msg})

    def _resolve_or_400(self, base: Path, *parts: str, msg: str = "Invalid path") -> Path | None:
        try:
            return resolve_within(base, *parts)
        except ValueError:
            self._bad_request(msg)
            return None

    def _parts(self) -> list[str]:
        return [unquote(p) for p in urlparse(self.path).path.strip("/").split("/") if p]

    def _not_found(self, msg: str = "Not found") -> None:
        self._send_json(HTTPStatus.NOT_FOUND, {"error": msg})

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_OPTIONS(self) -> None:
        if not self._guard_local():
            return
        self._send_json(HTTPStatus.NO_CONTENT, {})

    def do_GET(self) -> None:
        if not self._guard_local():
            return
        match self._parts():
            case ["api", "projects"]:
                self._send_json(HTTPStatus.OK, list_projects(self.vault_dir))
            case ["api", "projects", pid, "tasks"]:
                if (
                    proj_dir := self._resolve_or_400(self.vault_dir, pid, msg="Invalid project id")
                ) is None:
                    return
                if not proj_dir.is_dir():
                    return self._not_found("Project not found")
                query = parse_qs(urlparse(self.path).query)
                excluded = {
                    s.strip().lower() for s in query.get("exclude", [""])[0].split(",") if s.strip()
                }
                tasks = list_tasks(proj_dir, pid)
                if excluded:
                    tasks = [t for t in tasks if t["status"].lower() not in excluded]
                tasks.sort(key=lambda t: (t["position"], t["title"].lower()))
                self._send_json(HTTPStatus.OK, tasks)
            case parts if self.static_dir and parts[:1] != ["api"]:
                rel = "/".join(parts) or "index.html"
                target = (self.static_dir / rel).resolve()
                if not target.is_file() or self.static_dir.resolve() not in target.parents:
                    target = self.static_dir / "index.html"
                if not target.is_file():
                    return self._not_found()
                mime, _ = mimetypes.guess_type(str(target))
                raw = target.read_bytes()
                etag = (
                    None
                    if target.name == "index.html"
                    else f'"{hashlib.sha256(raw).hexdigest()[:16]}"'
                )
                not_modified = etag is not None and self.headers.get("If-None-Match") == etag
                self.send_response(HTTPStatus.NOT_MODIFIED if not_modified else HTTPStatus.OK)
                self.send_header("Cache-Control", "no-store" if etag is None else "no-cache")
                if etag is not None:
                    self.send_header("ETag", etag)
                if not not_modified:
                    self.send_header("Content-Type", mime or "application/octet-stream")
                    self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                if not not_modified:
                    self.wfile.write(raw)
            case _:
                self._not_found()

    def do_POST(self) -> None:
        if not self._guard_local():
            return
        match self._parts():
            case ["api", "projects"]:
                payload = self._read_json()
                title = (
                    str(payload.get("title") or "Untitled Project").strip() or "Untitled Project"
                )
                used_ids = {p.name.lower() for p in self.vault_dir.iterdir() if p.is_dir()}
                project_id = slugify(title, used_ids)
                proj_dir = resolve_within(self.vault_dir, project_id)
                proj_dir.mkdir(parents=True, exist_ok=True)
                buckets = list(DEFAULT_BUCKETS)
                atomic_write(
                    proj_dir / "index.md", dump_frontmatter({"title": title, "buckets": buckets})
                )
                self._send_json(
                    HTTPStatus.CREATED, {"id": project_id, "title": title, "buckets": buckets}
                )
            case ["api", "projects", pid, "tasks"]:
                if (
                    proj_dir := self._resolve_or_400(self.vault_dir, pid, msg="Invalid project id")
                ) is None:
                    return
                if not proj_dir.is_dir():
                    return self._not_found("Project not found")
                payload = self._read_json()
                used_ids = {p.stem.lower() for p in self.vault_dir.glob("*/*.md")}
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
                    "repeat": payload.get("repeat")
                    if isinstance(payload.get("repeat"), dict)
                    else None,
                    "body": payload.get("body") or "",
                }
                task["body_hash"] = body_hash(task["body"])
                write_task_file(proj_dir / f"{task_id}.md", task)
                self._send_json(HTTPStatus.CREATED, task)
            case _:
                self._not_found()

    def do_PATCH(self) -> None:
        if not self._guard_local():
            return
        match self._parts():
            case ["api", "projects", pid]:
                if (
                    proj_dir := self._resolve_or_400(self.vault_dir, pid, msg="Invalid project id")
                ) is None:
                    return
                if not proj_dir.is_dir():
                    return self._not_found("Project not found")
                updates = self._read_json()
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
                self._send_json(HTTPStatus.OK, {"id": pid, "buckets": _extract_buckets(meta)})
            case ["api", "projects", pid, "tasks", tid]:
                if (
                    task_path := self._resolve_or_400(
                        self.vault_dir, pid, f"{tid}.md", msg="Invalid project or task id"
                    )
                ) is None:
                    return
                if not task_path.is_file():
                    return self._not_found("Task not found")
                parsed = parse_frontmatter(task_path.read_text(encoding="utf-8"))
                existing_meta = parsed[0]
                current = read_task_file(task_path, pid, parsed)
                updates = self._read_json()
                expected_hash = updates.get("expected_body_hash")
                if (
                    isinstance(expected_hash, str)
                    and expected_hash
                    and expected_hash != current["body_hash"]
                ):
                    return self._send_json(
                        HTTPStatus.CONFLICT,
                        {"error": "conflict", "current_body_hash": current["body_hash"]},
                    )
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
                    if (
                        target_dir := self._resolve_or_400(
                            self.vault_dir, target_proj, msg="Invalid target project id"
                        )
                    ) is None:
                        return
                    if (
                        target_task_path := self._resolve_or_400(
                            target_dir, f"{tid}.md", msg="Invalid target project id"
                        )
                    ) is None:
                        return
                    if not target_dir.is_dir():
                        return self._not_found("Target project not found")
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
                self._send_json(HTTPStatus.OK, current)
            case _:
                self._not_found()

    def do_DELETE(self) -> None:
        if not self._guard_local():
            return
        match self._parts():
            case ["api", "projects", pid, "tasks", tid]:
                if (
                    task_path := self._resolve_or_400(
                        self.vault_dir, pid, f"{tid}.md", msg="Invalid project or task id"
                    )
                ) is None:
                    return
                if not task_path.is_file():
                    return self._not_found("Task not found")
                task_path.unlink()
                with _CACHE_LOCK:
                    _TASK_CACHE.pop(task_path, None)
                self._send_json(HTTPStatus.NO_CONTENT, {})
            case _:
                self._not_found()


class QuietHTTPServer(ThreadingHTTPServer):
    def handle_error(self, request: Any, client_address: Any) -> None:
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
            return
        super().handle_error(request, client_address)


def load_dotenv(path: Path = Path(".env")) -> None:
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        os.environ.setdefault(key.strip(), val.strip().strip('"').strip("'"))


def main() -> None:
    load_dotenv()
    default_vault = os.environ.get("VAULT_PATH") or "./vault"
    here = Path(__file__).resolve().parent
    default_static = (
        here / "static" if (here / "static").is_dir() else here.parent / "frontend" / "dist"
    )
    default_purge = int(os.environ.get("PURGE_DONE_DAYS") or 90)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vault", type=Path, default=Path(default_vault), help="Path to the vault")
    parser.add_argument(
        "--static", type=Path, default=default_static, help="Optional static dist directory"
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument(
        "--purge-done-days",
        type=int,
        default=default_purge,
        help="Purge done tasks older than N days on startup (default: 90, 0 = off)",
    )
    args = parser.parse_args()

    VaultHandler.vault_dir = args.vault.resolve()
    VaultHandler.vault_dir.mkdir(parents=True, exist_ok=True)
    VaultHandler.static_dir = (
        args.static.resolve() if args.static and args.static.is_dir() else None
    )
    server = QuietHTTPServer((args.host, args.port), VaultHandler)
    print(f"Serving {VaultHandler.vault_dir} on http://{args.host}:{args.port}")

    def _startup_scan() -> None:
        loaded, purged, load_elapsed, purge_elapsed = purge_old_done(
            VaultHandler.vault_dir, args.purge_done_days
        )
        print(f"Loaded {loaded} tasks in {load_elapsed:.2f}s")
        if purged:
            print(
                f"Purged {purged} done tasks older than {args.purge_done_days} days in {purge_elapsed:.2f}s"
            )

    threading.Thread(target=_startup_scan, daemon=True).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.server_close()


if __name__ == "__main__":
    main()
