"""The live page keeps following the workspace when its folder is moved while the server runs.

    python3 -B -m unittest discover -s skills/contract-factory/tests
"""
import importlib.util
import shutil
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("factory_build", Path(__file__).resolve().parents[1] / "build.py")
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)

OLD, NEW = "docs/contract-flow", ".docs/contract-flow"
CONTRACT = """---
name: sample
implements: []
enforces:
  - src/
---

# sample

## Purpose
{text}
"""


class WorkspaceMove(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp)
        self.root = (Path(tmp) / "project").resolve()
        (self.root / OLD / "contracts").mkdir(parents=True)
        self.point_to(OLD)
        self.write(OLD, "first")
        self.live = build.Live(self.root)
        self.addCleanup(self.live.close)
        threading.Thread(target=self.live.watch, daemon=True).start()
        time.sleep(1.5)

    def point_to(self, ws):
        (self.root / "CLAUDE.md").write_text(f"Contract-flow workspace: {ws}\n")

    def write(self, ws, text):
        (self.root / ws / "contracts" / "sample.md").write_text(CONTRACT.format(text=text))

    def move(self):
        (self.root / ".docs").mkdir()
        shutil.move(self.root / OLD, self.root / NEW)

    def assert_shows(self, text, within=15):
        end = time.time() + within
        while text not in self.live.data and time.time() < end:
            time.sleep(0.2)
        self.assertIn(text, self.live.data)

    def test_edit_in_place(self):
        self.write(OLD, "edited in place")
        self.assert_shows("edited in place")

    def test_edit_after_a_move(self):
        self.move()
        self.point_to(NEW)
        time.sleep(5)
        self.write(NEW, "edited after the move")
        self.assert_shows("edited after the move")
        self.assertEqual(self.live.ws, self.root / NEW)
        self.assertEqual(self.live.refs.ws, self.root / NEW)

    def test_move_seen_halfway(self):
        self.move()  # the folder is gone and CLAUDE.md still names the old one
        time.sleep(5)
        self.assertIn("first", self.live.data)  # the page is not emptied meanwhile
        self.point_to(NEW)
        self.write(NEW, "edited after a slow move")
        self.assert_shows("edited after a slow move")


if __name__ == "__main__":
    unittest.main()
