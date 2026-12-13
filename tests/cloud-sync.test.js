"use strict";
/* Simulated tests: no real rclone, cron, network or Cockpit session is used. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const root = path.join(__dirname, "..");
const calls = [];
const cockpit = {
    spawn(argv) {
        calls.push(argv);
        const p = Promise.resolve("");
        p.input = () => p;
        return p;
    },
    file() { return { read: () => Promise.resolve(null), replace: () => Promise.resolve(), close() {} } },
};
const ctx = vm.createContext({ cockpit, console, setTimeout, clearTimeout });
vm.runInContext(fs.readFileSync(path.join(root, "sync.js"), "utf8") + "\nthis.CS = CS;", ctx);
const CS = ctx.CS;

/* Versions agree across files. */
const version = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.strictEqual(CS.PLUGIN_VERSION, version);
assert.strictEqual(CS.compareVersions("1.1.5", "1.2.0"), -1);
assert.strictEqual(CS.compareVersions("1.2.0-local", "1.2.0"), 0);
assert.strictEqual(CS.compareVersions("v2.0.0", "1.9.9"), 1);
assert.strictEqual(CS.compareVersions("main", "1.0.0"), null);

/* The source tree must not ship site-specific details. */
const shipped = ["app.js", "sync.js", "README.md", "index.html", "manifest.json"]
    .map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
for (const pattern of [/ACDT/, /\bmain\/VERSION\b/, /--branch main/, /raw\.githubusercontent/])
    assert.doesNotMatch(shipped, pattern);

(async () => {
    /* The updater refuses to run without a version from a release check. */
    assert.throws(() => CS.updatePlugin(""), /Check for updates/);
    assert.throws(() => CS.updatePlugin("main"), /Check for updates/);

    calls.length = 0;
    await CS.updatePlugin("9.9.9");
    const [shell, flag, script, name, repo, tag] = calls[0];
    assert.deepStrictEqual([shell, flag, name, repo, tag], ["bash", "-c", "cloud-sync", CS.REPO, "v9.9.9"]);

    calls.length = 0;
    await CS.latestPlugin().catch(() => {});
    const latestScript = calls[0][2];

    if (process.platform !== "linux") { console.log("Updater shell tests skipped (Linux only)."); return }

    /* End-to-end updater runs against a fake curl and cockpit-bridge. */
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-sync-test-"));
    fs.chmodSync(base, 0o755);
    const home = path.join(base, "home"), bin = path.join(base, "bin"), fixtures = path.join(base, "fixtures");
    for (const d of [home, bin, fixtures]) fs.mkdirSync(d, { recursive: true });
    const dest = path.join(home, ".local/share/cockpit/cloud-sync");
    fs.mkdirSync(dest, { recursive: true });
    fs.writeFileSync(path.join(bin, "cockpit-bridge"),
        `#!/bin/sh\nprintf 'cloud-sync    Cloud Sync    %s\\n' "${dest}"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, "curl"), `#!/bin/sh
out= url=
while [ $# -gt 0 ]; do
  case "$1" in -o) out=$2; shift;; https://*) url=$1;; esac; shift
done
file="${fixtures}/$(basename "$url")"
[ -f "$file" ] || exit 22
if [ -n "$out" ]; then cp "$file" "$out"; else cat "$file"; fi
`, { mode: 0o755 });

    const files = ["app.js", "sync.js", "app.css", "index.html", "manifest.json", "README.md", "VERSION", "LICENSE", "cloud-sync-run"];
    function release(tagName, { extra, tamper, versionText } = {}) {
        const stage = fs.mkdtempSync(path.join(base, "stage-"));
        fs.mkdirSync(path.join(stage, "cockpit-cloud-sync"));
        for (const f of files) fs.writeFileSync(path.join(stage, "cockpit-cloud-sync", f), f === "VERSION" ? `${versionText || tagName.slice(1)}\n` : `new ${f}\n`);
        if (extra) fs.writeFileSync(path.join(stage, "cockpit-cloud-sync", extra), "unexpected\n");
        const asset = `cockpit-cloud-sync-${tagName}.tar.gz`;
        const r = spawnSync("tar", ["-C", stage, "-czf", path.join(fixtures, asset), "cockpit-cloud-sync"]);
        assert.strictEqual(r.status, 0, String(r.stderr));
        const sum = crypto.createHash("sha256").update(fs.readFileSync(path.join(fixtures, asset))).digest("hex");
        fs.writeFileSync(path.join(fixtures, "SHA256SUMS"), `${tamper ? "0".repeat(64) : sum}  ${asset}\n`);
        fs.writeFileSync(path.join(fixtures, "latest"), JSON.stringify({ tag_name: tagName }));
    }
    function reset() {
        for (const f of files) fs.writeFileSync(path.join(dest, f), f === "VERSION" ? "1.1.5\n" : `old ${f}\n`);
    }
    const asUser = process.getuid() === 0 ? ["setpriv", "--reuid=65534", "--regid=65534", "--clear-groups", "--"] : [];
    if (asUser.length) spawnSync("chown", ["-R", "65534:65534", base]);
    function bash(body, ...args) {
        const argv = [...asUser, "bash", "-c", body, "cloud-sync", ...args];
        return spawnSync(argv[0], argv.slice(1), { encoding: "utf8",
            env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, LC_ALL: "C" } });
    }
    function update(tagName) {
        const r = bash(script, CS.REPO, tagName);
        return { ok: r.status === 0, text: r.stdout + r.stderr };
    }
    const own = () => { if (asUser.length) spawnSync("chown", ["-R", "65534:65534", base]) };

    release("v1.2.0"); own();
    const latest = bash(latestScript, CS.REPO);
    assert.strictEqual(latest.status, 0, latest.stderr);
    assert.strictEqual(latest.stdout.trim(), "1.2.0");

    reset(); own();
    let r = update("v1.2.0");
    assert(r.ok, r.text);
    assert.strictEqual(fs.readFileSync(path.join(dest, "app.js"), "utf8"), "new app.js\n");
    assert.match(r.text, /previous files saved/);
    const backups = path.join(home, ".local/share/cockpit/cloud-sync-backups");
    const backup = fs.readdirSync(backups).find(n => n.startsWith("backup."));
    assert.strictEqual(fs.readFileSync(path.join(backups, backup, "app.js"), "utf8"), "old app.js\n");

    for (const [label, opts, message] of [
        ["tampered checksum", { tamper: true }, /Checksum mismatch/],
        ["unexpected file", { extra: "evil.sh" }, /Unexpected release archive entry/],
        ["version mismatch", { versionText: "1.3.0" }, /does not match its tag/],
    ]) {
        reset(); release("v1.2.0", opts); own();
        r = update("v1.2.0");
        assert(!r.ok, `${label} was accepted`);
        assert.match(r.text, message, label);
        assert.strictEqual(fs.readFileSync(path.join(dest, "app.js"), "utf8"), "old app.js\n", `${label} changed files`);
    }

    reset(); fs.writeFileSync(path.join(dest, "VERSION"), "2.0.0\n"); release("v1.2.0"); own();
    r = update("v1.2.0");
    assert(!r.ok && /older or unrecognised/.test(r.text), "downgrade was accepted");

    r = update("main");
    assert(!r.ok && /Invalid release tag/.test(r.text));

    fs.rmSync(base, { recursive: true, force: true });
    console.log("Version, updater checksum, archive layout, downgrade and tag validation tests passed.");
})().catch(e => { console.error(e); process.exit(1) });
