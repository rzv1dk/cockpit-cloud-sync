/* Cloud Sync – system layer.
 *
 * Everything privileged is an argv array passed to cockpit.spawn (never a shell
 * string built from user data). The few bash snippets below are constants that
 * receive values as positional arguments. Every name, path and flag is
 * validated before use, and no value may contain a line break, so the job files
 * (one argument per line) can't be confused.
 *
 * Layout on the server:
 *   /etc/cloud-sync/rclone.conf          rclone remotes (0600, secrets obscured by rclone)
 *   /etc/cloud-sync/jobs.json            job definitions – the plugin's source of truth
 *   /etc/cloud-sync/jobs/<id>.args       generated rclone arguments, read by the runner
 *   /etc/cron.d/cloud-sync               generated schedule
 *   /usr/local/sbin/cloud-sync-run       job runner (locking, logs, history)
 *   /var/log/cloud-sync/<id>/<ts>.log    rclone JSON logs, one per run
 *   /var/lib/cloud-sync/history.tsv      run history
 *   /run/cloud-sync/<id>.pid             running jobs
 */
"use strict";

const CS = (() => {
    const ETC = "/etc/cloud-sync";
    const CONF = `${ETC}/rclone.conf`;
    const JOBS = `${ETC}/jobs.json`;
    const JOBDIR = `${ETC}/jobs`;
    const LIB = "/var/lib/cloud-sync";
    const LOGS = "/var/log/cloud-sync";
    const RUN = "/run/cloud-sync";
    const RUNNER = "/usr/local/sbin/cloud-sync-run";
    const CRON = "/etc/cron.d/cloud-sync";
    const RUNNER_VERSION = 2;
    const PLUGIN_VERSION = "1.1.1";

    /* ---------- process helpers ---------- */

    function run(argv, { input, admin = true, environ } = {}) {
        return new Promise((resolve, reject) => {
            const opts = { err: "message" };
            if (admin) opts.superuser = "require";
            if (environ) opts.environ = environ;
            const proc = cockpit.spawn(argv, opts);
            proc.then(out => resolve(out), ex => {
                const msg = ((ex && (ex.message || ex.problem)) || String(ex)).trim();
                const err = new Error(cleanErr(msg) || `${argv[0]} failed`);
                err.exitStatus = ex && ex.exit_status;
                reject(err);
            });
            if (input !== undefined) proc.input(input);
        });
    }
    const sh = (script, args = [], opts) => run(["bash", "-c", script, "cloud-sync", ...args], opts);

    /* rclone prints "2024/01/02 03:04:05 ERROR : …" lines; keep the useful part. */
    function cleanErr(msg) {
        const lines = msg.split("\n").map(l => l.replace(/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d (ERROR|NOTICE|CRITICAL|Failed to \w+)\s*:?\s*/, "$1: ").trim())
            .filter(l => l && !/^NOTICE: Config file .* not found/.test(l));
        return lines.slice(-4).join("\n");
    }

    function readFile(path, admin = true) {
        const f = cockpit.file(path, admin ? { superuser: "require" } : {});
        return f.read().finally(() => f.close());
    }
    async function writeFile(path, content, mode) {
        const f = cockpit.file(path, { superuser: "require" });
        try { await f.replace(content) } finally { f.close() }
        if (mode) await run(["chmod", mode, path]);
    }

    /* ---------- validation ---------- */

    const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
    const REMOTE_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
    const KEY_RE = /^[a-z0-9_]{1,64}$/;
    const TS_RE = /^\d{8}-\d{6}$/;
    const SIZE_RE = /^\d+(\.\d+)?[bBkKMGTP]?i?$/;
    const AGE_RE = /^\d+(\.\d+)?(ms|s|m|h|d|w|M|y)$/;
    const BW_RE = /^[0-9A-Za-z:.,|\- ]{1,200}$/;
    const SYSTEM_DIRS = ["/", "/bin", "/boot", "/dev", "/etc", "/lib", "/lib64", "/proc",
        "/root", "/run", "/sbin", "/sys", "/usr", "/var", "/var/lib", "/var/log", "/home"];
    const DENY_FLAGS = ["config", "log-file", "password-command", "use-json-log", "rc", "rc-addr", "daemon"];

    function fail(msg) { throw new Error(msg) }
    const noBreaks = (v, what) => { if (/[\0\n\r]/.test(v)) fail(`${what} cannot contain line breaks.`) };
    function checkRemoteName(n) {
        if (!REMOTE_RE.test(n)) fail("Remote name must start with a letter or digit and use only letters, digits, . _ - (max 64).");
    }
    function localPath(p, what) {
        p = (p || "").trim().replace(/\/+$/, "") || "/";
        noBreaks(p, what);
        if (!p.startsWith("/") || p.split("/").includes("..")) fail(`${what}: local paths must be absolute and must not contain "..".`);
        return p;
    }
    function remotePath(p, what) {
        p = (p || "").trim().replace(/^\/+|\/+$/g, "");
        noBreaks(p, what);
        if (p.split("/").includes("..")) fail(`${what}: path must not contain "..".`);
        return p;
    }
    /* A location is { remote: "" | name, path }. rclone spec: "/local/path" or "name:path". */
    function spec(loc, what = "Path") {
        if (!loc.remote) return localPath(loc.path, what);
        checkRemoteName(loc.remote);
        return `${loc.remote}:${remotePath(loc.path, what)}`;
    }
    function lines(text) {
        return (text || "").split("\n").map(l => l.trim()).filter(Boolean);
    }

    /* ---------- environment & setup ---------- */

    const ENV_SCRIPT = `
p=$(command -v rclone || true)
echo "rclonePath=$p"
[ -n "$p" ] && echo "rclone=$("$p" version 2>/dev/null | head -n1)"
echo "runner=$(sed -n 's/^# version: \\([0-9]*\\)$/\\1/p' ${RUNNER} 2>/dev/null | head -n1)"
[ -f ${JOBS} ] && echo "setup=1"
[ -f ${ETC}/schedule-disabled ] && echo "schedulePaused=1"
echo "cron=$(systemctl is-active cron 2>/dev/null)"
echo "cronEnabled=$(systemctl is-enabled cron 2>/dev/null)"
echo "tz=$(date +%z)"
echo "tzname=$(date +%Z)"
echo "now=$(date +%s)"
echo "host=$(hostname)"
exit 0`;

    async function loadEnv(admin) {
        const out = await sh(ENV_SCRIPT, [], { admin });
        const e = Object.fromEntries(out.split("\n").filter(l => l.includes("=")).map(l => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
        const m = /^([+-])(\d\d)(\d\d)$/.exec(e.tz || "");
        return {
            rclone: e.rclone ? e.rclone.replace(/^rclone\s+/, "") : "",
            rclonePath: e.rclonePath || "",
            runner: e.runner ? Number(e.runner) : 0,
            runnerWanted: RUNNER_VERSION,
            setup: e.setup === "1",
            schedulePaused: e.schedulePaused === "1",
            cron: e.cron || "unknown",
            cronEnabled: e.cronEnabled || "unknown",
            tzOffset: m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : -new Date().getTimezoneOffset(),
            tzName: e.tzname || "",
            clockSkew: e.now ? Number(e.now) - Math.round(Date.now() / 1000) : 0,
            host: e.host || location.hostname,
        };
    }

    const RUNNER_SCRIPT = `#!/bin/bash
# cloud-sync-run – runs one Cloud Sync job.
# Installed and managed by the Cloud Sync Cockpit plugin; changes here are overwritten.
# version: ${RUNNER_VERSION}
set -u
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export HOME=\${HOME:-/root}
umask 027
ETC=${ETC} LIB=${LIB} LOGS=${LOGS} RUN=${RUN}

id=\${1:-}
trigger=\${2:-manual}
[[ $id =~ ^[a-z0-9][a-z0-9-]{0,63}$ ]] || { echo "cloud-sync-run: invalid job id" >&2; exit 2; }
[[ $trigger =~ ^(schedule|manual|dryrun)$ ]] || trigger=manual
args_file=$ETC/jobs/$id.args
[[ -r $args_file ]] || { echo "cloud-sync-run: no such job: $id" >&2; exit 2; }
mkdir -p "$LIB" "$LOGS/$id" "$RUN"

record() { # status rc start end ts stats
    printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$id" "$3" "$4" "$1" "$2" "$trigger" "$5" "$6" >> "$LIB/history.tsv"
}

if [[ $trigger == schedule && -e $ETC/schedule-disabled ]]; then
    t=$(date +%s); record skipped "" "$t" "$t" "" ""; exit 0
fi

exec 9>"$RUN/$id.lock"
if ! flock -n 9; then
    t=$(date +%s); record skipped "" "$t" "$t" "" ""; exit 0
fi

mapfile -t args < "$args_file"
keep=30
if [[ \${args[0]:-} == "#"* ]]; then
    [[ \${args[0]} =~ keep=([0-9]+) ]] && keep=\${BASH_REMATCH[1]}
    args=("\${args[@]:1}")
fi
(( \${#args[@]} >= 3 )) || { echo "cloud-sync-run: job file is incomplete" >&2; exit 2; }

ts=$(date +%Y%m%d-%H%M%S)
while [[ -e $LOGS/$id/$ts.log ]]; do sleep 1; ts=$(date +%Y%m%d-%H%M%S); done
log=$LOGS/$id/$ts.log
for i in "\${!args[@]}"; do args[i]=\${args[i]//\\{RUN_TS\\}/$ts}; done

extra=()
[[ $trigger == dryrun ]] && extra+=(--dry-run)
resync=0
if [[ \${args[0]} == bisync ]]; then
    extra+=(--workdir "$LIB/bisync")
    if [[ ! -e $LIB/$id.bisync-ready ]]; then extra+=(--resync); resync=1; fi
fi

rm -f "$RUN/$id.stop"
start=$(date +%s)
rclone --config "$ETC/rclone.conf" "\${args[@]}" "\${extra[@]}" \\
    --log-file "$log" --log-level INFO --use-json-log --stats 5s &
pid=$!
printf '%s %s %s %s\\n' "$pid" "$start" "$ts" "$trigger" > "$RUN/$id.pid"
trap 'kill -TERM "$pid" 2>/dev/null' TERM INT HUP
while :; do
    wait "$pid"; rc=$?
    kill -0 "$pid" 2>/dev/null || break
done
end=$(date +%s)
rm -f "$RUN/$id.pid"

[[ -s $log ]] || printf '{"level":"error","msg":"rclone exited with code %s before writing a log (is rclone installed?)"}\\n' "$rc" >> "$log"
if [[ -e $RUN/$id.stop ]]; then status=stopped; rm -f "$RUN/$id.stop"
elif (( rc == 0 )); then status=ok
else status=failed
fi
if [[ $status == ok && $resync == 1 && $trigger != dryrun ]]; then touch "$LIB/$id.bisync-ready"; fi

stats=$(tac "$log" 2>/dev/null | grep -a -m1 '"stats"' | tr -d '\\t\\r\\n')
record "$status" "$rc" "$start" "$end" "$ts" "$stats"

ls -1t "$LOGS/$id"/*.log 2>/dev/null | tail -n +$((keep + 1)) | xargs -r rm -f --
if (( $(wc -l < "$LIB/history.tsv") > 5000 )); then
    tail -n 4000 "$LIB/history.tsv" > "$LIB/history.tsv.tmp" && mv -f "$LIB/history.tsv.tmp" "$LIB/history.tsv"
fi
exit "$rc"
`;

    async function setup() {
        await run(["mkdir", "-p", JOBDIR, LIB, LOGS]);
        await run(["chmod", "0700", ETC]);
        await run(["chmod", "0750", LIB, LOGS]);
        await installRunner();
        await sh(`[ -e "$1" ] || : > "$1"; chmod 0600 "$1"`, [CONF]);
        await sh(`[ -e "$1" ] || printf '{"version":1,"jobs":[]}\\n' > "$1"; chmod 0600 "$1"`, [JOBS]);
        const jobs = await loadJobs();
        await applyJobs(jobs, jobs.length ? undefined : {});
    }
    async function installRunner() {
        await run(["mkdir", "-p", "/usr/local/sbin"]);
        await writeFile(RUNNER, RUNNER_SCRIPT, "0755");
    }
    async function setSchedulePaused(paused) {
        await installRunner();
        return sh(paused
            ? 'test -d "$1"; touch "$1/schedule-disabled"; chmod 0600 "$1/schedule-disabled"'
            : 'rm -f -- "$1/schedule-disabled"', [ETC]);
    }

    /* ---------- rclone install ---------- */

    function installApt() {
        return sh("apt-get update -q && apt-get install -y -q rclone", [], { environ: ["DEBIAN_FRONTEND=noninteractive"] });
    }
    /* Latest release from rclone.org, verified against the release's SHA256SUMS. */
    const LATEST_SCRIPT = `set -euo pipefail
case "$(dpkg --print-architecture 2>/dev/null || uname -m)" in
    amd64|x86_64) a=amd64;; arm64|aarch64) a=arm64;; armhf|armv7l) a=arm-v7;; i386|i686) a=386;;
    *) echo "Unsupported architecture" >&2; exit 1;;
esac
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
v=$(curl -fsSL --proto '=https' https://downloads.rclone.org/version.txt | awk '{print $2}')
[[ $v =~ ^v[0-9]+\\.[0-9]+\\.[0-9]+$ ]] || { echo "Could not read the latest rclone version" >&2; exit 1; }
z=rclone-$v-linux-$a.zip
cd "$d"
curl -fsSL --proto '=https' -o "$z" "https://downloads.rclone.org/$v/$z"
curl -fsSL --proto '=https' -o SHA256SUMS "https://downloads.rclone.org/$v/SHA256SUMS"
grep -E "^[0-9a-f]{64}  $z$" SHA256SUMS | sha256sum -c --quiet - || { echo "Checksum mismatch – download rejected" >&2; exit 1; }
python3 -I -m zipfile -e "$z" x
install -m 0755 "x/rclone-$v-linux-$a/rclone" /usr/local/bin/rclone
/usr/local/bin/rclone version | head -n1`;
    const installLatest = () => sh(LATEST_SCRIPT);

    /* Version checks and plugin updates run as the logged-in Cockpit user. */
    async function latestRclone() {
        const out = await sh("curl -fsSL --connect-timeout 10 --max-time 20 --proto '=https' https://downloads.rclone.org/version.txt", [], { admin: false });
        const m = /^rclone\s+v(\d+\.\d+\.\d+)\s*$/.exec(out.trim());
        if (!m) fail("Could not read the latest rclone version.");
        return m[1];
    }
    async function latestPlugin() {
        const out = await sh("curl -fsSL --connect-timeout 10 --max-time 20 --proto '=https' https://raw.githubusercontent.com/rzv1dk/cockpit-cloud-sync/main/VERSION", [], { admin: false });
        const v = out.trim();
        if (!/^\d+\.\d+\.\d+$/.test(v)) fail("Could not read the latest Cloud Sync version.");
        return v;
    }
    function compareVersions(a, b) {
        const parse = v => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v || "");
        const x = parse(a), y = parse(b);
        if (!x || !y) return null;
        for (let i = 1; i <= 3; i++) {
            if (Number(x[i]) !== Number(y[i])) return Number(x[i]) > Number(y[i]) ? 1 : -1;
        }
        return 0;
    }
    const UPDATE_PLUGIN_SCRIPT = `set -euo pipefail
dest="$HOME/.local/share/cockpit/cloud-sync"
backups="$HOME/.local/share/cockpit/cloud-sync-backups"
test -d "$dest" && test ! -L "$dest" || { echo "Cloud Sync user installation not found" >&2; exit 1; }
mkdir -p "$backups"
exec 9>"$backups/update.lock"
flock -n 9 || { echo "A Cloud Sync update is already running" >&2; exit 1; }
tmp=$(mktemp -d "$backups/.download.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
timeout 90 git -c credential.helper= clone --quiet --depth 1 --single-branch --branch main https://github.com/rzv1dk/cockpit-cloud-sync.git "$tmp/repo"
files=(app.js sync.js app.css index.html manifest.json README.md VERSION)
for f in "\${files[@]}"; do
    test -f "$tmp/repo/$f" && test ! -L "$tmp/repo/$f" || { echo "Missing or invalid update file: $f" >&2; exit 1; }
done
grep -Eq '^[0-9]+\\.[0-9]+\\.[0-9]+$' "$tmp/repo/VERSION" || { echo "Invalid plugin version" >&2; exit 1; }
backup=$(mktemp -d "$backups/backup.XXXXXXXX")
for f in "\${files[@]}"; do
    if [ -e "$dest/$f" ]; then cp -p -- "$dest/$f" "$backup/$f"; fi
    install -m 0644 -- "$tmp/repo/$f" "$tmp/$f"
done
for f in "\${files[@]}"; do mv -f -- "$tmp/$f" "$dest/$f"; done
printf 'Installed Cloud Sync %s; previous files saved to %s\\n' "$(cat "$dest/VERSION")" "$backup"`;
    const updatePlugin = () => sh(UPDATE_PLUGIN_SCRIPT, [], { admin: false });

    /* ---------- remotes (rclone.conf) ---------- */

    async function loadRemotes() {
        const out = await run(["rclone", "--config", CONF, "config", "dump"]);
        const data = JSON.parse(out.trim() || "{}");
        return data && typeof data === "object" ? data : {};
    }

    async function obscure(value) {
        const out = await run(["rclone", "obscure", "-"], { input: value + "\n" });
        const v = out.trim();
        if (!v || /\s/.test(v)) fail("rclone could not obscure the password.");
        return v;
    }

    function checkValue(k, v) {
        if (!KEY_RE.test(k)) fail(`Setting name "${k}" is not valid (use a–z, 0–9 and _).`);
        noBreaks(v, `Setting ${k}`);
        if (/^["'`]/.test(v)) fail(`Setting ${k} cannot start with a quote character.`);
        if (/\s[#;]/.test(v)) fail(`Setting ${k} cannot contain " #" or " ;".`);
    }

    function serialize(remotes) {
        let out = "";
        for (const [name, sec] of Object.entries(remotes)) {
            checkRemoteName(name);
            out += `[${name}]\n`;
            out += `type = ${sec.type}\n`;
            for (const [k, v] of Object.entries(sec)) {
                if (k === "type" || v === undefined || v === null || v === "") continue;
                out += `${k} = ${v}\n`;
            }
            out += "\n";
        }
        return out;
    }

    /* set: plain values to store; secrets: plain passwords to obscure; remove: keys to delete.
       Keys not mentioned keep their current value. The file is written whole, so secrets never
       appear on a command line. */
    async function saveRemote(name, type, { set = {}, secrets = {}, remove = [] }, isNew) {
        checkRemoteName(name);
        if (!/^[a-z0-9]{1,32}$/.test(type)) fail("Remote type is not valid.");
        const all = await loadRemotes();
        if (isNew && all[name]) fail(`A remote called "${name}" already exists.`);
        if (!isNew && !all[name]) fail(`Remote "${name}" no longer exists.`);
        const sec = isNew ? { type } : { ...all[name] };
        for (const k of remove) delete sec[k];
        for (const [k, v] of Object.entries(set)) {
            const val = String(v).trim();
            if (val === "") { delete sec[k]; continue }
            checkValue(k, val);
            sec[k] = val;
        }
        for (const [k, v] of Object.entries(secrets)) {
            if (!v) continue;
            noBreaks(v, "Password");
            checkValue(k, "x");
            sec[k] = await obscure(v);
        }
        sec.type = type;
        all[name] = sec;
        await writeFile(CONF, serialize(all), "0600");
    }

    async function deleteRemote(name) {
        const all = await loadRemotes();
        delete all[name];
        await writeFile(CONF, serialize(all), "0600");
    }

    const NET = ["--contimeout", "15s", "--timeout", "30s", "--low-level-retries", "2", "--retries", "1"];

    async function listDirs(loc) {
        const s = loc.remote ? `${loc.remote}:${remotePath(loc.path, "Path")}` : localPath(loc.path || "/", "Path");
        const out = await run(["timeout", "60", "rclone", "--config", CONF, "lsjson", s, "--dirs-only", "--max-depth", "1", ...NET]);
        return JSON.parse(out || "[]").filter(e => e.IsDir || e.IsBucket).map(e => e.Name).sort((a, b) => a.localeCompare(b));
    }
    const testRemote = name => listDirs({ remote: name, path: "" });
    async function mkdir(loc) {
        await run(["timeout", "60", "rclone", "--config", CONF, "mkdir", spec(loc), ...NET]);
    }
    async function about(name) {
        checkRemoteName(name);
        const out = await run(["timeout", "45", "rclone", "--config", CONF, "about", `${name}:`, "--json", ...NET]);
        return JSON.parse(out || "{}");
    }

    /* ---------- jobs ---------- */

    async function loadJobs() {
        const text = await readFile(JOBS);
        if (!text) return [];
        const data = JSON.parse(text);
        return Array.isArray(data.jobs) ? data.jobs : [];
    }

    const newId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

    /* ---- schedules → cron ---- */

    const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    function hm(t) {
        const m = /^(\d{1,2}):(\d\d)$/.exec(t || "");
        if (!m || +m[1] > 23 || +m[2] > 59) fail("Time must be HH:MM (24-hour).");
        return [+m[1], +m[2]];
    }
    function cronOf(s) {
        switch (s.type) {
            case "minutes": {
                const n = +s.every;
                if (![5, 10, 15, 20, 30].includes(n)) fail("Choose a valid minute interval.");
                return `*/${n} * * * *`;
            }
            case "hourly": {
                const n = +s.every, m = +s.minute;
                if (![1, 2, 3, 4, 6, 8, 12].includes(n) || !(m >= 0 && m <= 59)) fail("Choose a valid hourly schedule.");
                return `${m} ${n === 1 ? "*" : `*/${n}`} * * *`;
            }
            case "daily": { const [H, M] = hm(s.time); return `${M} ${H} * * *` }
            case "weekly": {
                const [H, M] = hm(s.time);
                const days = [...new Set(s.days || [])].map(Number).filter(d => d >= 0 && d <= 6).sort();
                if (!days.length) fail("Pick at least one day of the week.");
                return `${M} ${H} * * ${days.join(",")}`;
            }
            case "monthly": {
                const [H, M] = hm(s.time);
                const d = +s.day;
                if (!(d >= 1 && d <= 31)) fail("Day of month must be 1–31.");
                return `${M} ${H} ${d} * *`;
            }
            case "cron": {
                const e = (s.expr || "").trim().replace(/\s+/g, " ");
                parseCron(e);
                return e;
            }
        }
        fail("Unknown schedule type.");
    }
    function describe(s) {
        try {
            switch (s.type) {
                case "minutes": return `Every ${s.every} minutes`;
                case "hourly": return +s.every === 1 ? `Hourly at :${String(s.minute).padStart(2, "0")}` : `Every ${s.every} hours at :${String(s.minute).padStart(2, "0")}`;
                case "daily": return `Daily at ${s.time}`;
                case "weekly": return `${(s.days || []).slice().sort().map(d => DOW[d]).join(", ")} at ${s.time}`;
                case "monthly": return `Monthly on day ${s.day} at ${s.time}`;
                case "cron": return `Cron: ${s.expr}`;
            }
        } catch (_) { }
        return "Invalid schedule";
    }

    const MON_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const DOW_NAMES = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    function cronField(str, min, max, names, what) {
        const set = new Set();
        const val = x => {
            const n = names && names.indexOf(x.toLowerCase());
            const v = n >= 0 && names ? n + (min === 1 ? 1 : 0) : /^\d+$/.test(x) ? Number(x) : NaN;
            if (!(v >= min && v <= max)) fail(`Cron ${what}: "${x}" is out of range ${min}–${max}.`);
            return v;
        };
        for (const part of str.split(",")) {
            const [range, stepS, more] = part.split("/");
            if (more !== undefined || range === "") fail(`Cron ${what}: "${part}" is not valid.`);
            const step = stepS === undefined ? 1 : Number(stepS);
            if (!(step >= 1) || !Number.isInteger(step)) fail(`Cron ${what}: bad step in "${part}".`);
            let a = min, b = max;
            if (range !== "*") {
                const [x, y, z] = range.split("-");
                if (z !== undefined) fail(`Cron ${what}: "${part}" is not valid.`);
                a = val(x);
                b = y !== undefined ? val(y) : stepS !== undefined ? max : a;
                if (b < a) fail(`Cron ${what}: "${part}" runs backwards.`);
            }
            for (let i = a; i <= b; i += step) set.add(i);
        }
        return set;
    }
    function parseCron(expr) {
        const f = expr.trim().split(/\s+/);
        if (f.length !== 5) fail("A cron expression has 5 fields: minute hour day-of-month month day-of-week.");
        if (!f.every(x => /^[A-Za-z0-9*,\/-]+$/.test(x))) fail("Cron fields may only use digits, names, * , / and -.");
        const dow = cronField(f[4], 0, 7, DOW_NAMES, "day of week");
        if (dow.has(7)) { dow.delete(7); dow.add(0) }
        return {
            min: [...cronField(f[0], 0, 59, null, "minute")].sort((a, b) => a - b),
            hour: [...cronField(f[1], 0, 23, null, "hour")].sort((a, b) => a - b),
            dom: cronField(f[2], 1, 31, null, "day of month"),
            mon: cronField(f[3], 1, 12, MON_NAMES, "month"),
            dow,
            domAny: f[2].startsWith("*"), dowAny: f[4].startsWith("*"),
        };
    }
    /* Times are "wall seconds": the server's local clock expressed as if it were UTC. */
    function nextCron(expr, fromWall) {
        const c = parseCron(expr);
        const day0 = Math.floor(fromWall / 86400) * 86400;
        for (let d = 0; d < 800; d++) {
            const t = day0 + d * 86400, dt = new Date(t * 1000);
            if (!c.mon.has(dt.getUTCMonth() + 1)) continue;
            const domOk = c.dom.has(dt.getUTCDate()), dowOk = c.dow.has(dt.getUTCDay());
            const dayOk = c.domAny && c.dowAny ? true : c.domAny ? dowOk : c.dowAny ? domOk : domOk || dowOk;
            if (!dayOk) continue;
            for (const h of c.hour) for (const m of c.min) {
                const x = t + h * 3600 + m * 60;
                if (x > fromWall) return x;
            }
        }
        return null;
    }

    /* ---- job → rclone argv ---- */

    const METHODS = ["copy", "sync", "bisync", "move"];
    function jobArgs(j, remotes) {
        if (!ID_RE.test(j.id)) fail("Job id is not valid.");
        if (!METHODS.includes(j.method)) fail("Choose a backup method.");
        for (const [loc, what] of [[j.src, "Source"], [j.dst, "Destination"]])
            if (loc.remote && !remotes[loc.remote]) fail(`${what} remote "${loc.remote}" doesn't exist.`);
        const src = spec(j.src, "Source"), dst = spec(j.dst, "Destination");
        if (src === dst) fail("Source and destination are the same.");
        const inside = (a, b) => a === b || a.startsWith(b.endsWith(":") || b.endsWith("/") ? b : b + "/");
        if (inside(src, dst) || inside(dst, src)) fail("Source and destination can't be inside each other.");
        if (!j.dst.remote && SYSTEM_DIRS.includes(localPath(j.dst.path, "Destination")) && j.method !== "copy")
            fail("Refusing to sync into a system folder.");
        if (!j.src.remote && j.method === "move" && SYSTEM_DIRS.includes(localPath(j.src.path, "Source")))
            fail("Refusing to move files out of a system folder.");
        if (!j.dst.remote && localPath(j.dst.path, "Destination") === "/") fail("Destination can't be /.");

        const f = j.filters || {}, o = j.opts || {};
        const keep = Math.max(1, Math.min(500, Number(o.keepLogs) || 30));
        const a = [`# cloud-sync keep=${keep}`, j.method, src, dst];

        for (const p of lines(f.exclude)) { noBreaks(p, "Filter"); a.push(`--filter=- ${p}`) }
        if (f.skipHidden) a.push("--filter=- .*", "--filter=- .*/**");
        const inc = lines(f.include);
        for (const p of inc) a.push(`--filter=+ ${p}`);
        if (inc.length) a.push("--filter=- **");
        if (f.excludeIfPresent) {
            const n = f.excludeIfPresent.trim();
            if (!/^[A-Za-z0-9._-]{1,64}$/.test(n)) fail("“Skip folders containing” must be a plain file name.");
            a.push(`--exclude-if-present=${n}`);
        }
        if (f.minSize) { if (!SIZE_RE.test(f.minSize.trim())) fail("Minimum size looks wrong (e.g. 10M)."); a.push(`--min-size=${f.minSize.trim()}`) }
        if (f.maxSize) { if (!SIZE_RE.test(f.maxSize.trim())) fail("Maximum size looks wrong (e.g. 4G)."); a.push(`--max-size=${f.maxSize.trim()}`) }
        if (f.maxAge) { if (!AGE_RE.test(f.maxAge.trim())) fail("Maximum age looks wrong (e.g. 30d)."); a.push(`--max-age=${f.maxAge.trim()}`) }

        if (o.versioning && (j.method === "sync" || j.method === "copy")) {
            const base = versionsBase(j);
            a.push(`--backup-dir=${base}/{RUN_TS}`);
        }
        if (o.bwlimit) { if (!BW_RE.test(o.bwlimit.trim())) fail("Bandwidth limit looks wrong (e.g. 10M or 08:00,1M 19:00,off)."); a.push(`--bwlimit=${o.bwlimit.trim()}`) }
        const int = (v, lo, hi, what) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) fail(`${what} must be ${lo}–${hi}.`); return n };
        if (o.transfers) a.push(`--transfers=${int(o.transfers, 1, 64, "Parallel transfers")}`);
        if (o.checkers) a.push(`--checkers=${int(o.checkers, 1, 128, "Parallel checks")}`);
        if (o.checksum) a.push("--checksum");
        if (o.emptyDirs && j.method !== "bisync") a.push("--create-empty-src-dirs");
        if (o.deleteExcluded && j.method === "sync") a.push("--delete-excluded");
        if (o.maxDelete !== "" && o.maxDelete !== undefined && o.maxDelete !== null && (j.method === "sync" || j.method === "bisync"))
            a.push(`--max-delete=${int(o.maxDelete, 0, 10000000, "Delete safety limit")}`);
        if (o.fastList) a.push("--fast-list");
        if (o.dryRun) a.push("--dry-run");

        for (const l of lines(o.extra)) a.push(...extraFlag(l));
        for (const x of a) noBreaks(x, "Argument");
        return a;
    }
    function versionsBase(j) {
        const d = j.dst, custom = (j.opts?.versionsPath || "").trim();
        if (custom) return d.remote ? `${d.remote}:${remotePath(custom, "Versions folder")}` : localPath(custom, "Versions folder");
        return d.remote ? `${d.remote}:${remotePath(d.path, "Destination")}.versions` : `${localPath(d.path, "Destination")}.versions`;
    }
    function extraFlag(l) {
        const m = /^--([a-z0-9][a-z0-9-]*)(?:(=| +)(.*))?$/.exec(l);
        if (!m) fail(`Extra option "${l}" must look like --flag, --flag=value or --flag value.`);
        if (DENY_FLAGS.includes(m[1]) || m[1].startsWith("rc-")) fail(`--${m[1]} is managed by Cloud Sync and can't be set here.`);
        if (m[2] === undefined) return [`--${m[1]}`];
        return [`--${m[1]}=${m[3].trim()}`];
    }
    /* Shown to the user – shell-quoted for readability only, never executed. */
    function commandLine(j, remotes) {
        const q = s => /^[A-Za-z0-9_@%+=:,./{}-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
        const a = jobArgs(j, remotes).slice(1);
        return ["rclone", ...a].map(q).join(" ");
    }

    function cronFile(jobs) {
        let out = "# Managed by Cloud Sync (Cockpit). Changes here are overwritten.\n" +
            "SHELL=/bin/sh\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin\nMAILTO=\"\"\n\n";
        for (const j of jobs) {
            if (!j.enabled || !(j.schedules || []).length) continue;
            out += `# ${j.name.replace(/[^\x20-\x7e]/g, "?")}\n`;
            for (const s of j.schedules) out += `${cronOf(s)} root ${RUNNER} ${j.id} schedule\n`;
        }
        return out;
    }

    /* Write jobs.json, every job's argument file and the cron file. Validates everything first. */
    async function applyJobs(jobs, remotes) {
        remotes = remotes || await loadRemotes();
        const files = jobs.map(j => [j.id, jobArgs(j, remotes).join("\n") + "\n"]);
        const cron = cronFile(jobs);
        await writeFile(JOBS, JSON.stringify({ version: 1, jobs }, null, 2) + "\n", "0600");
        for (const [id, text] of files) await writeFile(`${JOBDIR}/${id}.args`, text, "0600");
        const existing = (await run(["ls", "-1", JOBDIR])).split("\n").filter(Boolean);
        const stale = existing.filter(f => /^[a-z0-9-]+\.args$/.test(f) && !jobs.some(j => `${j.id}.args` === f));
        if (stale.length) await run(["rm", "-f", "--", ...stale.map(f => `${JOBDIR}/${f}`)]);
        await writeFile(CRON, cron, "0644");
    }

    async function resetBisync(id) {
        if (!ID_RE.test(id)) fail("Job id is not valid.");
        await run(["rm", "-f", "--", `${LIB}/${id}.bisync-ready`]);
    }
    async function deleteJobData(id) {
        if (!ID_RE.test(id)) fail("Job id is not valid.");
        await run(["rm", "-rf", "--", `${LOGS}/${id}`, `${LIB}/${id}.bisync-ready`]);
    }

    /* ---------- running ---------- */

    function runNow(id, dry = false) {
        if (!ID_RE.test(id)) fail("Job id is not valid.");
        return run(["systemd-run", "--quiet", "--no-block", "--collect", `--unit=cloud-sync-${id}-${Date.now()}`,
            `--description=Cloud Sync job ${id}`, RUNNER, id, dry ? "dryrun" : "manual"]);
    }
    function stop(id) {
        if (!ID_RE.test(id)) fail("Job id is not valid.");
        return sh(`f=${RUN}/$1.pid; [ -r "$f" ] || exit 0; read -r pid _ < "$f"; [[ $pid =~ ^[0-9]+$ ]] || exit 0; touch ${RUN}/$1.stop; kill -TERM "$pid"`, [id]);
    }

    const STATUS_SCRIPT = `
echo "@@RUNNING"
for f in ${RUN}/*.pid; do
    [ -e "$f" ] || continue
    read -r pid start ts trigger < "$f" || continue
    id=$(basename "$f" .pid)
    [ -d "/proc/$pid" ] || continue
    stats=$(tac "${LOGS}/$id/$ts.log" 2>/dev/null | grep -a -m1 '"stats"' | tr -d '\\t\\r\\n')
    printf '%s\\t%s\\t%s\\t%s\\t%s\\t%s\\n' "$id" "$pid" "$start" "$ts" "$trigger" "$stats"
done
echo "@@HISTORY"
tail -n 1500 ${LIB}/history.tsv 2>/dev/null
exit 0`;

    function parseStats(s) {
        if (!s) return null;
        try { return JSON.parse(s).stats || null } catch (_) { return null }
    }

    async function loadStatus() {
        const out = await sh(STATUS_SCRIPT);
        const [, rest = ""] = out.split("@@RUNNING\n");
        const [runPart = "", histPart = ""] = rest.split("@@HISTORY\n");
        const running = {};
        for (const l of runPart.split("\n").filter(Boolean)) {
            const [id, pid, start, ts, trigger, stats] = l.split("\t");
            running[id] = { pid: +pid, start: +start, ts, trigger, stats: parseStats(stats) };
        }
        const history = histPart.split("\n").filter(Boolean).map(l => {
            const [id, start, end, status, rc, trigger, ts, stats] = l.split("\t");
            return { id, start: +start, end: +end, status, rc, trigger, ts, stats: parseStats(stats) };
        }).filter(r => ID_RE.test(r.id)).reverse();
        return { running, history };
    }

    async function readLog(id, ts, n = 1000) {
        if (!ID_RE.test(id) || !TS_RE.test(ts)) fail("Log name is not valid.");
        return run(["tail", "-n", String(n), "--", `${LOGS}/${id}/${ts}.log`]);
    }

    /* ---------- cron service ---------- */

    const cronService = action => run(["systemctl", action, "cron.service"]);

    return {
        PATHS: { ETC, CONF, JOBS, JOBDIR, LIB, LOGS, RUN, RUNNER, CRON },
        DOW, METHODS,
        loadEnv, setup, installRunner, setSchedulePaused, installApt, installLatest, cronService,
        PLUGIN_VERSION, latestRclone, latestPlugin, compareVersions, updatePlugin,
        loadRemotes, saveRemote, deleteRemote, listDirs, testRemote, mkdir, about,
        loadJobs, applyJobs, newId, jobArgs, commandLine, versionsBase, resetBisync, deleteJobData,
        cronOf, describe, nextCron, parseCron, spec,
        runNow, stop, loadStatus, readLog,
    };
})();
