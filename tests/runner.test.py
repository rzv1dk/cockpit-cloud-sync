#!/usr/bin/python3
"""Runs the real cockpit-cloud-sync-runner against a stand-in rclone inside a temporary folder.
Nothing outside the folder is read or changed and no network is used."""
import fcntl
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

runner = Path(__file__).resolve().parents[1] / "cockpit-cloud-sync-runner"
FAKE_RCLONE = r'''#!/bin/bash
# Stand-in rclone: records its arguments, writes a JSON log, exits with $FAKE_RC.
printf '%s\n' "$@" > "$CALLS/$(date +%s%N)"
if [[ $1 == obscure ]]; then read -r v; printf 'obscured-%s\n' "$(printf %s "$v" | od -An -tx1 | tr -d ' \n')"; exit 0; fi
if [[ $3 == config && $4 == dump ]]; then
    exec python3 -I -c 'import configparser, json, sys
c = configparser.ConfigParser(interpolation=None, delimiters=("=",))
c.read(sys.argv[1])
print(json.dumps({s: dict(c[s]) for s in c.sections()}))' "$2"
fi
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

    # Remotes: secrets are obscured by the helper, never on a command line, and never sent back to the page.
    conf = etc / "rclone.conf"
    save = lambda **change: helper("save-remote", stdin=json.dumps(change))
    result, made = save(name="s3a", type="s3", isNew=True, set={"access_key_id": "AKID", "region": "eu", "token": '{"a":1}'},
                        secrets={"secret_access_key": "top secret value"})
    assert result.returncode == 0, result.stderr
    assert all("top secret value" not in arg for call in made for arg in call), "a password must never be an argument"
    assert oct(conf.stat().st_mode & 0o777) == "0o600", oct(conf.stat().st_mode)
    stored = conf.read_text()
    assert "secret_access_key = obscured-" in stored and "access_key_id = AKID" in stored and "[remote]" in stored, stored
    shown = json.loads(helper("remotes")[0].stdout)
    assert shown["s3a"] == {"type": "s3", "access_key_id": "AKID", "region": "eu", "secret_access_key": "(hidden)", "token": "(hidden)"}, shown
    assert "obscured-" not in json.dumps(shown) and '{"a":1}' not in json.dumps(shown)
    # Saving what the page has (with "(hidden)") keeps the stored secrets; an empty value removes a setting.
    result, _ = save(name="s3a", type="s3", set={"access_key_id": "AKID2", "region": "", "token": "(hidden)"}, remove=[])
    assert result.returncode == 0, result.stderr
    stored = conf.read_text()
    assert "secret_access_key = obscured-" in stored and 'token = {"a":1}' in stored and "AKID2" in stored and "region" not in stored, stored
    # Settings can't add lines or sections, and names and types are checked.
    for bad in ({"name": "s3a", "type": "s3", "set": {"region": "eu\n[evil]"}}, {"name": "s3a", "type": "s3", "set": {"type": "local"}},
                {"name": "-x", "type": "s3", "isNew": True}, {"name": "s3b", "type": "s3 x", "isNew": True},
                {"name": "s3a", "type": "s3", "secrets": {"pass": "a\nb"}}, {"name": "s3a", "type": "s3", "set": {"Bad-Key": "1"}},
                {"name": "s3a", "type": "s3", "isNew": True}, ["not", "an", "object"]):
        result, _ = helper("save-remote", stdin=json.dumps(bad))
        assert result.returncode != 0, bad
    assert "[evil]" not in conf.read_text()
    assert json.loads(helper("delete-remote", "s3a")[0].stdout) == {"deleted": True} and "s3a" not in conf.read_text()
    assert "[remote]" in conf.read_text()

    # Job options that would run a program, write anywhere, or reach another remote are refused, like on the page.
    base = {"expected": jobs, "jobs": jobs, "cron": ""}
    for args in (["copy", src, dst, "--metadata-mapper=/bin/sh"], ["copy", src, dst, "--sftp-ssh=sh -c id"],
                 ["copy", src, dst, "--webdav-bearer-token-command=id"], ["copy", src, dst, "--config=/tmp/x"],
                 ["copy", src, dst, "--password_command=id"], ["copy", src, dst, "--rc"], ["copy", src, dst, "--cpuprofile=/etc/x"],
                 ["copy", src, dst, "--backup-dir=:sftp,ssh='id':x"], ["copy", src, dst, "--compare-dest", "b2,ssh=id:x"],
                 ["copy", src, dst, "--crypt-remote=:local:/"], ["copy", src, dst, "--", "/x"], ["copy", ":sftp,ssh=id:", dst],
                 ["copy", "remote,ssh=id:x", dst], ["config", "show", dst], ["copy", "--config=/x", dst]):
        result, _ = helper("publish", stdin=json.dumps({**base, "arguments": {"backup": ["# cloud-sync keep=2", *args]}}))
        assert result.returncode != 0, args
    result, _ = helper("publish", stdin=json.dumps({**base, "arguments": {"backup": ["# cloud-sync keep=2", "sync", src, "remote:bucket",
                                                                                     "--filter=- *.tmp", "--backup-dir=remote:bucket.versions/{RUN_TS}",
                                                                                     "--bwlimit=08:00,1M 19:00,off", "-v"]}}))
    assert result.returncode == 0, result.stderr

    # A job name can't add lines to a change record (such as a false "By:"), or a systemd specifier to its unit.
    named = [{"id": "backup", "name": "x\nBy: someone else 100%"}]
    result, _ = helper("publish", stdin=json.dumps({"expected": jobs, "jobs": named, "arguments": {"backup": ["copy", src, "remote:bucket"]},
                                                    "cron": "0 3 * * * root R backup schedule\n"}))
    assert result.returncode == 0, result.stderr
    ref = json.loads(helper("changes", "24")[0].stdout)["entries"][0]["ref"]
    text = json.loads(helper("change", ref)[0].stdout)["text"]
    assert [line for line in text.splitlines() if line.startswith("By: ")] == ["By: tester"], text
    assert "Description=Cloud Sync job: x?By: someone else 100%%" in (units / "cockpit-cloud-sync-job-backup.service").read_text()

    # Stop only signals the job's own rclone, not a process that reused a stale pid file's number.
    bystander = subprocess.Popen(["sleep", "30"])
    (root / "run/cockpit-cloud-sync/backup.pid").write_text(f"{bystander.pid} 0 20261201-020000 manual\n")
    assert json.loads(helper("stop", "backup")[0].stdout) == {"stopped": False} and bystander.poll() is None
    bystander.kill()
    (root / "run/cockpit-cloud-sync/backup.pid").unlink()
    stopper = [*named, {"id": "stopper", "name": "Stopper"}]
    result, _ = helper("publish", stdin=json.dumps({"expected": named, "jobs": stopper, "cron": "",
                                                    "arguments": {"backup": ["copy", src, "remote:bucket"], "stopper": ["copy", dst, "remote:bucket"]}}))
    assert result.returncode == 0, result.stderr
    running = subprocess.Popen(["python3", str(runner), "run", "stopper", "manual"], env={**env, "FAKE_SLEEP": "2"})
    for _ in range(100):
        if (root / "run/cockpit-cloud-sync/stopper.pid").exists():
            break
        time.sleep(0.05)
    assert json.loads(helper("stop", "stopper")[0].stdout) == {"stopped": True}
    running.wait(timeout=30)
    assert last()[3] == "stopped", last()

    # The installed copy never honours the test root.
    assert 'os.path.realpath(sys.argv[0]) == RUNNER else os.environ.get("COCKPIT_CLOUD_SYNC_TEST_ROOT"' in runner.read_text()
print("Runner: move from cron and /etc/cloud-sync, timers from schedules, run, dry run, failure, log pruning, publish generations, "
      "change records, bisync, pause, overlap, status, logs, pinned mount, fstab, input, remotes (hidden secrets), "
      "denied job options, one-line change records and stop tests passed.")
