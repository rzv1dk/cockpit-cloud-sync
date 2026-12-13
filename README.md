# Cloud Sync – Cockpit plugin

rclone backup and sync jobs on a cron schedule, managed from [Cockpit](https://cockpit-project.org/). The layout follows familiar NAS backup apps, with the same colours, layout and dark mode as the Storage Console plugin.

> **Testing status:** automated tests cover the GitHub updater (checksum, archive layout, downgrade and tag checks), the job runner run end to end against a stand-in rclone (copy, dry run, failures, log pruning, two-way sync, paused schedules, overlap, pinned filesystems and unmounted fstab entries), and every page opened in headless Chrome with sample data. It has not yet been used against real cloud storage in a real Cockpit session.

## Pages

- **Overview:** shortcut tiles for Backup, Restore, Sync and Add remote, plus status tiles, recent activity and the next scheduled runs.
- **Backup & Sync:** your jobs, each showing source → destination, schedule, next run, last result and a live progress bar. Each job has Run, Stop, Test run (changes nothing), Logs, Edit, Duplicate, Delete and an on/off schedule switch.
  - **Methods:** Backup (copy, never deletes), Mirror (one-way sync), Two-way sync and Move. Picking a cloud source and a local destination makes it a restore.
  - **Schedules:** every few minutes, hourly, daily, weekly, monthly or a custom cron line, with a preview of the next runs. A job can have several schedules.
  - **Filters:** exclude and include patterns, hidden files, size, age, and skipping folders that contain a marker file.
  - **Options:** keep old versions of changed or deleted files, bandwidth limit, how many files to transfer at once, a limit on how many files a sync may delete, a "dry run" setting, extra rclone flags, and a button to show the exact rclone command.
- **Remotes:** S3 and compatibles (AWS, Wasabi, R2, MinIO…), Backblaze B2, SFTP, SMB, WebDAV/Nextcloud, FTP, Google Drive, OneDrive, Dropbox, encrypted remotes, or any other rclone backend. Each remote has a connection test, a folder browser (which can also create folders) and storage usage.
- **Job Logs:** every run with its result, duration and how much it transferred. Click a run to open its log, with "errors only" and "hide progress" filters.
- **Settings:** rclone version, the job runner, the scheduler (cron) status and where files are kept.

## How it works

- Jobs run as root through `/usr/local/sbin/cloud-sync-run`, a small runner script:
  - A job never overlaps itself. A run that's due while the previous one is still going is skipped and logged.
  - Each run gets its own log. Old logs are deleted after the number of runs set in the job (30 by default).
  - Every run is recorded in the history file.
  - A two-way sync does a full comparison on its first run.
- The runner is the `cloud-sync-run` file shipped with the plugin. It's versioned, and the plugin reinstalls it automatically when the version changes.
- Passwords are scrambled by rclone and written straight into a config file only root can read. They're never passed on a command line, where other users on the server could see them.
- Schedules use the server's local time zone.
- You can run a job from a terminal: `sudo /usr/local/sbin/cloud-sync-run <job-id> manual`. Job ids are listed in `/etc/cron.d/cloud-sync`.

## Where things are kept on the server

| What | Path |
|---|---|
| Remotes (rclone config) | `/etc/cloud-sync/rclone.conf` (root only) |
| Job definitions | `/etc/cloud-sync/jobs.json` |
| Generated job arguments | `/etc/cloud-sync/jobs/<id>.args` |
| Schedule | `/etc/cron.d/cloud-sync` |
| Job runner | `/usr/local/sbin/cloud-sync-run` |
| Logs | `/var/log/cloud-sync/<id>/<timestamp>.log` (rclone JSON logs) |
| Run history | `/var/lib/cloud-sync/history.tsv` |
| Running jobs | `/run/cloud-sync/<id>.pid` |

## Install

To install or update all five plugins at once (Media Manager, Storage Console, Cloud Sync, Settings and Tailscale), see [Install or update everything](https://github.com/rzv1dk/cockpit-settings#install-or-update-everything). To install only this one:

For a first install, as the account you sign in to Cockpit with:

1. Download `cockpit-cloud-sync-vX.Y.Z.tar.gz` and `SHA256SUMS` from the [latest release](https://github.com/rzv1dk/cockpit-cloud-sync/releases/latest) and check the archive with `sha256sum -c --ignore-missing SHA256SUMS`.
2. Extract it into your Cockpit user directory: `mkdir -p ~/.local/share/cockpit && tar -C ~/.local/share/cockpit -xzf cockpit-cloud-sync-vX.Y.Z.tar.gz && mv ~/.local/share/cockpit/cockpit-cloud-sync ~/.local/share/cockpit/cloud-sync`.
3. Reload Cockpit. **Cloud Sync** appears in the menu. Later updates can be installed from Settings (see [Updates](#updates)).

## First run

On Debian or Ubuntu, install the runtime dependencies (Cockpit, rclone, Python 3, util-linux and cron).

1. Open Cloud Sync and turn on administrative access.
2. Click **Set up now**. This creates `/etc/cloud-sync`, the runner and the cron file.
3. Install rclone. There are two buttons:
   - **Install latest from rclone.org:** checks the download's checksum before installing.
   - **Install Ubuntu package (apt):** works, but Ubuntu 24.04 and 26.04 ship rclone 1.60 (from 2022, with security fixes backported), which lacks newer features and backends.
4. Add a remote, then create a job.

## Signing in to Google Drive, OneDrive or Dropbox

On a computer with a web browser, run `rclone authorize "drive"` (or `"onedrive"` / `"dropbox"`). Sign in, then paste the token it prints into the plugin.

## Encrypted remotes

Keep the password, and the optional second password, somewhere safe. Also keep a copy of `/etc/cloud-sync/rclone.conf`. Without the passwords, nobody can recover encrypted backups.

## Updates

**Settings → Components** checks the latest rclone version and the latest published Cloud Sync release. **Update from GitHub** downloads that release's `cockpit-cloud-sync-vX.Y.Z.tar.gz` as the signed-in Cockpit user, checks it against the release's `SHA256SUMS`, accepts only the expected plugin files, refuses older versions, backs up the current files under `~/.local/share/cockpit/cloud-sync-backups/` and reloads the page. It does not modify jobs or credentials. The checksum comes from the same repository, so it is not an independent signature: only update if you trust the repository owner, because the plugin can request administrative access. The in-app updater works for the active per-user installation, including a custom `XDG_DATA_HOME`; for a system-wide or custom install, use the original installation method. Python 3, curl, flock and tar are required.

The rclone.org update button is shown when an update check finds a newer rclone (or when rclone is not installed).

## Schedules and the cron service

Pausing Cloud Sync schedules persists across reboot and makes scheduled runs skip without stopping other cron tasks. It does not stop active jobs or prevent manual runs; use **Stop running jobs** if needed. Stopping a run cannot undo copies or deletions.

Settings also offers separate start/stop and enable/disable-at-boot controls for the shared cron service. Stopping or disabling cron affects all cron jobs on the server, not only Cloud Sync. Stopping cron does not stop running jobs; disabling cron does not stop it immediately.

## Job logs and mount checks

Job Logs shows runs with retained log files by default. Select **Include history without log files** to show the retained run summaries too. **Clear log files** clears completed logs for the selected job or all jobs after confirmation and keeps those summaries and job settings.

The job runner (version 4) requires Python 3 and `findmnt`. It refuses a local path whose filesystem, listed in `/etc/fstab`, is not mounted, so a job never writes into an empty mount point. Local endpoints are pinned to the filesystem mounted when the job was saved: the runner rejects a changed local mount identity, so a job never copies into or deletes from an empty mount point. After upgrading from an older runner, save the jobs in Cockpit or run `sudo /usr/local/sbin/cloud-sync-run --migrate`, after checking that the expected filesystems are mounted. Published job settings and arguments are saved together; the runner skips obsolete scheduled entries.

## Files

| File | What it is |
|---|---|
| `manifest.json` | Cockpit menu entry |
| `index.html` | Page shell |
| `sync.js` | Background part: rclone config, the job runner script, cron, status, updates |
| `app.js` | The interface |
| `app.css` | Styles (shared with Storage Console, with additions) |
| `cloud-sync-run` | The job runner, installed as `/usr/local/sbin/cloud-sync-run` |
| `tests/` | `node tests/cloud-sync.test.js`, `python3 tests/runner.test.py`, and `python3 tests/ui/ui.test.py` (needs `pip install playwright` and Google Chrome) |

## Releases

Pushing a tag such as `v1.3.0` runs `.github/workflows/release.yml`. It checks syntax and that `VERSION`, `sync.js` and the tag agree, runs the tests, builds `cockpit-cloud-sync-vX.Y.Z.tar.gz` with `SHA256SUMS`, and publishes them as a GitHub release. Pull requests run the same checks.

## Verifying a release

Every release file published from now on is signed by GitHub Actions with a build provenance attestation, which records the repository, workflow and commit that built it. Unlike `SHA256SUMS`, the signature is not stored in this repository, so it also shows the file came from this repository's own release workflow. With the [GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify cockpit-cloud-sync-vX.Y.Z.tar.gz --repo rzv1dk/cockpit-cloud-sync
```

Releases published before this change carry only their checksums.

## License

[Apache License 2.0](LICENSE)
