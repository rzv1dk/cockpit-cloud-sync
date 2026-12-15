#!/usr/bin/python3
"""Browser test: every Cloud Sync page is opened in headless Chrome with the real
app.js and sync.js. Only the functions that talk to the server are replaced with
sample data, and any script error fails the test. Needs: pip install playwright,
and Google Chrome (preinstalled on GitHub's Ubuntu runners)."""
import os
import functools
import http.server
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

PREFIX = "cloud"

def shots(page, name, ready="h1"):
    """With UI_SHOTS set to a folder: screenshots at two widths, light and dark, for reviewing layout."""
    folder = os.environ.get("UI_SHOTS")
    if not folder:
        return
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        page.reload()
        page.wait_for_selector(ready, timeout=10000)
        page.wait_for_timeout(600)
        for width in (1280, 1700):
            page.set_viewport_size({"width": width, "height": 900})
            tall = page.evaluate("Math.max(900, ...[...document.querySelectorAll('*')].map(e => e.scrollHeight))")
            page.set_viewport_size({"width": width, "height": min(int(tall) + 40, 6000)})
            page.wait_for_timeout(200)
            page.screenshot(path=f"{folder}/{PREFIX}-{name}-{scheme}-{width}.png", full_page=True)
    page.emulate_media(color_scheme="light")
    page.set_viewport_size({"width": 1280, "height": 900})

repo = Path(__file__).resolve().parents[2]
FIXTURES = r"""
;(() => {
    const now = Math.floor(Date.now() / 1000);
    const job = (id, name, method, src, dst, extra = {}) => ({
        id, name, enabled: true, method, src, dst, schedules: [{ type: "daily", time: "02:00" }],
        filters: { exclude: "", include: "", skipHidden: false, excludeIfPresent: "", minSize: "", maxSize: "", maxAge: "" },
        opts: { versioning: false, versionsPath: "", bwlimit: "", transfers: "", checkers: "", checksum: false,
                emptyDirs: true, deleteExcluded: false, maxDelete: "", fastList: false, dryRun: false, keepLogs: 30, extra: "" },
        ...extra });
    const jobs = [
        job("photos-b2", "Photos to B2", "copy", { remote: "", path: "/srv/photos" }, { remote: "b2", path: "bucket/photos" }),
        job("docs-sync", "Documents two-way", "bisync", { remote: "", path: "/srv/docs" }, { remote: "nas", path: "docs" }),
        job("restore", "Restore archive", "copy", { remote: "b2", path: "bucket/archive" }, { remote: "", path: "/srv/restore" },
            { enabled: false, schedules: [] }),
    ];
    const stats = { bytes: 1048576, totalBytes: 4194304, transfers: 3, totalTransfers: 9, speed: 524288, errors: 0, eta: 6 };
    Object.assign(CS, {
        changes: async () => ({ entries: [{ at: now - 3600, title: "Cloud Sync: added Photos to B2", user: "tester", ref: "20261215T100000Z-0a1b2c3d" }] }),
        change: async () => ({ text: "added Photos to B2\nBy: tester\n" }),
        loadEnv: async () => ({ rclone: "v1.68.2", rclonePath: "/usr/bin/rclone", runner: 5, runnerWanted: 5, timers: ["cockpit-cloud-sync-job-photos-b2.timer", "cockpit-cloud-sync-job-docs-sync.timer"], notify: true,
            setup: true, schedulePaused: false, cron: "active", cronEnabled: "enabled", tzOffset: 0, tzName: "UTC",
            clockSkew: 0, host: "nas" }),
        loadRemotes: async () => ({ b2: { type: "b2", account: "0123" }, nas: { type: "sftp", host: "192.0.2.5", user: "backup" } }),
        loadJobs: async () => JSON.parse(JSON.stringify(jobs)),
        loadStatus: async () => ({
            running: { "photos-b2": { pid: 4242, start: now - 90, ts: "20261213-010000", trigger: "manual", stats } },
            history: [
                { id: "photos-b2", start: now - 86400, end: now - 86000, status: "ok", rc: "0", trigger: "schedule",
                  ts: "20261212-020000", stats, logAvailable: true },
                { id: "docs-sync", start: now - 7200, end: now - 7100, status: "failed", rc: "7", trigger: "manual",
                  ts: "20261213-000000", stats: null, logAvailable: true },
                { id: "restore", start: now - 300000, end: now - 299000, status: "skipped", rc: "", trigger: "schedule",
                  ts: "", stats: null, logAvailable: false },
            ] }),
        readLog: async () => '{"level":"info","msg":"Copied (new)","object":"a.jpg"}\n{"level":"error","msg":"failed to copy b.jpg"}\n',
        latestRclone: async () => "1.69.0",
        listDirs: async () => ["archive", "photos"],
        testRemote: async () => ["archive", "photos"],
        about: async () => ({ total: 1e12, used: 4e11, free: 6e11 }),
    });
})();
"""
PAGES = {"overview": "Overview", "jobs": "Backup & Sync", "remotes": "Remotes", "logs": "Logs", "settings": "Settings"}

