#!/usr/bin/python3
"""Runs the real cockpit-cloud-sync-runner against a stand-in rclone inside a temporary folder.
Nothing outside the folder is read or changed and no network is used."""
import fcntl
import json
import os
import subprocess
import tempfile
from pathlib import Path

runner = Path(__file__).resolve().parents[1] / "cockpit-cloud-sync-runner"
FAKE_RCLONE = r'''#!/bin/bash
# Stand-in rclone: records its arguments, writes a JSON log, exits with $FAKE_RC.
printf '%s\n' "$@" > "$CALLS/$(date +%s%N)"
log=""
while [[ $# -gt 0 ]]; do [[ $1 == --log-file ]] && log=$2; shift; done
printf '{"level":"info","msg":"copied","stats":{"bytes":42,"transfers":1}}\n' >> "$log"
sleep "${FAKE_SLEEP:-0}"
exit "${FAKE_RC:-0}"
'''

with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    for sub in ("bin", "calls", "data/src", "data/dst"):
        (root / sub).mkdir(parents=True)
    (root / "bin/rclone").write_text(FAKE_RCLONE)
    (root / "bin/rclone").chmod(0o755)
    (root / "data/src/a.txt").write_text("a")
    calls = root / "calls"
    etc = root / "etc/cockpit-cloud-sync"
    history = root / "var/lib/cockpit-cloud-sync/history.tsv"
    units = root / "etc/systemd/system"
    env = {**os.environ, "COCKPIT_CLOUD_SYNC_TEST_ROOT": str(root), "CALLS": str(calls), "COCKPIT_CLOUD_SYNC_USER": "tester"}

    def helper(*args, stdin=None, **extra):
        for f in calls.iterdir():
            f.unlink()
        result = subprocess.run(["python3", str(runner), *args], input=stdin, capture_output=True, text=True, timeout=60, env={**env, **extra})
        made = [f.read_text().splitlines() for f in sorted(calls.iterdir())]
        return result, made

    def last():
        return history.read_text().splitlines()[-1].split("\t")

    src, dst = str(root / "data/src"), str(root / "data/dst")

    # Moving over from the earlier layout: /etc/cloud-sync, its cron schedule and the bash runner.
    old = root / "etc/cloud-sync"
    (old / "jobs").mkdir(parents=True)
    (old / "rclone.conf").write_text("[remote]\ntype = local\n")
    (old / "jobs" / "backup.args").write_text(f"# cloud-sync keep=2\ncopy\n{src}\nremote:bucket\n")
    (old / "jobs.json").write_text(json.dumps({"jobs": [{"id": "backup", "name": "Nightly backup"}]}))
    (root / "var/log/cloud-sync/backup").mkdir(parents=True)
    (root / "var/log/cloud-sync/backup/20261201-020000.log").write_text("{}\n")
    (root / "etc/cron.d").mkdir(parents=True)
    (root / "etc/cron.d/cloud-sync").write_text("SHELL=/bin/sh\n# Nightly backup\n30 2 * * * root /usr/local/sbin/cloud-sync-run backup schedule\n")
    (root / "usr/local/sbin").mkdir(parents=True)
    (root / "usr/local/sbin/cloud-sync-run").write_text("#!/bin/bash\n")
    result, _ = helper("migrate")
    assert result.returncode == 0, result.stderr
    done = json.loads(result.stdout)["done"]
    assert any("moved to" in d for d in done) and "schedules moved from cron to systemd timers" in done, done
    assert not old.exists() and (etc / "rclone.conf").read_text().startswith("[remote]")
    assert (root / "var/log/cockpit-cloud-sync/backup/20261201-020000.log").exists(), "run logs move too"
    assert not (root / "etc/cron.d/cloud-sync").exists() and not (root / "usr/local/sbin/cloud-sync-run").exists()
    timer = (units / "cockpit-cloud-sync-job-backup.timer").read_text()
    service = (units / "cockpit-cloud-sync-job-backup.service").read_text()
    bundle = json.loads((etc / "jobs.json").read_text())
    assert "OnCalendar=*-*-* 02:30:00" in timer and "Description=Cloud Sync schedule: Nightly backup" in timer, timer
    assert f"ExecStart=/usr/local/sbin/cockpit-cloud-sync-runner run backup schedule {bundle['generation']}" in service, service
    assert bundle["arguments"]["backup"][1:] == ["copy", src, "remote:bucket"]
    result, _ = helper("migrate")
    assert json.loads(result.stdout) == {"done": []}, "migrating again changes nothing"

    # A run: rclone gets the arguments, history and a JSON log are kept.
    result, made = helper("run", "backup", "manual")
    assert result.returncode == 0, result.stderr
    assert made and made[0][:5] == ["--config", str(etc / "rclone.conf"), "copy", src, "remote:bucket"]
    assert "--dry-run" not in made[0]
    status = last()
    assert status[0] == "backup" and status[3] == "ok" and status[5] == "manual" and '"bytes":42' in status[7]

    # A test run adds --dry-run; a failing rclone is recorded as failed with its exit code, and the run fails
    # (so its systemd service fails and Updates' notifications report it).
    result, made = helper("run", "backup", "dryrun")
    assert result.returncode == 0 and "--dry-run" in made[0]
    result, _ = helper("run", "backup", "manual", FAKE_RC="5")
    assert result.returncode == 5 and last()[3] == "failed" and last()[4] == "5"

    # Old logs beyond the job's keep count are removed.
    for _ in range(2):
        helper("run", "backup", "manual")
    assert len([p for p in (root / "var/log/cockpit-cloud-sync/backup").glob("*.log")]) <= 2

    # Publishing from the page: schedules become timers; an outdated schedule generation doesn't run.
    jobs = [{"id": "backup", "name": "Nightly backup"}, {"id": "twoway", "name": "Two-way"}]
    request = {"expected": bundle["jobs"], "jobs": jobs,
               "arguments": {"backup": ["# cloud-sync keep=2", "copy", src, "remote:bucket"],
                             "twoway": ["# cloud-sync keep=30", "bisync", src, dst]},
               "cron": "# Managed\nSHELL=/bin/sh\n*/15 * * * * root /usr/local/sbin/cockpit-cloud-sync-runner backup schedule\n"
                       "0 3 * * 1,3,5 root /usr/local/sbin/cockpit-cloud-sync-runner twoway schedule\n"
                       "0 4 1 * 0 root /usr/local/sbin/cockpit-cloud-sync-runner twoway schedule\n"}
    result, _ = helper("publish", stdin=json.dumps(request))
    assert result.returncode == 0, result.stderr
    two = (units / "cockpit-cloud-sync-job-twoway.timer").read_text()
    assert "OnCalendar=Mon,Wed,Fri *-*-* 03:00:00" in two and "OnCalendar=*-*-01 04:00:00" in two and "OnCalendar=Sun *-*-* 04:00:00" in two, two
    assert "OnCalendar=*-*-* *:00,15,30,45:00" in (units / "cockpit-cloud-sync-job-backup.timer").read_text()
    result, _ = helper("publish", stdin=json.dumps(request))
    assert result.returncode != 0 and "another session" in result.stderr, "a stale page can't overwrite newer jobs"
    generation = json.loads((etc / "jobs.json").read_text())["generation"]
    result, made = helper("run", "backup", "schedule", "b" * 32)
    assert result.returncode == 0 and not made, "an outdated schedule must not run"
    result, made = helper("run", "backup", "schedule", generation)
    assert result.returncode == 0 and made
    # A job without a schedule loses its timer.
    request2 = {**request, "expected": jobs, "cron": request["cron"].split("*/15")[0] + "0 3 * * 1,3,5 root R twoway schedule\n"}
    result, _ = helper("publish", stdin=json.dumps(request2))
    assert result.returncode == 0 and not (units / "cockpit-cloud-sync-job-backup.timer").exists()
    # Each publish is a change record with who made it.
    changes = json.loads(helper("changes", "24")[0].stdout)["entries"]
    assert any("added Two-way" in c["title"] and c["user"] == "tester" for c in changes), changes
    text = json.loads(helper("change", changes[0]["ref"])[0].stdout)["text"]
    assert "By: tester" in text

    # Two-way sync does a full comparison (--resync) only until its first success.
    _, made = helper("run", "twoway", "manual")
    assert "--resync" in made[0] and "--workdir" in made[0]
    _, made = helper("run", "twoway", "manual")
    assert "--resync" not in made[0]

    # Paused schedules skip scheduled runs but not manual ones.
    assert json.loads(helper("pause", "on")[0].stdout) == {"paused": True}
    result, made = helper("run", "backup", "schedule", generation)
    assert result.returncode == 0 and not made and last()[3] == "skipped"
    helper("pause", "off")

    # A run that is already going makes the next one skip instead of overlapping.
    (root / "run/cockpit-cloud-sync").mkdir(parents=True, exist_ok=True)
    with open(root / "run/cockpit-cloud-sync/backup.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        result, made = helper("run", "backup", "manual")
        assert result.returncode == 0 and not made and last()[3] == "skipped"
        cleared = json.loads(helper("clear-logs", "backup")[0].stdout)
        assert cleared["busy"] == 1 and cleared["removed"] == 0, "logs of a running job are kept"

    # Status, logs and clearing them.
    status = json.loads(helper("status")[0].stdout)
    assert status["running"] == {} and any(h[0] == "twoway" for h in status["history"])
    ts = next(f.split("\t")[1] for f in status["files"] if f.startswith("twoway\t"))
    assert '"stats"' in helper("log", "twoway", ts)[0].stdout
    assert helper("log", "twoway", "../../etc/shadow")[0].returncode != 0
    cleared = json.loads(helper("clear-logs")[0].stdout)
    assert cleared["removed"] >= 2 and not list((root / "var/log/cockpit-cloud-sync/twoway").glob("*.log"))

    # Local paths stay on the filesystem they were pinned to.
    data = json.loads((etc / "jobs.json").read_text())
    data["mounts"]["backup"][src] = {**data["mounts"]["backup"][src], "source": "/dev/some-other-disk"}
    (etc / "jobs.json").write_text(json.dumps(data))
    result, made = helper("run", "backup", "manual")
    assert result.returncode != 0 and not made and last()[3] == "failed"
    failure_log = sorted((root / "var/log/cockpit-cloud-sync/backup").glob("*.log"))[-1].read_text()
    assert "Filesystem changed" in failure_log

    # An expected mount from fstab that is not mounted is refused, whatever its name.
    (root / "data/empty-mount").mkdir()
    (root / "etc/fstab").write_text(f"UUID=1234 {root}/data/empty-mount ext4 defaults 0 2\n")
    data["arguments"]["unmounted"] = ["# cloud-sync keep=30", "copy", str(root / "data/empty-mount"), "remote:bucket"]
    data["mounts"]["unmounted"] = {}
    (etc / "jobs.json").write_text(json.dumps(data))
    result, made = helper("run", "unmounted", "manual")
    assert result.returncode != 0 and not made
    assert "No data filesystem is mounted" in sorted((root / "var/log/cockpit-cloud-sync/unmounted").glob("*.log"))[-1].read_text()

    # Bad input is rejected before anything runs.
    result, made = helper("run", "../etc", "manual")
    assert result.returncode != 0 and not made
    result, made = helper("run", "missing-job", "manual")
    assert result.returncode != 0 and not made
    result, _ = helper("publish", stdin=json.dumps({**request2, "expected": jobs, "cron": "* * * * * root R ../x schedule\n"}))
    assert result.returncode != 0

    # The installed copy never honours the test root.
    assert 'os.path.realpath(sys.argv[0]) == RUNNER else os.environ.get("COCKPIT_CLOUD_SYNC_TEST_ROOT"' in runner.read_text()
print("Runner: move from cron and /etc/cloud-sync, timers from schedules, run, dry run, failure, log pruning, publish generations, "
      "change records, bisync, pause, overlap, status, logs, pinned mount, fstab and input tests passed.")
