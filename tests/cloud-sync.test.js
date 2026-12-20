"use strict";
/* Simulated tests: no real rclone, cron, network or Cockpit session is used. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const calls = [], inputs = [];
const cockpit = {
    spawn(argv) {
        calls.push(argv);
        const p = Promise.resolve(argv[1] === "remotes" ? '{"b2":{"type":"b2","key":"(hidden)"}}' : argv[1] === "delete-remote" ? '{"deleted":true}' : "");
        p.input = data => { inputs.push(data); return p };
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

/* Cloud Sync has no updater of its own: Updates → Plugins installs, updates and removes it. */
assert.strictEqual(CS.updatePlugin, undefined);
assert.strictEqual(CS.latestPlugin, undefined);

(async () => {
    /* Remotes go through the root helper: stored secrets never come back, new ones go on standard input only. */
    const RUNNER = CS.PATHS.RUNNER, plain = v => JSON.parse(JSON.stringify(v));
    assert.deepStrictEqual(plain(await CS.loadRemotes()), { b2: { type: "b2", key: "(hidden)" } });
    assert.deepStrictEqual(plain(calls.at(-1)), [RUNNER, "remotes"]);
    await CS.saveRemote("b2", "b2", { set: { account: "123" }, secrets: { key: "s3cret-value" }, remove: [] }, false);
    assert.deepStrictEqual(plain(calls.at(-1)), [RUNNER, "save-remote"]);
    assert.ok(calls.every(argv => !argv.join(" ").includes("s3cret-value")), "a password must never be an argument");
    assert.deepStrictEqual(JSON.parse(inputs.at(-1)), { name: "b2", type: "b2", isNew: false, set: { account: "123" }, secrets: { key: "s3cret-value" }, remove: [] });
    await assert.rejects(CS.saveRemote("b2", "b2", { set: { region: "x\n[evil]" } }, false));
    await assert.rejects(CS.saveRemote("-b2", "b2", {}, true));
    await CS.deleteRemote("b2");
    assert.deepStrictEqual(plain(calls.at(-1)), [RUNNER, "delete-remote", "b2"]);
    await assert.rejects(CS.listDirs({ remote: "--config=/tmp/x", path: "" }));

    /* Extra options that would run a program, write anywhere or reach another remote are refused. */
    const remotes = { b2: { type: "b2" } };
    const job = extra => ({ id: "j1", method: "sync", src: { remote: "", path: "/srv/data" }, dst: { remote: "b2", path: "bucket" },
        filters: {}, opts: { extra } });
    for (const extra of ["--metadata-mapper /bin/sh", "--sftp-ssh=sh -c id", "--webdav-bearer-token-command=id", "--password-command=id",
        "--config=/tmp/x", "--rc", "--rc-addr=:5572", "--cpuprofile=/etc/x", "--crypt-remote=:local:/", "--union-upstreams=:local:/",
        "--backup-dir=:sftp,ssh='id':x", "--compare-dest b2,ssh=id:x", "--copy-dest=relative", "--backup-dir"])
        assert.throws(() => CS.jobArgs(job(extra), remotes), new RegExp(extra.split(/[= ]/)[0].slice(2)), extra);
    const ok = CS.jobArgs(job("--backup-dir=b2:old\n--compare-dest /srv/before\n--fast-list\n--bwlimit 08:00,1M"), remotes);
    assert.deepStrictEqual(plain(ok.slice(4)), ["--backup-dir=b2:old", "--compare-dest=/srv/before", "--fast-list", "--bwlimit=08:00,1M"]);
    console.log("Version, shipped-content, remotes and job option tests passed.");
})().catch(e => { console.error(e); process.exit(1) });
