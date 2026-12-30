"""Conservatively select native preview packages for an Actions change set.

The shared test and site artifact always run. Keep the staged web/native
boundary in sync with scripts/stage.py; changes to that script, new paths,
unavailable history, tags and manual dispatches deliberately rebuild all.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import subprocess

FULL = {"android": True, "desktop": True}
NONE = dict.fromkeys(FULL, False)
# scripts/stage.py excludes exactly these files from the native packages.
SITE_ONLY = {"web/index.html", "web/landing.css", "web/landing.js",
             "web/downloads.js", "web/sw.js", "scripts/site.sh", "vercel.json"}
ANDROID_ONLY = {"scripts/android.sh"}
DESKTOP_ONLY = {"scripts/desktop.py", "scripts/runtime.py", "scripts/electron.sha256"}


def classify(paths: list[str]) -> dict[str, bool]:
    """Union native package requirements; unknown paths fail inclusive."""
    if not paths:
        return FULL.copy()
    scope = NONE.copy()
    for path in paths:
        # These files/directories are not consumed by native packaging. The
        # common test gate and all dedicated workflows still execute as before.
        if path in SITE_ONLY or path == "README.md" or (
            path.startswith("docs/") and path.endswith(".md")
        ) or path.startswith(("api/", "clients/", "examples/", "tests/")):
            continue
        if path.startswith("android/") or path in ANDROID_ONLY:
            scope["android"] = True
            continue
        if path.startswith("desktop/") or path in DESKTOP_ONLY:
            scope["desktop"] = True
            continue
        # Every other web asset (including standalone labs) is currently
        # staged into both native packages. Never assume a new file is isolated.
        return FULL.copy()
    return scope


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def changed_paths(event_name: str, ref: str, event: dict) -> list[str] | None:
    """Complete NUL-separated diff, or None when not provable."""
    try:
        if event_name == "pull_request":
            pr = event["pull_request"]
            head = pr["head"]["sha"]
            start = git("merge-base", pr["base"]["sha"], head).decode().strip()
        elif event_name == "push" and ref.startswith("refs/heads/"):
            start, head = event["before"], event["after"]
            if set(start) == {"0"}:
                return None
            git("merge-base", "--is-ancestor", start, head)
        else:
            return None
        # Disable rename detection so both old and new paths are examined.
        raw = git("diff", "--name-only", "--no-renames", "-z", start, head)
        return [p.decode("utf-8") for p in raw.split(b"\0") if p]
    except (KeyError, ValueError, OSError, TypeError, subprocess.CalledProcessError):
        return None


def main() -> None:
    try:
        event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
        paths = changed_paths(os.environ["GITHUB_EVENT_NAME"], os.environ["GITHUB_REF"], event)
    except (KeyError, OSError, ValueError, TypeError):
        paths = None
    scope = classify(paths) if paths is not None else FULL.copy()
    print("Boltz native CI scope:", json.dumps(scope),
          "| paths:", len(paths) if paths is not None else "unknown/full")
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
        for name, needed in scope.items():
            print(f"{name}={str(needed).lower()}", file=out)


if __name__ == "__main__":
    main()
