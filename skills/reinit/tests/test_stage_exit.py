"""The check that ends a stage: only what the stage changed is verified, and a failure keeps the stage open.

    python3 -B -m unittest discover -s skills/reinit/tests
"""
import importlib.util
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("contract_tools", Path(__file__).resolve().parents[1] / "templates" / "contract-tools.py")
ct = importlib.util.module_from_spec(spec)
sys.modules["contract_tools"] = ct
spec.loader.exec_module(ct)

ROOT = Path("/p")


class ExitCheck(unittest.TestCase):
    def setUp(self):
        self.ctx = SimpleNamespace(root=ROOT, ws=ROOT / "ws", base=ROOT / "ws/contracts", tix=ROOT / "ws/tickets",
                                   cpath=lambda c: ROOT / "ws/contracts" / f"{c}.md")
        self.errors, self.found, self.results, self.tickets = [], {}, {}, []
        self.fms = {"root": {"root": "yes", "_clauses": ["all"]}, "api": {"_clauses": ["a1", "a2"]}, "docs": {"_clauses": ["d1"]}}
        self.governed = {"src/api.py": ["root", "api"], "docs/a.md": ["root", "docs"]}
        saved = {n: getattr(ct, n) for n in ("run_lint", "stage_changes", "governors", "verify_clause", "tickets_by", "off_dir")}
        self.addCleanup(lambda: [setattr(ct, n, f) for n, f in saved.items()])
        ct.run_lint = lambda ctx, quiet=False: (self.errors, [], self.fms, {})
        ct.stage_changes = lambda ctx, st: self.found
        ct.governors = lambda ctx, fms, path: self.governed.get(path, [])
        ct.verify_clause = lambda ctx, fm, cid, clause: self.results.get(f"{cid}#{clause}", ("PASS", ""))
        ct.tickets_by = lambda ctx: self.tickets
        ct.off_dir = lambda ctx: ROOT / "ws/off_contract"

    def check(self, others=()):
        st = {"name": "me", "contracts": ["api"], "status": "building"}
        stages = [st] + [{"name": n, "status": "building", "contracts": ["docs"]} for n in others]
        return ct.stage_exit_check(self.ctx, st, stages)

    def test_no_git_is_said_not_silently_passed(self):
        self.found = None
        problems, notes, touched, _ = self.check()
        self.assertEqual((problems, touched), ([], set()))
        self.assertTrue(any("nothing was checked" in n for n in notes))

    def test_nothing_governed_changed_checks_nothing(self):
        self.found = {"ws/stages/me.md": "modified", "ws/contracts/INDEX.md": "modified", "ws/scope.txt": "modified"}
        self.results = {"api#a1": ("FAIL", "would fail if it ran")}
        problems, _, touched, _ = self.check()
        self.assertEqual((problems, touched), ([], set()))

    def test_a_changed_file_verifies_its_contracts_but_not_the_root(self):
        self.found = {"src/api.py": "modified"}
        problems, _, touched, _ = self.check()
        self.assertEqual((problems, touched), ([], {"api"}))

    def test_a_failing_clause_refuses(self):
        self.found = {"src/api.py": "modified"}
        self.results = {"api#a2": ("FAIL", "exit code not 0")}
        problems, *_ = self.check()
        self.assertEqual(problems, ["api#a2 fails: exit code not 0"])

    def test_judged_clauses_do_not_block(self):
        self.found = {"src/api.py": "modified"}
        self.results = {"api#a1": ("JUDGE", "ai-check")}
        problems, _, _, judged = self.check()
        self.assertEqual((problems, judged), ([], ["api#a1"]))

    def test_a_changed_contract_file_is_checked(self):
        self.found = {"ws/contracts/docs.md": "modified"}
        self.results = {"docs#d1": ("FAIL", "x")}
        problems, *_ = self.check()
        self.assertEqual(problems, ["docs#d1 fails: x"])

    def test_open_ticket_on_a_touched_contract_refuses_but_not_on_another(self):
        self.found = {"src/api.py": "modified"}
        self.tickets = [{"id": "T-a", "status": "open", "contract": "api"}, {"id": "T-b", "status": "open", "contract": "docs"},
                        {"id": "T-c", "status": "resolved", "contract": "api"}]
        problems, *_ = self.check()
        self.assertEqual(problems, ["ticket T-a is open on api"])

    def test_lint_problems_about_the_change_block_the_rest_are_a_note(self):
        self.found = {"src/api.py": "modified"}
        self.errors = ["ws/contracts/api.md: the View cites no clause of `api`", "OFF CONTRACT src/api.py: not recorded", "ws/contracts/docs.md: other"]
        problems, notes, *_ = self.check()
        self.assertEqual(len(problems), 2)
        self.assertTrue(any("1 other lint problems" in n for n in notes))

    def test_with_another_stage_building_only_its_ground_counts(self):
        self.found = {"src/api.py": "modified", "docs/a.md": "modified"}
        self.results = {"docs#d1": ("FAIL", "belongs to the other stage")}
        problems, notes, touched, _ = self.check(others=["other"])
        self.assertEqual((problems, touched), ([], {"api"}))
        self.assertTrue(any("docs/a.md" in n for n in notes))


class Autonomous(unittest.TestCase):
    def test_the_file_says_the_mode_and_the_decisions_are_read_from_the_log(self):
        st = {"name": "x", "status": "planned", "created": "", "started": "", "ended": "", "related": [], "reason": "", "summary": "s",
              "description": "d", "goals": [{"text": "g", "progress": ""}], "contracts": [], "locks": {}, "mode": "autonomous",
              "log": [{"time": "2026-01-01T10:00", "actor": "agent", "event": "decided", "detail": "use the fixed price", "body": ""}]}
        self.assertIn("mode: autonomous", ct.stage_text(SimpleNamespace(), st))
        self.assertEqual(ct.stage_decisions(st), ["use the fixed price"])
        st["mode"] = ""
        self.assertNotIn("mode:", ct.stage_text(SimpleNamespace(), st))


if __name__ == "__main__":
    unittest.main()
