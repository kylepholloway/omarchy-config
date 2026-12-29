import argparse
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "bin" / "factory"
REAL_RUN = subprocess.run
REAL_POPEN = subprocess.Popen


class GateReached(Exception):
    pass


class FactoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.home = self.root / "factory-home"
        self.env = patch.dict(os.environ, {"FACTORY_HOME": str(self.home), "HOME": str(self.root),
                                                "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1",
                                                "GIT_TERMINAL_PROMPT": "0"})
        self.env.start()
        os.environ.pop("HC_TERMINAL_ID", None)
        self.addCleanup(self.env.stop)
        loader = importlib.machinery.SourceFileLoader("factory_under_test", str(SCRIPT))
        spec = importlib.util.spec_from_loader(loader.name, loader)
        self.f = importlib.util.module_from_spec(spec)
        with patch.object(Path, "home", return_value=self.root):
            loader.exec_module(self.f)
        self.w = self.f.WORK / "test" / "work"
        (self.w / "lanes").mkdir(parents=True)
        self.f.write_json(self.w / "state.json", {"project": "test", "id": "work", "status": "running"})
        (self.w / "plan.toml").write_text('title = "Test work"\nsize = "standard"\n')
        self.repo = self.root / "repo"
        self.repo.mkdir()
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "user.name", "Factory test")
        (self.repo / "file").write_text("base\n")
        self.commit("base")
        self.git("checkout", "-qb", "lane")
        self.project = {"name": "Test", "root": self.root, "rules": "rules.md", "repos": {"repo": {"path": "repo", "base": "main"}}}
        self.patches = contextlib.ExitStack()
        self.addCleanup(self.patches.close)
        self.patches.enter_context(patch.object(self.f, "project", return_value=self.project))
        self.patches.enter_context(patch.object(self.f, "live_terminals", return_value={}))
        self.calls = []
        self.gh_state = "OPEN"
        self.patches.enter_context(patch.object(self.f.subprocess, "run", side_effect=self.run_stub))
        self.patches.enter_context(patch.object(self.f.subprocess, "Popen", side_effect=self.popen_stub))
        self.patches.enter_context(contextlib.redirect_stdout(io.StringIO()))
        self.patches.enter_context(contextlib.redirect_stderr(io.StringIO()))

    def popen_stub(self, cmd, **kwargs):
        self.assertIn(cmd[0], ("git", "chmod"))
        return REAL_POPEN(cmd, **kwargs)

    def run_stub(self, cmd, **kwargs):
        self.calls.append(cmd)
        if cmd[0] == "git":
            # Every git operation must stay inside the temporary repositories.
            self.assertEqual(cmd[1], "-C")
            self.assertTrue(Path(cmd[2]).resolve().is_relative_to(self.root.resolve()))
            return REAL_RUN(cmd, **kwargs)
        if cmd[0] == "docker":
            output = "container-a\ncontainer-b\n" if cmd[1] == "ps" else ""
            if "--format" in cmd:
                output = "container-a moved-service\ncontainer-b abandoned-service\n"
            return subprocess.CompletedProcess(cmd, 0, output, "")
        if cmd[0] == "chmod":
            self.assertTrue(Path(cmd[-1]).resolve().is_relative_to(self.root.resolve()))
            return REAL_RUN(cmd, **kwargs)
        if cmd[:3] == ["gh", "pr", "view"]:
            output = (json.dumps({"state": self.gh_state, "headRefOid": self.pr_head})
                      if "state,headRefOid" in cmd else self.gh_state + "\n")
            return subprocess.CompletedProcess(cmd, 0, output, "")
        if cmd[:2] == ["hc", "run"]:
            return subprocess.CompletedProcess(cmd, 0, '{"address":"test/t1"}', "")
        raise AssertionError(f"unexpected external command: {cmd}")

    def git(self, *args, check=True):
        return REAL_RUN(["git", "-C", str(self.repo), *args], check=check, capture_output=True, text=True).stdout.strip()

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-qm", message)
        return self.git("rev-parse", "HEAD")

    def make_lane(self, builder=None):
        ln = {"id": "lane", "title": "Lane", "repo": "repo", "flow": "code"}
        if builder:
            ln["builds_with"] = builder
        self.f.make_lane(self.w, self.f.plan_of(self.w), ln)
        ls = self.state()
        ls.update(worktree=str(self.repo), branch="lane", base="main", head=self.git("rev-parse", "HEAD"))
        for step in ls["steps"]:
            step["skills"] = []
        self.save(ls)
        return ls

    def state(self):
        return self.f.read_json(self.w / "lanes" / "lane" / "state.json")

    def save(self, ls):
        self.f.write_json(self.w / "lanes" / "lane" / "state.json", ls)

    def launch(self, step="build", model=None, reason=None, cwd=None, author=None):
        brief = self.root / "brief.md"
        brief.write_text("Review {{head}} twice: {{head}}.")
        with contextlib.ExitStack() as stack:
            for name, value in (("claude_weekly_used", None), ("has_desktop", False), ("fill_context", []),
                                ("watch_for_lead", None)):
                stack.enter_context(patch.object(self.f, name, return_value=value))
            self.f.cmd_launch(argparse.Namespace(work="test/work", lane="lane", brief=str(brief), step=step,
                                                model=model, same_model=reason, force=False, no_wait=True,
                                                cwd=cwd, effort=None, author=author))
        return self.state()

    def test_run_gate_takes_heavy_lock_per_command(self):
        events = []

        arrivals = []

        class FakeLock:
            def __init__(self, w, lane, arrived=None):
                arrivals.append(arrived)

            def __enter__(self):
                events.append("lock")

            def __exit__(self, *exc):
                events.append("unlock")
                return False

        d = self.root / "lane"
        d.mkdir()
        with patch.object(self.f, "heavy_lock", FakeLock), patch.object(self.f.subprocess, "run", return_value=subprocess.CompletedProcess("true", 0)):
            self.f.run_gate({}, d, ["true", "true", "true"], self.root, "prepush-test", lock=True)
        self.assertEqual(events, ["lock", "unlock"] * 3)
        self.assertEqual(len(set(arrivals)), 1)  # every command keeps the gate's place in line
        self.assertIsNotNone(arrivals[0])

    def test_heavy_lock_waits_for_older_live_ticket_and_skips_dead_ones(self):
        (self.f.HOME / "heavy.lock").parent.mkdir(parents=True, exist_ok=True)
        (self.f.HOME / "heavy.lock").touch()
        queue = self.f.HOME / "heavy.queue"
        queue.mkdir()
        dead = queue / "1-999999999"  # an older ticket whose process is gone
        dead.write_text("dead\n")
        older = queue / f"2-{os.getpid()}"  # an older ticket that is still alive
        older.write_text("alive\n")
        sleeps = []

        def fake_sleep(_s):
            sleeps.append(_s)
            older.unlink()  # the older job finishes while we wait

        with patch.object(self.f.time, "sleep", side_effect=fake_sleep), patch.object(self.f, "available_mb", return_value=8192):
            with self.f.heavy_lock(None, "lane") as lock:
                self.assertFalse(dead.exists())
                self.assertTrue(lock.ticket.exists())
                ticket = lock.ticket
        self.assertEqual(len(sleeps), 1)
        self.assertFalse(ticket.exists())

    def test_run_gate_without_lock_takes_none(self):
        d = self.root / "lane2"
        d.mkdir()
        with patch.object(self.f, "heavy_lock", side_effect=AssertionError("lock taken")), \
                patch.object(self.f.subprocess, "run", return_value=subprocess.CompletedProcess("true", 0)):
            self.f.run_gate({}, d, ["true"], self.root, "setup-test")

    def test_add_lane_builds_with_saved_in_plan_and_state(self):
        with patch.object(self.f, "cmd_render"), patch.object(self.f.sys, "argv", [
            "factory", "add-lane", "test/work", "lane", "--title", "Lane", "--repo", "repo", "--builds-with", "claude"
        ]):
            self.f.main()
        self.assertEqual(self.f.plan_lane(self.w, "lane")["builds_with"], "claude")
        self.assertEqual(self.state()["builder"], "claude")
        self.assertEqual(self.state()["builds_with"], "claude")

    def test_launch_reads_edited_plan_for_legacy_lane_state(self):
        ls = self.make_lane()
        ls.pop("builds_with", None)
        self.save(ls)
        with (self.w / "plan.toml").open("a") as out:
            out.write('\n[[lanes]]\nid = "lane"\nbuilds_with = "claude"\n')
        self.assertEqual(self.launch()["builder"], "claude")
        self.assertIn("claude", next(c for c in self.calls if c[:2] == ["hc", "run"]))

    def test_claude_lane_does_not_fall_back_when_budget_stops_launch(self):
        self.make_lane("claude")
        with patch.object(self.f, "claude_budget", return_value=(90, 80)):
            # Override the launch helper's usage stub at the actual budget boundary.
            with patch.object(self.f, "claude_weekly_used", return_value=99):
                with self.assertRaises(SystemExit):
                    self.f.cmd_launch(argparse.Namespace(work="test/work", lane="lane", step="build", model=None,
                                                        same_model=None, force=False))
        self.assertFalse(any(c[:2] == ["hc", "run"] for c in self.calls))

    def test_launch_uses_full_worktree_head_in_every_placeholder(self):
        ls = self.make_lane()
        ls["head"] = "stale"
        self.save(ls)
        head = self.git("rev-parse", "HEAD")
        self.launch()
        prompt = (self.w / "lanes/lane/prompts/build-r0.md").read_text()
        self.assertIn(f"Review {head} twice: {head}.", prompt)
        self.assertNotIn("{{head}}", prompt)
        self.assertIn("{{head}}", (self.root / "brief.md").read_text())

    def test_qa_same_model_alone_uses_claude_and_records_reason(self):
        self.make_lane("claude")
        qa = next(s for s in self.launch("qa", reason="Kyle: filter exception")["steps"] if s["id"] == "qa")
        self.assertEqual(qa["model"], "claude")
        self.assertEqual(qa["same_model"], "Kyle: filter exception")

    def test_old_qa_two_flag_command_still_works(self):
        self.make_lane("codex")
        qa = next(s for s in self.launch("qa", model="claude", reason="Kyle: exception")["steps"] if s["id"] == "qa")
        self.assertEqual(qa["model"], "claude")

    def test_qa_default_still_codex(self):
        self.make_lane("claude")
        real = self.f.models()
        with patch.object(self.f, "models", return_value={**real, "fixed": {}}):  # no temporary override
            qa = next(s for s in self.launch("qa")["steps"] if s["id"] == "qa")
        self.assertEqual(qa["model"], "codex")

    def test_peer_same_model_without_reason_refused(self):
        self.make_lane("claude")
        with self.assertRaises(SystemExit):
            self.launch("review", model="claude")
        self.assertFalse(any(c[:2] == ["hc", "run"] for c in self.calls))

    def test_split_peer_review_runs_on_the_other_model_than_the_range_author(self):
        self.make_lane("claude")  # built on Codex, fixed on Claude: the lane now records Claude
        step = next(s for s in self.launch("review", author="codex")["steps"] if s["id"] == "review")
        self.assertEqual(step["model"], "claude")
        self.assertNotIn("same_model", step)
        with self.assertRaises(SystemExit):
            self.launch("review", model="codex", author="codex")

    def test_peer_same_model_alone_records_exception(self):
        self.make_lane("claude")
        step = next(s for s in self.launch("review", reason="Kyle: recorded reason")["steps"] if s["id"] == "review")
        self.assertEqual(step["model"], "claude")
        self.assertEqual(step["same_model"], "Kyle: recorded reason")

    def test_review_preserves_legacy_builder_override(self):
        ls = self.make_lane("codex")
        ls.pop("builds_with")
        ls["builder"] = "claude"
        next(s for s in ls["steps"] if s["id"] == "build")["status"] = "approved"
        self.save(ls)
        (self.w / "plan.toml").write_text('[[lanes]]\nid = "lane"\nbuilds_with = "codex"\n')
        ls = self.launch("review")
        self.assertEqual(ls["builder"], "claude")
        self.assertEqual(next(s for s in ls["steps"] if s["id"] == "review")["model"], "codex")

    def test_ruling_and_debug_preserve_actual_builder(self):
        for station in ("ruling", "debug"):
            with self.subTest(station=station):
                ls = self.make_lane("codex")
                ls.pop("builds_with")
                ls["builder"] = "claude"
                next(s for s in ls["steps"] if s["id"] == "build")["status"] = "approved"
                self.save(ls)
                (self.w / "plan.toml").write_text('[[lanes]]\nid = "lane"\nbuilds_with = "codex"\n')
                ls = self.launch(station)
                self.assertEqual(ls["builder"], "claude")
                self.assertEqual(next(s for s in ls["steps"] if s["id"] == station)["model"], "codex")

    def test_review_preserves_builder_after_plan_edit(self):
        ls = self.make_lane("codex")
        next(s for s in ls["steps"] if s["id"] == "build")["status"] = "approved"
        self.save(ls)
        (self.w / "plan.toml").write_text('[[lanes]]\nid = "lane"\nbuilds_with = "claude"\n')
        ls = self.launch("review")
        self.assertEqual(ls["builder"], "codex")
        self.assertEqual(next(s for s in ls["steps"] if s["id"] == "review")["model"], "claude")
        next(s for s in ls["steps"] if s["id"] == "review")["status"] = "changes"
        self.save(ls)
        self.assertEqual(self.launch()["builder"], "claude")

    def test_legacy_fix_build_records_plan_without_replacing_builder(self):
        ls = self.make_lane("codex")
        ls.pop("builds_with")
        ls["builder"] = "claude"
        next(s for s in ls["steps"] if s["id"] == "build")["status"] = "approved"
        next(s for s in ls["steps"] if s["id"] == "review")["status"] = "changes"
        self.save(ls)
        (self.w / "plan.toml").write_text('[[lanes]]\nid = "lane"\nbuilds_with = "codex"\n')
        ls = self.launch()
        self.assertEqual(ls["builder"], "claude")
        self.assertEqual(ls["builds_with"], "codex")

    def test_security_same_model_alone_keeps_claude(self):
        ls = self.make_lane("codex")
        ls["ship"] = {"ci": "green", "head": ls["head"]}
        self.save(ls)
        security = next(s for s in self.launch("security", reason="Kyle: exception")["steps"] if s["id"] == "security")
        self.assertEqual(security["model"], "claude")
        self.assertNotIn("same_model", security)

    def test_cross_model_peer_drops_unneeded_exception(self):
        self.make_lane("codex")
        step = next(s for s in self.launch("review", model="claude", reason="Kyle: exception")["steps"] if s["id"] == "review")
        self.assertNotIn("same_model", step)

    def test_legacy_defaults_load_and_launch(self):
        ls = self.make_lane()
        ls.pop("builds_with", None)
        self.save(ls)
        self.assertEqual(self.launch()["builder"], "codex")

    def base_merge(self, conflict=False):
        (self.repo / "file").write_text("lane change\n")
        old = self.commit("lane work")
        self.git("checkout", "main")
        (self.repo / ("file" if conflict else "base-file")).write_text("base change\n")
        self.commit("base change")
        self.git("checkout", "lane")
        self.git("merge", "--no-ff", "-m", "chore: merge main into lane", "main", check=not conflict)
        if conflict:
            (self.repo / "file").write_text("resolved change\n")
            self.commit("chore: merge main into lane")
        return old, self.git("rev-parse", "HEAD")

    def ship_until_gate(self, old, head, expect_reset):
        ls = self.make_lane()
        ls["head"] = head
        for s in ls["steps"]:
            if s["status"] != "skipped":
                s.update(status="approved", sha=head)
            if s["role"] == "security":
                s.update(status="changes", sha=old)
        self.save(ls)
        with patch.object(self.f, "prepush", side_effect=GateReached) as gate:
            with self.assertRaises(GateReached if expect_reset else SystemExit):
                self.f.cmd_ship(argparse.Namespace(work="test/work", lane="lane"))
            self.assertEqual(gate.called, expect_reset)
        security = next(s for s in self.state()["steps"] if s["role"] == "security")
        self.assertEqual(security["status"], "waiting" if expect_reset else "changes")
        self.assertEqual(security["sha"], old)

    def test_ship_resets_security_after_base_merge(self):
        old, head = self.base_merge()
        self.ship_until_gate(old, head, True)

    def test_ship_resets_security_after_conflict_resolution_in_merge(self):
        old, head = self.base_merge(conflict=True)
        self.ship_until_gate(old, head, True)

    def test_ship_resets_security_after_multiple_base_merges(self):
        old, _ = self.base_merge()
        self.git("checkout", "main")
        (self.repo / "next-base-file").write_text("more base\n")
        self.commit("next base")
        self.git("checkout", "lane")
        self.git("merge", "--no-ff", "-m", "chore: merge main into lane", "main")
        self.ship_until_gate(old, self.git("rev-parse", "HEAD"), True)

    def test_ship_keeps_changes_after_non_merge_commit(self):
        old, _ = self.base_merge()
        (self.repo / "fix").write_text("fix\n")
        self.ship_until_gate(old, self.commit("fix"), False)

    def test_ship_keeps_changes_at_same_head(self):
        head = self.git("rev-parse", "HEAD")
        self.ship_until_gate(head, head, False)

    def test_ship_keeps_changes_after_merge_with_wrong_subject(self):
        old, _ = self.base_merge()
        self.git("commit", "--amend", "-qm", "unrelated merge")
        self.ship_until_gate(old, self.git("rev-parse", "HEAD"), False)

    def test_ship_keeps_changes_if_old_sha_is_not_first_parent_ancestor(self):
        _, head = self.base_merge()
        self.ship_until_gate(self.git("rev-parse", "main"), head, False)

    def close_lane(self, reason, merged=False, dirty=False, force=False, extra_commit=False, no_pr=False, extra_abandoned=False):
        ls = self.make_lane()
        # Use a real git worktree and a local bare remote; no network is possible.
        wt = self.root / "lane-worktree"
        self.git("checkout", "main")
        self.git("worktree", "add", str(wt), "lane")
        origin = self.root / "origin.git"
        REAL_RUN(["git", "init", "--bare", "-q", str(origin)], check=True, capture_output=True)
        self.git("remote", "add", "origin", str(origin))
        self.git("push", "-q", "origin", "lane")
        bc = self.root / "base-checkout"
        bc.mkdir()
        ls.update(worktree=str(wt), dropped=reason, ship={"pr": 1}, base_checkout=str(bc))
        self.pr_head = self.git("rev-parse", "lane")
        if extra_commit:
            REAL_RUN(["git", "-C", str(wt), "commit", "--allow-empty", "-qm", "unmerged work"], check=True, capture_output=True)
        if no_pr:
            ls["ship"] = {}
        self.save(ls)
        if extra_abandoned:
            (self.w / "lanes" / "abandoned").mkdir()
            self.f.write_json(self.w / "lanes" / "abandoned" / "state.json",
                              {"steps": [], "dropped": "no longer needed"})
        self.gh_state = "MERGED" if merged else "OPEN"
        if dirty:
            (wt / "uncommitted").write_text("keep this\n")
        self.project["repos"]["repo"]["github"] = "test/repo"
        (self.w / "lessons.md").write_text("none\n")
        st = self.f.work_state(self.w)
        st["status"] = "done"
        self.f.write_json(self.w / "state.json", st)
        with patch.object(self.f, "gh_slug", return_value="test/repo"), \
             patch.object(self.f, "stop_services", wraps=self.f.stop_services) as services, \
             patch.object(self.f.shutil, "which", return_value="/stub/docker"), \
             patch.object(self.f, "remove_scratch"), patch.object(self.f, "sweep_tmp"), \
             patch.object(self.f, "tell_dispatcher", return_value=True) as dispatch:
            self.f.cmd_close(argparse.Namespace(work="test/work", summary=["done"], force=force))
        self.close_note = dispatch.call_args.args[1]
        return wt, bc, services

    def assert_lane_kept(self, wt, bc):
        self.assertTrue(wt.exists())
        self.assertTrue(bc.exists())
        self.assertEqual(self.git("rev-parse", "lane"), self.git("ls-remote", "origin", "refs/heads/lane").split()[0])
        self.assertFalse(any(c[:3] == ["gh", "pr", "close"] for c in self.calls))

    def test_close_preserves_moved_lane_even_if_merged(self):
        wt, bc, services = self.close_lane("moved to other/fleet", merged=True)
        self.assert_lane_kept(wt, bc)
        self.assertIn("lane", services.call_args.args[1])
        for message in (self.close_note, (self.w / "log.md").read_text()):
            self.assertIn("lane (PR #1)", message)
            self.assertNotIn("agents ended, worktrees and branches removed", message)

    def test_close_with_moved_lane_keeps_all_work_containers(self):
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            self.close_lane("moved to other/fleet", extra_abandoned=True)
        self.assertEqual([c for c in self.calls if c[0] == "docker"], [
            ["docker", "ps", "-aq", "--filter", "label=factory.work=test/work"],
            ["docker", "ps", "-a", "--filter", "label=factory.work=test/work",
             "--format", "{{.ID}} {{.Names}}"],
        ])
        for message in (output.getvalue(), (self.w / "log.md").read_text()):
            self.assertIn("container-a moved-service", message)
            self.assertIn("container-b abandoned-service", message)
            self.assertIn("manual cleanup", message)

    def test_close_with_only_abandoned_lanes_removes_work_containers(self):
        self.close_lane("no longer needed", extra_abandoned=True)
        self.assertEqual([c for c in self.calls if c[0] == "docker"], [
            ["docker", "ps", "-aq", "--filter", "label=factory.work=test/work"],
            ["docker", "rm", "-f", "-v", "container-a", "container-b"],
        ])

    def test_close_force_preserves_moved_lane_with_uncommitted_work(self):
        wt, bc, _ = self.close_lane("moved to other/fleet", dirty=True, force=True)
        self.assert_lane_kept(wt, bc)

    def test_close_preserves_other_dropped_unmerged_lane(self):
        wt, bc, services = self.close_lane("no longer needed")
        self.assert_lane_kept(wt, bc)
        self.assertIn("lane", services.call_args.args[1])

    def test_close_preserves_other_dropped_dirty_merged_lane(self):
        wt, bc, _ = self.close_lane("no longer needed", merged=True, dirty=True)
        self.assert_lane_kept(wt, bc)

    def test_close_keeps_uncommitted_work_when_status_fails(self):
        run = self.run_stub

        def fail_status(cmd, **kwargs):
            if cmd[0] == "git" and cmd[3:] == ["status", "--porcelain"]:
                return subprocess.CompletedProcess(cmd, 128, "", "simulated status read error")
            return run(cmd, **kwargs)

        with patch.object(self.f.subprocess, "run", side_effect=fail_status):
            wt, bc, services = self.close_lane("no longer needed", merged=True, dirty=True)
        self.assertEqual((wt / "uncommitted").read_text(), "keep this\n")
        self.assert_lane_kept(wt, bc)
        self.assertIn("lane", services.call_args.args[1])
        self.assertEqual(self.f.work_state(self.w)["status"], "closed")

    def test_close_force_keeps_active_lane_when_status_fails(self):
        run = self.run_stub

        def fail_status(cmd, **kwargs):
            if cmd[0] == "git" and cmd[3:] == ["status", "--porcelain"]:
                return subprocess.CompletedProcess(cmd, 128, "", "simulated status read error")
            return run(cmd, **kwargs)

        with patch.object(self.f.subprocess, "run", side_effect=fail_status):
            wt, bc, services = self.close_lane(None, merged=True, dirty=True, force=True)
        self.assertEqual((wt / "uncommitted").read_text(), "keep this\n")
        self.assert_lane_kept(wt, bc)
        self.assertIn("lane", services.call_args.args[1])
        self.assertEqual(self.f.work_state(self.w)["status"], "closed")

    def test_close_keeps_dropped_lane_after_github_timeout(self):
        self.close_after_verification_timeout("github")

    def test_close_keeps_dropped_lane_after_remote_timeout(self):
        self.close_after_verification_timeout("remote")

    def close_after_verification_timeout(self, operation):
        run = self.run_stub

        def timeout(cmd, **kwargs):
            if ((operation == "github" and cmd[:3] == ["gh", "pr", "view"])
                    or (operation == "remote" and cmd[0] == "git"
                        and cmd[3:6] == ["ls-remote", "--heads", "origin"])):
                self.assertGreater(kwargs.get("timeout", 0), 0)
                raise subprocess.TimeoutExpired(cmd, kwargs["timeout"])
            return run(cmd, **kwargs)

        output = io.StringIO()
        with patch.object(self.f.subprocess, "run", side_effect=timeout), contextlib.redirect_stdout(output):
            wt, bc, services = self.close_lane("no longer needed", merged=True, force=True)
        self.assert_lane_kept(wt, bc)
        self.assertIn("lane", services.call_args.args[1])
        self.assertEqual(self.f.work_state(self.w)["status"], "closed")
        self.assertIn("kept dropped lane", output.getvalue())

    def test_close_cleans_other_dropped_clean_merged_lane(self):
        wt, bc, _ = self.close_lane("no longer needed", merged=True)
        self.assertFalse(wt.exists())
        self.assertFalse(bc.exists())
        self.assertEqual(self.git("branch", "--list", "lane"), "")
        self.assertEqual(self.git("ls-remote", "origin", "refs/heads/lane"), "")

    def test_prepush_refuses_unverifiable_cleanliness_before_cleanup(self):
        ls = self.make_lane()
        d = self.w / "lanes" / "lane"
        with patch.object(self.f, "dirty", return_value=None), self.assertRaises(SystemExit):
            self.f.prepush(self.w, d, ls, self.project["repos"]["repo"], str(self.repo), ls["head"])
        self.assertFalse(any("fetch" in c or "worktree" in c for c in self.calls))
        self.assertFalse(Path(str(self.repo) + ".factory-aside").exists())

    def test_prepush_keeps_approvals_recorded_while_the_gate_ran(self):
        ls = self.make_lane()
        d = self.w / "lanes" / "lane"
        head = ls["head"]

        def gate(w, dd, cmds, cwd, tag, lock=False):  # a review lands in state.json mid-gate
            st = self.f.read_json(d / "state.json")
            st["steps"][0]["recorded_mid_gate"] = True
            self.f.write_json(d / "state.json", st)

        with patch.object(self.f, "dirty", return_value=False), patch.object(self.f, "git", side_effect=lambda wt, *a, **k: head if a[:1] == ("rev-parse",) else ""), patch.object(self.f, "run_gate", side_effect=gate):
            self.f.prepush(self.w, d, ls, self.project["repos"]["repo"], str(self.repo), head)
        saved = self.f.read_json(d / "state.json")
        self.assertTrue(saved["steps"][0].get("recorded_mid_gate"))
        self.assertEqual(saved["prepush"]["sha"], head)
        self.assertTrue(ls["steps"][0].get("recorded_mid_gate"))  # the caller sees the fresh state

    def test_update_refuses_unverifiable_cleanliness(self):
        self.make_lane()
        with patch.object(self.f, "dirty", return_value=None), self.assertRaises(SystemExit):
            self.f.cmd_update(argparse.Namespace(work="test/work", lane="lane"))
        self.assertFalse(any("fetch" in c or "merge" in c for c in self.calls))

    def test_next_action_does_not_launch_review_with_unverifiable_cleanliness(self):
        ls = self.make_lane()
        for step in ls["steps"]:
            if step.get("role") == "builder":
                step["status"] = "approved"
        with patch.object(self.f, "dirty", return_value=None):
            action = self.f.next_action(ls, {})
        self.assertIn("couldn't be checked", action)

    def test_close_preserves_new_commit_after_dropped_pr_merged(self):
        wt, bc, _ = self.close_lane("no longer needed", merged=True, extra_commit=True)
        self.assertTrue(wt.exists())
        self.assertTrue(bc.exists())
        self.assertTrue(self.git("ls-remote", "origin", "refs/heads/lane"))

    def test_close_preserves_dropped_lane_without_pr(self):
        wt, bc, _ = self.close_lane("no longer needed", no_pr=True)
        self.assert_lane_kept(wt, bc)

    def test_remove_scratch_keeps_moved_worktree_inside_scratch(self):
        wt = self.w / "scratch" / "worktree"
        wt.mkdir(parents=True)
        (wt / "work").write_text("keep")
        with patch.object(self.f, "dir_bytes", return_value=self.f.SCRATCH_BYTES + 1):
            self.f.remove_scratch(self.w, [wt])
        self.assertTrue((wt / "work").exists())

    def test_temp_cleanup_recognizes_protected_ancestor_and_descendant(self):
        wt = self.root / "worktree"
        self.assertTrue(self.f.protects_path(self.root, [wt]))
        self.assertTrue(self.f.protects_path(wt / "child", [wt]))
        self.assertFalse(self.f.protects_path(self.root / "other", [wt]))

    def test_head_placeholder_uses_lane_worktree_with_cwd_override(self):
        self.make_lane()
        alternate = self.root / "alternate"
        alternate.mkdir()
        self.launch(cwd=str(alternate))
        prompt = (alternate / ".factory/prompt-lane-build-r0.md").read_text()
        self.assertIn(f"Review {self.git('rev-parse', 'HEAD')} twice:", prompt)

    def test_explicit_build_model_remains_builder_for_later_peer_review(self):
        self.make_lane("claude")
        with (self.w / "plan.toml").open("a") as out:
            out.write('\n[[lanes]]\nid = "lane"\nbuilds_with = "claude"\n')
        ls = self.launch(model="codex")
        self.assertEqual(ls["builder"], "codex")
        next(s for s in ls["steps"] if s["id"] == "build")["status"] = "approved"
        self.save(ls)
        ls = self.launch("review")
        self.assertEqual(ls["builder"], "codex")
        self.assertEqual(next(s for s in ls["steps"] if s["id"] == "review")["model"], "claude")

    def test_add_lane_without_builds_with_keeps_default(self):
        with patch.object(self.f, "cmd_render"), patch.object(self.f.sys, "argv", [
            "factory", "add-lane", "test/work", "lane", "--title", "Lane", "--repo", "repo"
        ]):
            self.f.main()
        self.assertNotIn("builds_with", self.f.plan_lane(self.w, "lane"))
        self.assertEqual(self.state()["builder"], "codex")

    def test_launch_rejects_invalid_plan_builder(self):
        self.make_lane()
        with (self.w / "plan.toml").open("a") as out:
            out.write('\n[[lanes]]\nid = "lane"\nbuilds_with = "unknown"\n')
        with self.assertRaises(SystemExit):
            self.launch()
        self.assertFalse(any(c[:2] == ["hc", "run"] for c in self.calls))

    def test_ship_keeps_changes_for_factory_named_merge_of_non_base(self):
        old, _ = self.base_merge()
        self.git("checkout", "-qb", "unrelated")
        (self.repo / "unrelated").write_text("other work\n")
        self.commit("other work")
        self.git("checkout", "lane")
        self.git("merge", "--no-ff", "-m", "chore: merge main into lane", "unrelated")
        self.ship_until_gate(old, self.git("rev-parse", "HEAD"), False)

    def test_ship_keeps_changes_after_non_merge_before_base_merge(self):
        old = self.git("rev-parse", "HEAD")
        _, head = self.base_merge()
        self.ship_until_gate(old, head, False)

    def test_ship_keeps_changes_without_verdict_sha(self):
        _, head = self.base_merge()
        self.ship_until_gate(None, head, False)


    def ship_green(self, drain_go=None):
        """Ship an approved lane whose CI is green, with GitHub faked; returns the gh calls."""
        ls = self.make_lane()
        for s in ls["steps"]:
            if s["status"] != "skipped":
                s.update(status="approved", sha=ls["head"])
        ls["ship"] = {"pr": 7, "url": "https://example.invalid/pull/7"}
        self.save(ls)
        self.project["repos"]["repo"].update(merge="lead", drain_go=True)
        calls = []

        def fake_gh(path, *args, check=True):
            calls.append(args)
            if args[:2] == ("pr", "view"):
                return "OPEN" if "state" in args else "Title"
            if args[:2] == ("pr", "checks"):
                return json.dumps([{"name": "CI gate", "bucket": "pass", "link": "https://x/runs/1"}])
            return ""

        with contextlib.ExitStack() as stack:
            stack.enter_context(patch.object(self.f, "gh", side_effect=fake_gh))
            for name in ("prepush", "push_head", "done_with", "watch_ci"):
                stack.enter_context(patch.object(self.f, name))
            stack.enter_context(patch.object(self.f, "change_record", return_value=None))
            stack.enter_context(patch.object(self.f, "head_record", return_value="record"))
            self.f.cmd_ship(argparse.Namespace(work="test/work", lane="lane", drain_go=drain_go))
        return calls

    def test_ship_holds_drain_repo_merge_without_the_go(self):
        with self.assertRaises(SystemExit):
            self.ship_green()
        self.assertEqual(self.state()["ship"]["status"], "drain")
        self.assertIn("drain GO", self.f.next_action(self.state(), self.f.flow("code")))

    def test_ship_merges_drain_repo_with_the_go(self):
        calls = self.ship_green(drain_go="Dispatch, December 29")
        self.assertTrue(any(c[:2] == ("pr", "merge") for c in calls))
        self.assertEqual(self.state()["ship"]["status"], "merged")
        self.assertEqual(self.state()["ship"]["drain_go"], "Dispatch, December 29")

    def test_agent_terminals_skip_oh_my_zsh_updates(self):
        self.assertIn("export DISABLE_AUTO_UPDATE=true", self.f.LOGIN[2])
        prompt = "Last login: today\n[oh-my-zsh] Would you like to update? [Y/n] \n\n"
        self.assertEqual(self.f.gate_key(prompt), "n")
        answered = prompt + "[oh-my-zsh] You can update manually by running `omz update`\n> claude\n"
        self.assertIsNone(self.f.gate_key(answered))

    def test_gate_env_puts_the_login_path_first_on_the_mac(self):
        login = subprocess.CompletedProcess([], 0, "noise\n__PATH__/login/bin:/usr/bin\n", "")
        with patch.object(self.f.sys, "platform", "darwin"), patch.object(self.f, "_LOGIN_PATH", None), \
                patch.dict(os.environ, {"PATH": "/usr/bin:/factory/bin"}), \
                patch.object(self.f.subprocess, "run", return_value=login) as run:
            self.assertEqual(self.f.gate_env()["PATH"], "/login/bin:/usr/bin:/factory/bin")
            self.assertIn("-lic", run.call_args[0][0])

    def test_gate_env_leaves_linux_alone(self):
        with patch.object(self.f.sys, "platform", "linux"), \
                patch.object(self.f.subprocess, "run", side_effect=AssertionError("no login shell")):
            self.assertIsNone(self.f.gate_env())

    def add_lane(self, lane, *extra):
        with patch.object(self.f, "cmd_render"), patch.object(self.f.sys, "argv", [
            "factory", "add-lane", "test/work", lane, "--title", lane, "--repo", "repo", *extra
        ]):
            self.f.main()

    def test_drop_releases_lanes_that_waited_for_it(self):
        self.add_lane("first")
        self.add_lane("second", "--after", "first")
        self.f.cmd_drop(argparse.Namespace(work="test/work", lane="first", reason=["not needed"]))
        second = self.f.read_json(self.w / "lanes" / "second" / "state.json")
        self.assertEqual(second["after"], [])
        self.f.queue_lanes(self.w, {"second": second})
        self.assertNotIn("queued", self.f.read_json(self.w / "lanes" / "second" / "state.json"))

    def test_add_lane_reopens_a_done_work(self):
        st = self.f.read_json(self.w / "state.json")
        st.update(status="done", done="earlier")
        self.f.write_json(self.w / "state.json", st)
        self.add_lane("late")
        st = self.f.read_json(self.w / "state.json")
        self.assertEqual(st["status"], "running")
        self.assertNotIn("done", st)
        self.assertTrue((self.w / "lanes" / "late" / "state.json").exists())

    def test_add_lane_refuses_a_closed_work(self):
        st = self.f.read_json(self.w / "state.json")
        st["status"] = "closed"
        self.f.write_json(self.w / "state.json", st)
        with self.assertRaises(SystemExit):
            self.add_lane("late")

    def test_unanswered_tab_new_uses_the_tab_it_started(self):
        before = {"t1": {"where": "Archway / lane · qa"}}
        after = {**before, "t2": {"where": "Archway / lane · qa"}, "t3": {"where": "Archway / other"}}
        with patch.object(self.f, "live_terminals", return_value=after):
            self.assertEqual(self.f.new_tab_named(set(before), "lane · qa"), "t2")
        with patch.object(self.f, "live_terminals", return_value=before), patch.object(self.f.time, "sleep"):
            self.assertIsNone(self.f.new_tab_named(set(before), "lane · qa"))
        reply = subprocess.CompletedProcess([], 0, json.dumps({"error": "the window did not answer"}), "")
        with patch.object(self.f.subprocess, "run", return_value=reply):
            self.assertEqual(self.f.herdr("tab.new", {}, unanswered=lambda err: {"terminal": "t2"}), {"terminal": "t2"})
            with self.assertRaises(SystemExit):
                self.f.herdr("tab.new", {})

    def test_launch_prompt_lists_project_rule_exceptions(self):
        self.project["rules_exceptions"] = ["Read-only EXPLAIN on staging is allowed."]
        self.make_lane()
        self.launch()
        prompt = (self.w / "lanes/lane/prompts/build-r0.md").read_text()
        self.assertIn("- Read-only EXPLAIN on staging is allowed.", prompt)

    def test_data_flow_runs_qa_on_standard(self):
        qa = next(s for s in self.f.flow("data")["steps"] if s["id"] == "qa")
        self.assertTrue(self.f.runs_at(qa, "standard"))
        self.assertFalse(self.f.runs_at(qa, "small"))

if __name__ == "__main__":
    unittest.main()
