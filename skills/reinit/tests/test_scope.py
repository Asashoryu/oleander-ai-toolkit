"""The scope as the obligation to check: what a file written by hand calls for, the check that empties it, the ticket on a failure.

    python3 -B -m unittest discover -s skills/reinit/tests
"""
import contextlib
import importlib.util
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("contract_tools", Path(__file__).resolve().parents[1] / "templates" / "contract-tools.py")
ct = importlib.util.module_from_spec(spec)
sys.modules["contract_tools"] = ct
spec.loader.exec_module(ct)


class Scope(unittest.TestCase):
    def setUp(self):
        tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, tmp)
        self.ctx = SimpleNamespace(root=tmp, ws=tmp / "ws", base=tmp / "ws/contracts", tix=tmp / "ws/tickets")
        self.ctx.ws.mkdir()
        self.fms = {"root": {"root": "yes", "_clauses": ["all"]}, "api": {"_clauses": ["a1", "a2"]}, "docs": {"_clauses": ["d1"]}}
        self.governed = {"src/api.py": ["root", "api"], "docs/a.md": ["root", "docs"], "src/both.py": ["api", "docs"]}
        self.results, self.errors, self.tickets, self.locks, self.building = {}, [], [], {}, set()
        names = ("load_all", "run_lint", "governors", "verify_clause", "new_ticket", "read_locks", "read_stages", "find_ticket_for", "change_status")
        saved = {n: getattr(ct, n) for n in names}
        self.addCleanup(lambda: [setattr(ct, n, f) for n, f in saved.items()])
        ct.load_all = lambda ctx: (set(self.fms), self.fms, [])
        ct.run_lint = lambda ctx, quiet=False: (self.errors, [], self.fms, {})
        ct.governors = lambda ctx, fms, p: self.governed.get(p, [])
        ct.verify_clause = lambda ctx, fm, cid, clause: self.results.get(f"{cid}#{clause}", ("PASS", ""))
        ct.new_ticket = lambda ctx, name, c, k, d, actor, reason, texts: self.tickets.append((name, c, k, d)) or f"T-{name}"
        ct.read_locks = lambda ctx: self.locks
        self.ticket_file, self.closed = None, []
        ct.find_ticket_for = lambda ctx, c, k: self.ticket_file
        ct.change_status = lambda ctx, tid, new, actor, reason: self.closed.append((tid, new)) or tid
        ct.read_stages = lambda ctx: ([{"name": n, "status": "building"} for n in self.building], [])

    def run_scope(self, scmd, **kw):
        a = SimpleNamespace(scmd=scmd, items=kw.pop("items", []), path=kw.pop("path", ""), dry=kw.pop("dry", False))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            rc = ct.cmd_scope(self.ctx, a)
        return rc, out.getvalue()

    def scope(self):
        return ct.scope_items(self.ctx)

    def test_a_written_file_calls_for_the_contracts_that_govern_it_not_the_root(self):
        rc, out = self.run_scope("touch", path="src/api.py")
        self.assertEqual((rc, json.loads(out)["contracts"], self.scope()), (0, ["api"], ["api"]))

    def test_a_written_contract_calls_for_itself(self):
        rc, out = self.run_scope("touch", path="ws/contracts/docs.md")
        self.assertEqual(self.scope(), ["docs"])

    def test_a_record_or_an_ungoverned_file_adds_nothing_and_says_which(self):
        _, out = self.run_scope("touch", path="ws/tickets/T-x.md")
        self.assertTrue(json.loads(out)["record"])
        _, out = self.run_scope("touch", path="other/file.txt")
        self.assertTrue(json.loads(out)["off_contract"])
        self.assertEqual(self.scope(), [])

    def test_dry_changes_nothing(self):
        self.run_scope("touch", path="src/api.py", dry=True)
        self.assertEqual(self.scope(), [])

    def test_a_contract_locked_by_a_building_stage_refuses(self):
        self.locks, self.building = {"docs": ("other", "now")}, {"other"}
        rc, out = self.run_scope("touch", path="ws/contracts/docs.md")
        self.assertEqual((rc, json.loads(out)["refused"], self.scope()), (2, True, []))

    def test_a_locked_code_file_is_a_note_not_a_refusal(self):
        self.locks, self.building = {"api": ("other", "now")}, {"other"}
        rc, out = self.run_scope("touch", path="src/api.py")
        self.assertEqual((rc, json.loads(out)["locked"], self.scope()), (0, {"api": "other"}, ["api"]))

    def test_the_check_takes_out_what_passes(self):
        self.run_scope("add", items=["api", "docs/a.md"])
        rc, out = self.run_scope("check")
        self.assertEqual((rc, self.scope(), self.tickets), (0, [], []))

    def test_a_failing_clause_opens_a_ticket_and_keeps_the_entry(self):
        self.run_scope("add", items=["api", "docs"])
        self.results = {"api#a2": ("FAIL", "exit code not 0")}
        rc, out = self.run_scope("check")
        self.assertEqual((rc, self.scope(), self.tickets), (1, ["api"], [("a2", "api", "a2", "escalate")]))

    def test_a_file_calling_for_two_contracts_stays_until_both_pass(self):
        self.run_scope("add", items=["src/both.py"])
        self.results = {"docs#d1": ("FAIL", "x")}
        self.run_scope("check")
        self.assertEqual(self.scope(), ["src/both.py"])

    def test_judged_clauses_do_not_keep_the_entry(self):
        self.run_scope("add", items=["api"])
        self.results = {"api#a1": ("JUDGE", "ai-check")}
        rc, out = self.run_scope("check")
        self.assertEqual((rc, self.scope()), (0, []))
        self.assertIn("api#a1", out)

    def test_an_entry_no_contract_governs_stays(self):
        self.run_scope("add", items=["nowhere/x.txt"])
        self.run_scope("check")
        self.assertEqual(self.scope(), ["nowhere/x.txt"])

    def test_a_ticket_the_check_opened_closes_when_its_clause_passes_again_and_only_that_one(self):
        for who, closes in (("factory", True), ("agent", False)):
            f = self.ctx.ws / "T-x.md"
            f.write_text(f"---\nid: T-x\nstatus: open\n---\n## Log\n- 2026-01-01T10:00 · {who} · opened · escalate: x\n")
            self.ticket_file, self.closed = f, []
            self.run_scope("add", items=["api"])
            self.run_scope("check")
            self.assertEqual(bool(self.closed), closes, who)

    def test_remove_and_clear(self):
        self.run_scope("add", items=["api", "docs"])
        self.run_scope("remove", items=["api", "ghost"])
        self.assertEqual(self.scope(), ["docs"])
        self.run_scope("clear")
        self.assertEqual(self.scope(), [])


if __name__ == "__main__":
    unittest.main()