with tempfile.TemporaryDirectory() as folder:
    web = Path(folder)
    (web / "base1").mkdir()
    (web / "base1/cockpit.js").write_text((repo / "tests/ui/cockpit-stub.js").read_text())
    (web / "cloud-sync").symlink_to(repo)
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def end_headers(self):
            # Cockpit's policy: styles and scripts only from files, never added inline (eval is allowed only for the test's own checks).
            self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-eval'; connect-src 'self' ws: wss:; form-action 'self'; base-uri 'self'; object-src 'none'; font-src 'self' data:; img-src 'self' data:")
            super().end_headers()
    handler = functools.partial(Quiet, directory=str(web))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}/cloud-sync/index.html"
    with sync_playwright() as p:
        browser = (p.webkit.launch() if os.environ.get("UI_BROWSER") == "webkit" else p.chromium.launch(channel="chrome", args=["--no-sandbox"]))
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        errors = []
        # GitHub's answers for the version check, and the installer's output for Update now.
        page.add_init_script("""window.ranCommands = []; window.kitTestConfirm = q => { (window.confirmed = window.confirmed || []).push(q.title); return true; };
window.stubSpawn = argv => {
            window.ranCommands.push(argv);
            if (argv[0] === "curl") return argv[argv.length - 1].includes("api.github.com") ? JSON.stringify({tag_name: "v1.0.0"}) : "9.9.9\\n";
            if (argv[0] === "/usr/local/sbin/cockpit-plugins-update") return "== cloud-sync\\n  installing 9.9.9\\n";
            return "";
        };""")
        page.on("pageerror", lambda e: errors.append(f"{page.url}: {e}"))
        page.on("console", lambda m: errors.append(f"{page.url}: {m.text}") if m.type == "error" else None)
        page.route("**/cloud-sync/sync.js", lambda route: route.fulfill(
            content_type="text/javascript", body=(repo / "sync.js").read_text() + FIXTURES))
        loads = iter(range(1000))
        open_page = lambda name: page.goto(f"{base}?load={next(loads)}#/{name}")  # noqa: E731  (a fresh load each time)
        for name, heading in PAGES.items():
            open_page(name)
            page.wait_for_selector(f"h1:has-text('{heading}')", timeout=10000)
            page.wait_for_timeout(300)
            shots(page, name)
        # The Overview's version check, and its one-click update.
        open_page("overview")
        page.wait_for_selector(".pu >> text=Update available: v9.9.9 (main branch)", timeout=10000)
        page.evaluate("delete window.kitTestConfirm")  # the real dialog, once
        page.click(".pu button:text-is('Update now')")
        page.click(".ck-dialog button.ck-ok")
        page.wait_for_selector(".pu >> text=Finished: reload Cockpit to load the new version", timeout=10000)
        assert ["/usr/local/sbin/cockpit-plugins-update", "--user", "tester", "--only", "cloud-sync"] in page.evaluate("window.ranCommands")
        page.evaluate("sessionStorage.clear()")
        # The busiest views: the job editor, a log, and adding a remote.
        open_page("jobs")
        page.get_by_role("button", name="Create job").first.click()
        page.wait_for_selector(".modal", timeout=5000)
        open_page("logs")
        page.get_by_role("button", name="View").first.click()
        page.wait_for_selector("text=failed to copy", timeout=5000)
        open_page("remotes")
        page.get_by_role("button", name="Add remote").first.click()
        page.wait_for_selector(".modal", timeout=5000)
        # Logs: change records, with their details.
        open_page("logs")
        page.wait_for_selector(".panel:has-text('Changes in the last 30 days') >> text=added Photos to B2", timeout=10000)
        page.locator(".panel:has-text('Changes in the last 30 days') button:has-text('Details')").click()
        page.wait_for_selector("pre.change-log:has-text('By: tester')", timeout=5000)
        page.keyboard.press("Escape")
        open_page("settings")
        page.get_by_role("button", name="Refresh versions").first.click()
        page.wait_for_selector("text=Update available: 1.69.0", timeout=5000)
        # Limited access: only the lock screen.
        locked = browser.new_page(viewport={"width": 1280, "height": 900})
        locked.add_init_script("window.limitedAccess = true;")
        locked.goto(f"{base}?load=locked#/overview")
        locked.wait_for_selector("h1:text-is('Administrative access needed')", timeout=10000)
        assert locked.locator(".sidebar").count() == 0
        locked.close()
        browser.close()
    server.shutdown()
    assert not errors, "\n".join(errors)
print("Overview (with the version check and update), Backup & Sync, Remotes, Logs (runs and changes) and Settings rendered; job editor, log viewer and remote editor opened without errors.")
