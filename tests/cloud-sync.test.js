"use strict";
/* Simulated tests: no real rclone, cron, network or Cockpit session is used. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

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

/* Cloud Sync has no updater of its own: Settings → Plugins installs, updates and removes it. */
assert.strictEqual(CS.updatePlugin, undefined);
assert.strictEqual(CS.latestPlugin, undefined);
console.log("Version and shipped-content tests passed.");
