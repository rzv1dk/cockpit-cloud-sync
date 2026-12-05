# cockpit-cloud-sync

# cockpit-cloud-sync

# Cloud Sync – Cockpit plugin

rclone backup and sync jobs on a cron schedule. Laid out like QNAP's backup app, with the same colours, layout and dark mode as the Storage Console plugin.

## Job logs and mount checks

Job Logs shows runs with retained log files by default. Select **Include history without log files** to show the retained run summaries too. **Clear log files** clears completed logs for the selected job or all jobs after confirmation and retains those summaries and job settings.

Runner 3 requires Python 3 and `findmnt`. Existing jobs remain readable. Save the jobs in Cockpit or run `sudo /usr/local/sbin/cloud-sync-run --migrate` after the new runner is installed to pin the local endpoints to their currently mounted filesystems. Verify the expected filesystems are mounted before migrating. Published job settings and arguments are saved together; the runner skips obsolete scheduled entries and rejects a changed local mount identity.

Version `1.1.3-local` shows only retained log files in Job Logs by default. Turn on **Include history without log files** to see the retained run summaries after a log has been deleted or expired.

## Version 1.1.1

Settings also offers separate start/stop and enable/disable-at-boot controls for the shared cron service. Stopping or disabling cron affects all cron jobs in the NAS container, not only Cloud Sync. Stopping cron does not stop running jobs; disabling cron does not stop it immediately.

Settings includes a version refresh for rclone and Cloud Sync, an update button for the web interface, and Cloud Sync-only schedule controls. The rclone.org update button is shown when an update check finds a newer version (or when rclone is not installed). The GitHub updater downloads the main branch of `rzv1dk/cockpit-cloud-sync` as the signed-in Cockpit user, backs up the plugin files under `~/.local/share/cockpit/cloud-sync-backups/`, and reloads the page; it does not modify jobs or credentials. Only update if you trust that repository: the plugin can request administrative access. Git, curl, timeout and flock are required.

Pausing Cloud Sync schedules persists across reboot and makes scheduled runs skip without stopping other cron tasks. It does not stop active jobs or prevent manual runs; use the separate Stop running jobs button if needed. Stopping a run cannot undo copies or deletions. A source mount check and protection against overlapping different jobs are still needed before enabling destructive syncs.

Installed per user at `~/.local/share/cockpit/cloud-sync/` (built 2026-11-24). It shows up in Cockpit's menu after a reload.

Files:

| File | What it is |
|---|---|
| `manifest.json` | Cockpit menu entry |
| `index.html` | Page shell |
| `sync.js` | Background part: rclone config, the job runner script, cron, status |
| `app.js` | The interface |
| `app.css` | Styles (copied from Storage Console, with additions) |

## Testing status

- **Interface (`app.js`):** not yet tested in a browser. There was no JavaScript engine on the machine, so only a structural check (balanced brackets) was done.
- **Job runner:** run end to end against a fake rclone. Argument substitution, the bisync first-run resync, overlap locking, stop and history all work.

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
- The runner is stored inside `sync.js` (`RUNNER_SCRIPT`). It's versioned, and the plugin reinstalls it automatically when the version changes.
- Passwords are scrambled by rclone and written straight into a config file only root can read. They're never passed on a command line, where other users on the server could see them.
- Schedules use the server's time zone (ACDT).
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

## To start

On Debian or Ubuntu, install the runtime dependencies (Cockpit, rclone, Python 3, util-linux and cron). Settings offers the in-app GitHub updater for the active per-user install, including `XDG_DATA_HOME`. For a system-wide or custom install, use the original installation method and the releases link in Settings.

1. Open Cloud Sync and turn on administrative access.
2. Click **Set up now**. This creates `/etc/cloud-sync`, the runner and the cron file.
3. Install rclone. There are two buttons:
   - **Install latest from rclone.org:** checks the download's checksum before installing.
   - **Install Ubuntu package (apt):** works, but Ubuntu's package is old (1.60, from 2022).
4. Add a remote, then create a job.

## Signing in to Google Drive, OneDrive or Dropbox

On a computer with a web browser, run `rclone authorize "drive"` (or `"onedrive"` / `"dropbox"`). Sign in, then paste the token it prints into the plugin.

## Encrypted remotes

Keep the password, and the optional second password, somewhere safe. Also keep a copy of `/etc/cloud-sync/rclone.conf`. Without the passwords, nobody can recover encrypted backups.
