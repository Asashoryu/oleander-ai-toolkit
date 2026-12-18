"""Every file inside the project opens, hidden folders and secrets included; nothing outside the project does.

    python3 -B -m unittest discover -s skills/contract-factory/tests
"""
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import refs  # noqa: E402


class NoExclusions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp)
        base = Path(tmp).resolve()
        self.root = base / "project"
        for f in (".docs/contract-flow/contracts/a.md", ".docs/docs/guida.md", ".docs/.private/x.md", ".docs/keys/server.pem",
                  ".env", ".env.example", ".git/config", "src/a.py"):
            p = self.root / f
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("x")
        (base / "outside.txt").write_text("x")
        contracts = [{"id": "a", "path": ".docs/contract-flow/contracts/a.md"}]
        self.refs = refs.Refs(self.root, self.root / ".docs/contract-flow", lambda: contracts)

    def found(self, name):
        return self.refs.find(name) is not None

    def test_everything_inside_the_project_opens(self):
        for name in ("a", ".docs/docs/guida.md", ".docs/.private/x.md", ".docs/keys/server.pem", ".env", ".env.example",
                     ".git/config", "src/a.py"):
            self.assertTrue(self.found(name), name)

    def test_site_serves_them_too(self):
        for name in (".env", ".docs/keys/server.pem", ".docs/docs/guida.md"):
            self.assertIsNotNone(self.refs.site(name), name)

    def test_nothing_outside_the_project(self):
        self.assertFalse(self.found("../outside.txt"))
        self.assertIsNone(self.refs.site("../outside.txt"))

    def test_folder_lists_hidden_entries(self):
        names = {e["name"] for e in self.refs.folder(".docs", sorted((self.root / ".docs").iterdir()))["entries"]}
        self.assertTrue({".private", "keys", "docs"} <= names)


if __name__ == "__main__":
    unittest.main()
