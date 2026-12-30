import importlib.util
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
module = importlib.util.spec_from_file_location("ci_scope", ROOT / "scripts/ci_scope.py")
scope = importlib.util.module_from_spec(module)
module.loader.exec_module(scope)


class ClassificationTests(unittest.TestCase):
    def test_known_isolated_paths(self):
        self.assertEqual(scope.classify(["README.md", "docs/start.md", "api/server.cjs",
                                         "clients/test.mjs", "examples/demo.js",
                                         "tests/desktop-focus.cjs"]), scope.NONE)
        self.assertEqual(scope.classify(["web/index.html", "web/landing.css", "web/downloads.js"]),
                         scope.NONE)

    def test_native_scope(self):
        self.assertEqual(scope.classify(["android/mobile.html", "scripts/android.sh"]),
                         {**scope.NONE, "android": True})
        self.assertEqual(scope.classify(["desktop/main.cjs", "scripts/electron.sha256"]),
                         {**scope.NONE, "desktop": True})
        self.assertEqual(scope.classify(["android/FloatingMic.java", "desktop/preload.cjs"]), scope.FULL)
        self.assertEqual(scope.classify(["android/FloatingMic.java", "web/landing.css"]),
                         {**scope.NONE, "android": True})

    def test_fail_inclusive_shared_and_unknown(self):
        for path in ["web/engine.js", "web/clean.js", "web/app.js", "web/fast.wasm",
                     "web/image-tools.js", "web/document-tools.html", "web/font.woff2",
                     "web/models/example.bin", "scripts/models.sh", "scripts/engine.sha256",
                     "scripts/stage.py", ".github/workflows/build.yml", "unknown.txt",
                     "web/unknown.js"]:
            self.assertEqual(scope.classify([path]), scope.FULL, path)
        self.assertEqual(scope.classify([]), scope.FULL)
        self.assertEqual(scope.classify(["README.md", "web/landing.css", "web/engine.js"]),
                         scope.FULL)

    def test_site_only_web_paths_match_native_stage_exclusions(self):
        import ast
        tree = ast.parse((ROOT / "scripts/stage.py").read_text())
        # Detect the explicit exclusion list in stage() rather than trusting
        # a manually maintained duplicate. A stage change must update this test.
        lists = [n for n in ast.walk(tree) if isinstance(n, ast.List)
                 and all(isinstance(e, ast.Constant) and isinstance(e.value, str)
                         for e in n.elts)]
        expected = {Path(p).name for p in scope.SITE_ONLY if p.startswith("web/")}
        self.assertTrue(any({e.value for e in n.elts} == expected for n in lists))


class GitTests(unittest.TestCase):
    def test_events_renames_deletions_and_fallback(self):
        old = os.getcwd()
        with tempfile.TemporaryDirectory() as directory:
            try:
                os.chdir(directory)
                def git(*args):
                    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL).decode().strip()
                git("init", "-b", "main")
                git("config", "user.email", "ci@example.invalid")
                git("config", "user.name", "CI Test")
                Path("web").mkdir()
                Path("web/engine.js").write_text("old\n")
                Path("README.md").write_text("one\n")
                git("add", ".")
                git("commit", "-m", "initial")
                start = git("rev-parse", "HEAD")
                git("mv", "web/engine.js", "web/landing.js")
                Path("README.md").write_text("two\n")
                git("add", ".")
                git("commit", "-m", "rename and documentation")
                head = git("rev-parse", "HEAD")
                paths = scope.changed_paths("push", "refs/heads/main", {"before": start, "after": head})
                self.assertEqual(set(paths), {"README.md", "web/engine.js", "web/landing.js"})
                self.assertEqual(scope.classify(paths), scope.FULL)
                self.assertEqual(set(scope.changed_paths("pull_request", "refs/pull/1/merge",
                    {"pull_request": {"base": {"sha": start}, "head": {"sha": head}}})), set(paths))
                git("rm", "web/landing.js")
                git("commit", "-m", "delete site-only file")
                final = git("rev-parse", "HEAD")
                self.assertEqual(scope.changed_paths("push", "refs/heads/main",
                    {"before": head, "after": final}), ["web/landing.js"])
                self.assertIsNone(scope.changed_paths("push", "refs/tags/v1", {"before": start, "after": head}))
                self.assertIsNone(scope.changed_paths("workflow_dispatch", "refs/heads/main", {}))
                self.assertIsNone(scope.changed_paths("push", "refs/heads/main", {"before": "0"*40, "after": head}))
                self.assertIsNone(scope.changed_paths("push", "refs/heads/main", {"before": head, "after": start}))
                self.assertIsNone(scope.changed_paths("pull_request", "refs/pull/1/merge", {}))
            finally:
                os.chdir(old)


if __name__ == "__main__":
    unittest.main()
