"""Writing a file from the page: it is the file the writer read, line endings and mode are kept, and what is not text is left alone.

    python3 -B -m unittest discover -s skills/contract-factory/tests
"""
import hashlib
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import refs  # noqa: E402


def sha(data):
    return hashlib.sha1(data).hexdigest()


class Write(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp)
        self.root = Path(tmp).resolve() / "project"
        (self.root / "src").mkdir(parents=True)
        self.refs = refs.Refs(self.root, self.root, lambda: [])

    def put(self, name, data):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        return p

    def test_read_gives_the_hash_and_says_it_can_be_edited(self):
        self.put("src/a.py", b"x = 1\n")
        d = self.refs.read("src/a.py")
        self.assertEqual((d["sha"], d["editable"]), (sha(b"x = 1\n"), True))

    def test_a_save_replaces_the_file_and_gives_the_new_hash(self):
        p = self.put("src/a.py", b"x = 1\n")
        out = self.refs.write("src/a.py", "x = 2\n", sha(b"x = 1\n"))
        self.assertEqual((out, p.read_bytes()), ({"ok": True, "sha": sha(b"x = 2\n")}, b"x = 2\n"))

    def test_a_file_that_moved_meanwhile_is_not_overwritten(self):
        p = self.put("src/a.py", b"x = 1\n")
        out = self.refs.write("src/a.py", "mine\n", sha(b"older\n"))
        self.assertEqual((out["error"], out["sha"], p.read_bytes()), ("conflict", sha(b"x = 1\n"), b"x = 1\n"))

    def test_crlf_files_stay_crlf(self):
        p = self.put("src/w.txt", b"a\r\nb\r\n")
        self.refs.write("src/w.txt", "a\nc\n", sha(b"a\r\nb\r\n"))
        self.assertEqual(p.read_bytes(), b"a\r\nc\r\n")

    def test_the_mode_is_kept_and_no_temp_file_is_left(self):
        p = self.put("src/run.sh", b"echo 1\n")
        os.chmod(p, 0o755)
        self.refs.write("src/run.sh", "echo 2\n", sha(b"echo 1\n"))
        self.assertEqual(p.stat().st_mode & 0o777, 0o755)
        self.assertEqual(sorted(x.name for x in p.parent.iterdir()), ["run.sh"])

    def test_binary_and_missing_files_and_paths_outside_are_refused(self):
        self.put("src/b.bin", b"\0\1\2")
        (self.root.parent / "outside.txt").write_text("x")
        self.assertEqual(self.refs.write("src/b.bin", "x", sha(b"\0\1\2"))["error"], "notext")
        self.assertEqual(self.refs.write("src/none.txt", "x", "")["error"], "gone")
        self.assertEqual(self.refs.write("../outside.txt", "x", sha(b"x"))["error"], "gone")
        self.assertEqual((self.root.parent / "outside.txt").read_text(), "x")

    def test_hidden_and_secret_files_can_be_written_now_that_nothing_is_excluded(self):
        p = self.put(".env", b"A=1\n")
        self.assertTrue(self.refs.write(".env", "A=2\n", sha(b"A=1\n"))["ok"])
        self.assertEqual(p.read_bytes(), b"A=2\n")


if __name__ == "__main__":
    unittest.main()
