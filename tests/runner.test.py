#!/usr/bin/python3
"""Runs the real cloud-sync-run against a stand-in rclone inside a temporary folder.
Nothing outside the folder is read or changed and no network is used."""
import fcntl
import json
import os
import subprocess
import tempfile
from pathlib import Path

runner = Path(__file__).resolve().parents[1] / "cloud-sync-run"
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
    for sub in ("bin", "etc/cloud-sync/jobs", "calls", "data/src", "data/dst"):
        (root / sub).mkdir(parents=True)
    (root / "bin/rclone").write_text(FAKE_RCLONE)
    (root / "bin/rclone").chmod(0o755)
    (root / "data/src/a.txt").write_text("a")
    (root / "etc/cloud-sync/rclone.conf").write_text("")
    calls = root / "calls"
    history = root / "var/lib/cloud-sync/history.tsv"

    def job(ident, *args, keep=30):
        lines = [f"# cloud-sync keep={keep}"] + list(args)  # the format sync.js writes
        (root / f"etc/cloud-sync/jobs/{ident}.args").write_text("\n".join(lines) + "\n")

    def run(*args, **env):
        for f in calls.iterdir():
            f.unlink()
        result = subprocess.run(["bash", str(runner), *args], capture_output=True, text=True, timeout=60,
                                env={**os.environ, "CLOUD_SYNC_TEST_ROOT": str(root), "CALLS": str(calls), **env})
        made = [f.read_text().splitlines() for f in sorted(calls.iterdir())]
        return result, made

    def last():
        return history.read_text().splitlines()[-1].split("\t")

    src, dst = str(root / "data/src"), str(root / "data/dst")
    # Earlier job format: arguments in jobs/<id>.args, no published bundle.
    (root / "etc/cloud-sync/jobs.json").write_text(json.dumps({"jobs": []}))
    job("backup", "copy", src, "remote:bucket", keep=2)
    result, made = run("backup", "manual")
    assert result.returncode == 0, result.stderr
    assert made and made[0][:5] == ["--config", str(root / "etc/cloud-sync/rclone.conf"), "copy", src, "remote:bucket"]
    assert "--dry-run" not in made[0]
    status = last()
    assert status[0] == "backup" and status[3] == "ok" and status[5] == "manual" and '"bytes":42' in status[7]
    logs = list((root / "var/log/cloud-sync/backup").glob("*.log"))
    assert len(logs) == 1 and '"stats"' in logs[0].read_text()

    # A test run adds --dry-run; a failing rclone is recorded as failed with its exit code.
    result, made = run("backup", "dryrun")
    assert result.returncode == 0 and "--dry-run" in made[0]
    result, _ = run("backup", "manual", FAKE_RC="5")
    assert result.returncode == 5 and last()[3] == "failed" and last()[4] == "5"

    # Old logs beyond the job's keep count are removed.
    for _ in range(2):
        run("backup", "manual")
    assert len(list((root / "var/log/cloud-sync/backup").glob("*.log"))) <= 2

    # Two-way sync does a full comparison (--resync) only until its first success.
    job("twoway", "bisync", src, dst)
    _, made = run("twoway", "manual")
    assert "--resync" in made[0] and "--workdir" in made[0]
    _, made = run("twoway", "manual")
    assert "--resync" not in made[0]

    # Paused schedules skip scheduled runs but not manual ones.
    (root / "etc/cloud-sync/schedule-disabled").touch()
    result, made = run("backup", "schedule")
    assert result.returncode == 0 and not made and last()[3] == "skipped"
    (root / "etc/cloud-sync/schedule-disabled").unlink()

    # A run that is already going makes the next one skip instead of overlapping.
    (root / "run/cloud-sync").mkdir(parents=True, exist_ok=True)
    with open(root / "run/cloud-sync/backup.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        result, made = run("backup", "manual")
    assert result.returncode == 0 and not made and last()[3] == "skipped"

    # Published jobs: the schedule generation must match, and local paths stay on the
    # filesystem they were pinned to.
    mount = json.loads(subprocess.run(["findmnt", "--json", "--target", src, "-o", "TARGET,SOURCE,FSTYPE"],
                                      capture_output=True, text=True, check=True).stdout)["filesystems"][0]
    bundle = {"version": 2, "jobs": [], "generation": "a" * 32,
              "arguments": {"pinned": ["# cloud-sync keep=30", "copy", src, "remote:bucket"]},
              "mounts": {"pinned": {src: mount}}}
    (root / "etc/cloud-sync/jobs.json").write_text(json.dumps(bundle))
    result, made = run("pinned", "schedule", "b" * 32)
    assert result.returncode == 0 and not made, "an outdated schedule entry must not run"
    result, made = run("pinned", "schedule", "a" * 32)
    assert result.returncode == 0 and made and made[0][3] == src
    bundle["mounts"]["pinned"][src] = {**mount, "source": "/dev/some-other-disk"}
    (root / "etc/cloud-sync/jobs.json").write_text(json.dumps(bundle))
    result, made = run("pinned", "manual")
    assert result.returncode != 0 and not made and last()[3] == "failed"
    failure_log = sorted((root / "var/log/cloud-sync/pinned").glob("*.log"))[-1].read_text()
    assert "Filesystem changed" in failure_log

    # An expected mount from fstab that is not mounted is refused, whatever its name.
    (root / "data/empty-mount").mkdir()
    (root / "etc/fstab").write_text(f"UUID=1234 {root}/data/empty-mount ext4 defaults 0 2\n")
    bundle = {"version": 2, "jobs": [], "generation": "c" * 32,
              "arguments": {"unmounted": ["# cloud-sync keep=30", "copy", str(root / "data/empty-mount"), "remote:bucket"]},
              "mounts": {"unmounted": {}}}
    (root / "etc/cloud-sync/jobs.json").write_text(json.dumps(bundle))
    result, made = run("unmounted", "manual")
    assert result.returncode != 0 and not made
    assert "No data filesystem is mounted" in sorted((root / "var/log/cloud-sync/unmounted").glob("*.log"))[-1].read_text()

    # Bad input is rejected before anything runs.
    result, made = run("../etc", "manual")
    assert result.returncode == 2 and not made
    result, made = run("missing-job", "manual")
    assert result.returncode != 0 and not made

    # The installed copy never honours the test root.
    assert '[[ $0 == /usr/local/sbin/cloud-sync-run ]]; then prefix=""' in runner.read_text()
print("Runner copy, dry run, failure, log pruning, bisync, pause, overlap, pinned mount, fstab and input tests passed.")
