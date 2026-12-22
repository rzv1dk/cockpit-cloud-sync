# Cloud Sync – Cockpit plugin

rclone backup and sync jobs on a schedule (systemd timers), managed from [Cockpit](https://cockpit-project.org/). The layout follows familiar NAS backup apps, with the same colours, layout and dark mode as the Storage Console plugin.

> **Testing status:** automated tests cover the job runner run end to end against a stand-in rclone (copy, dry run, failures, log pruning, two-way sync, paused schedules, overlap, pinned filesystems and unmounted fstab entries), and every page opened in headless Chrome with sample data. It has not yet been used against real cloud storage in a real Cockpit session.

## Shared with the other plugins

- **Version and one-click update in the title bar.** Next to the version number, the title bar shows whether it is the newest on GitHub (the latest release, or the main branch when that is newer). When it isn't, **Update to vX.Y.Z** installs it, with the progress in a dialog, then **Reload to finish update**. The check is kept for an hour. One-click updates need [Updates](https://github.com/rzv1dk/cockpit-updates), which installs the collection's installer.
- **Keep logs.** Every change is recorded, with who made it, in `/var/log/cockpit-cloud-sync`. On the Logs page, choose how long records are kept (7 days to a year, or forever; 90 days unless changed): older ones are deleted automatically. **Clear logs** deletes them all now and keeps one record saying who cleared them.
- **Export and import settings** (Settings): the backup and sync jobs, to keep or to load on another server. Remotes' credentials aren't included, and imported jobs start switched off.

## Pages

- **Overview:** status tiles (jobs, the last 24 hours, remotes, schedules), recent activity and the next scheduled runs, buttons to create a backup, restore, sync or remote, and the version panel, in the same layout as every plugin in the collection. At the bottom, **Cloud Sync version** shows the installed version and the newest on GitHub (the latest release, or the main branch if newer); when there is a newer one, **Update now** installs it with the Updates plugin's installer and offers **Reload Cockpit**. Updating needs [Updates](https://github.com/rzv1dk/cockpit-updates) installed.
- **Backup & Sync:** your jobs, each showing source → destination, schedule, next run, last result and a live progress bar. Each job has Run, Stop, Test run (changes nothing), Logs, Edit, Duplicate, Delete and an on/off schedule switch.
  - **Methods:** Backup (copy, never deletes), Mirror (one-way sync), Two-way sync and Move. Picking a cloud source and a local destination makes it a restore.
  - **Schedules:** every few minutes, hourly, daily, weekly, monthly or a custom cron line, with a preview of the next runs. A job can have several schedules.
  - **Filters:** exclude and include patterns, hidden files, size, age, and skipping folders that contain a marker file.
  - **Options:** keep old versions of changed or deleted files, bandwidth limit, how many files to transfer at once, a limit on how many files a sync may delete, a "dry run" setting, extra rclone flags, and a button to show the exact rclone command.
- **Remotes:** S3 and compatibles (AWS, Wasabi, R2, MinIO…), Backblaze B2, SFTP, SMB, WebDAV/Nextcloud, FTP, Google Drive, OneDrive, Dropbox, encrypted remotes, or any other rclone backend. Each remote has a connection test, a folder browser (which can also create folders) and storage usage.
- **Job Logs:** every run with its result, duration and how much it transferred. Click a run to open its log, with "errors only" and "hide progress" filters.
- **Settings:** rclone version, the root helper, the schedules (systemd timers), a link to failure alerts, and where files are kept.

## How it works

- Jobs run as root through the root helper, `/usr/local/sbin/cockpit-cloud-sync-runner`:
  - A job never overlaps itself. A run that's due while the previous one is still going is skipped and logged.
  - Each run gets its own log. Old logs are deleted after the number of runs set in the job (30 by default).
  - Every run is recorded in the history file.
  - A two-way sync does a full comparison on its first run.
- The root helper is `cockpit-cloud-sync-runner` (Python), shipped with the plugin and installed by the installer. It runs jobs, writes their systemd timers, and keeps run history and change records. It's versioned, and the plugin reinstalls it when the version changes.
- Each scheduled job is a systemd timer (`cockpit-cloud-sync-job-<id>.timer`), so its runs and failures are in the journal, a failed run makes its service fail, and Updates' Notifications can tell you about it. Up to 1.4, schedules were a cron file; 1.5.0 moves them to timers, and moves `/etc/cloud-sync`, `/var/lib/cloud-sync` and `/var/log/cloud-sync` to `cockpit-cloud-sync` names, the first time the helper is installed. Jobs and remotes are kept as they are.
- **Logs** (under System) lists each job's runs with their logs, and every change to jobs and schedules with who made it. Without administrative access, Cloud Sync shows a lock screen.
- Passwords are scrambled by rclone and written straight into a config file only root can read. They're never passed on a command line, where other users on the server could see them. The root helper reads and writes that file, so stored passwords, keys and tokens are never sent back to the page.
- Extra rclone options that run a program (such as `--metadata-mapper`, `--sftp-ssh` or any `--...-command`), write a file anywhere, or point a backend at another remote are refused, by the page and by the root helper, because jobs run as root.
- Schedules use the server's local time zone.
- You can run a job from a terminal: `sudo /usr/local/sbin/cockpit-cloud-sync-runner run <job-id> manual`. Job ids are part of their timers' names: `systemctl list-timers 'cockpit-cloud-sync-job-*'`.

## Where things are kept on the server

| What | Path |
|---|---|
| Remotes (rclone config) | `/etc/cockpit-cloud-sync/rclone.conf` (root only) |
| Job definitions, arguments and expected mounts | `/etc/cockpit-cloud-sync/jobs.json` (root only) |
| Schedules | `/etc/systemd/system/cockpit-cloud-sync-job-<id>.timer` and `.service` |
| Root helper | `/usr/local/sbin/cockpit-cloud-sync-runner` |
| Run logs | `/var/log/cockpit-cloud-sync/<id>/<timestamp>.log` (rclone JSON logs) |
| Change records | `/var/log/cockpit-cloud-sync/*.json` (also shown in Updates > Logs) |
| Run history | `/var/lib/cockpit-cloud-sync/history.tsv` |
| Running jobs | `/run/cockpit-cloud-sync/<id>.pid` |

## Install

To install or update every plugin in the collection at once, see [Install or update everything](https://github.com/rzv1dk/cockpit-updates#install-or-update-everything). To install only this one:

```sh
curl -fsSL https://github.com/rzv1dk/cockpit-cloud-sync/releases/latest/download/install.sh | sh
```

It runs the shared installer for the account you sign in to Cockpit with (add `-s -- --user NAME` to choose another, or `--remove` to uninstall). To install by hand instead:

1. Download `cockpit-cloud-sync-vX.Y.Z.tar.gz` and `SHA256SUMS` from the [latest release](https://github.com/rzv1dk/cockpit-cloud-sync/releases/latest) and check the archive with `sha256sum -c --ignore-missing SHA256SUMS`.
2. Extract it into your Cockpit user directory: `mkdir -p ~/.local/share/cockpit && tar -C ~/.local/share/cockpit -xzf cockpit-cloud-sync-vX.Y.Z.tar.gz && mv ~/.local/share/cockpit/cockpit-cloud-sync ~/.local/share/cockpit/cloud-sync`.
3. Reload Cockpit. **Cloud Sync** appears in the menu.

## First run

On Debian or Ubuntu, install the runtime dependencies (Cockpit, rclone, Python 3, util-linux and systemd).

1. Open Cloud Sync and turn on administrative access.
2. Click **Set up now**. This creates `/etc/cockpit-cloud-sync` and installs the root helper.
3. Install rclone. There are two buttons:
   - **Install latest from rclone.org:** checks the download's checksum before installing.
   - **Install Ubuntu package (apt):** works, but Ubuntu 24.04 and 26.04 ship rclone 1.60 (from 2022, with security fixes backported), which lacks newer features and backends.
4. Add a remote, then create a job.

## Signing in to Google Drive, OneDrive or Dropbox

On a computer with a web browser, run `rclone authorize "drive"` (or `"onedrive"` / `"dropbox"`). Sign in, then paste the token it prints into the plugin.

## Encrypted remotes

Keep the password, and the optional second password, somewhere safe. Also keep a copy of `/etc/cockpit-cloud-sync/rclone.conf`. Without the passwords, nobody can recover encrypted backups.

## Updates

Cloud Sync is installed, updated and removed in **Updates → Plugins**, with the other plugins. Jobs and credentials are never changed by an update. **Settings → Components** here checks the latest rclone version.

The rclone.org update button is shown when an update check finds a newer rclone (or when rclone is not installed).

## Schedules

Pausing Cloud Sync schedules persists across reboot and makes scheduled runs skip without stopping other timers or cron jobs. It does not stop active jobs or prevent manual runs; use **Stop running jobs** if needed. Stopping a run cannot undo copies or deletions.

## Logs and mount checks

Job Logs shows runs with retained log files by default. Select **Include history without log files** to show the retained run summaries too. **Clear log files** clears completed logs for the selected job or all jobs after confirmation and keeps those summaries and job settings.

The root helper (version 6) requires Python 3 and `findmnt`. It refuses a local path whose filesystem, listed in `/etc/fstab`, is not mounted, so a job never writes into an empty mount point. Local endpoints are pinned to the filesystem mounted when the job was saved: the runner rejects a changed local mount identity, so a job never copies into or deletes from an empty mount point. Upgrading from 1.4 or earlier moves everything over by itself (`sudo /usr/local/sbin/cockpit-cloud-sync-runner migrate` does it by hand); check that the expected filesystems are mounted first. Published job settings and arguments are saved together; a timer from before the last change doesn't run.

## Files

| File | What it is |
|---|---|
| `manifest.json` | Cockpit menu entry |
| `index.html` | Page shell |
| `sync.js` | Background part: rclone config, and calls to the root helper |
| `cockpit-cloud-sync-runner` | Root helper (Python): runs jobs, writes their systemd timers, reads history and logs, keeps change records |
| `app.js` | The interface |
| `app.css` | Styles (shared with Storage Console, with additions) |
| `install.sh` | Installs, updates or removes Cloud Sync with the shared installer |
| `tests/` | `node tests/cloud-sync.test.js`, `python3 tests/runner.test.py`, and `python3 tests/ui/ui.test.py` (needs `pip install playwright` and Google Chrome) |

## Releases

Merging a change to `main` that raises `VERSION` publishes that version: once the tests pass, the workflow creates the `vX.Y.Z` tag and the release by itself. A push to `main` whose version already has a tag publishes nothing. Pushing a `vX.Y.Z` tag by hand still works.

Pushing a tag such as `v1.3.0` runs `.github/workflows/release.yml`. It checks syntax and that `VERSION`, `sync.js` and the tag agree, runs the tests, builds `cockpit-cloud-sync-vX.Y.Z.tar.gz`, `install.sh` and `SHA256SUMS`, and publishes them as a GitHub release. Every push to `main` and every pull request runs the same checks.

## Verifying a release

Every release file published from now on is signed by GitHub Actions with a build provenance attestation, which records the repository, workflow and commit that built it. Unlike `SHA256SUMS`, the signature is not stored in this repository, so it also shows the file came from this repository's own release workflow. With the [GitHub CLI](https://cli.github.com/):

```sh
gh attestation verify cockpit-cloud-sync-vX.Y.Z.tar.gz --repo rzv1dk/cockpit-cloud-sync
```

Releases published before this change carry only their checksums.

## License

[Apache License 2.0](LICENSE)
