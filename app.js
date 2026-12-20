/* Cloud Sync – UI. Plain DOM; user data only ever goes into text nodes. */
"use strict";

/* ---------------- tiny DOM helpers ---------------- */

function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = v;
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
        else if (k === "value") el.value = v;
        else if (k === "checked" || k === "disabled" || k === "readOnly") el[k] = !!v;
        else if (k === "style") el.style.cssText = v;  // CSSOM, which Cockpit's security policy allows; a style attribute is blocked
        else el.setAttribute(k, v === true ? "" : v);
    }
    add(el, kids);
    return el;
}
function add(el, kids) {
    for (const k of kids.flat(Infinity)) {
        if (k === null || k === undefined || k === false) continue;
        el.append(k instanceof Node ? k : document.createTextNode(String(k)));
    }
}

const CLOUD = "M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z";
const ICONS = {
    logo: `<path d="${CLOUD}"/><path d="M9.8 13.6l2.2-2.2 2.2 2.2M12 11.4v4.4"/>`,
    cloud: `<path d="${CLOUD}"/>`,
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    sync: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3"/><path d="M18 3v4h-4M6 21v-4h4"/>',
    log: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10.5v5M9.5 13h5"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    swap: '<path d="M4 9h15M15 5l4 4-4 4M20 15H5M9 11l-4 4 4 4"/>',
    upload: '<path d="M12 15V4M7 9l5-5 5 5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    test: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M7.5 15h9"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
};
function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "ic");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = ICONS[name]; // constant strings only
    return s;
}
const btn = (label, onclick, { kind = "", ic, disabled, title } = {}) =>
    h("button", { class: `btn ${kind}`, onclick, disabled, title, type: "button" }, ic && icon(ic), label);
const iconBtn = (ic, title, onclick, kind = "", disabled) =>
    h("button", { class: `btn iconbtn ${kind}`, title, "aria-label": title, onclick, disabled, type: "button" }, icon(ic));
const badge = (text, kind = "", title) => h("span", { class: `badge ${kind}`, title }, text);

function field(label, ...ctl) {
    return [h("label", { class: "lbl" }, label), h("div", { class: "ctl" }, ...ctl)];
}
const helpText = (...t) => h("div", { class: "help" }, ...t);
function textIn(obj, key, attrs = {}) {
    const { onedit, ...rest } = attrs;
    return h("input", { type: "text", value: obj[key] ?? "", oninput: e => { obj[key] = e.target.value; onedit?.(e) }, ...rest });
}
function numIn(obj, key, attrs = {}) {
    return h("input", { type: "number", value: obj[key] ?? "", oninput: e => { obj[key] = e.target.value }, ...attrs });
}
function areaIn(obj, key, attrs = {}) {
    return h("textarea", { rows: 4, value: obj[key] ?? "", spellcheck: "false", oninput: e => { obj[key] = e.target.value }, ...attrs });
}
function checkIn(obj, key, label, onchange, disabled) {
    return h("label", { class: "check" },
        h("input", { type: "checkbox", checked: obj[key], disabled, onchange: e => { obj[key] = e.target.checked; onchange?.() } }), label);
}
function selectIn(obj, key, options, onchange) {
    return h("select", { onchange: e => { obj[key] = e.target.value; onchange?.() } },
        options.map(([v, l]) => h("option", { value: v, selected: String(obj[key]) === String(v) ? "" : null }, l)));
}
function switchIn(checked, onchange, disabled, label) {
    return h("label", { class: "switch", title: label },
        h("input", { type: "checkbox", checked, disabled, "aria-label": label, onchange: e => onchange(e.target.checked) }), h("span"));
}

const toast = (msg, bad = false) => Kit.toast(msg, bad);

/* ---------------- modal ---------------- */

function openModal({ title, size = "", tabs, render, saveLabel = "Save", kind = "primary", onSave, actions, onClose }) {
    let tab = tabs ? tabs[0].id : null;
    const err = h("div", { class: "err", role: "alert" });
    const body = h("div", { class: "modal-body" });
    const tabbar = tabs ? h("div", { class: "tabs", role: "tablist" }) : null;
    const saveBtn = saveLabel ? h("button", { class: `btn ${kind}`, type: "button", onclick: save }, saveLabel) : null;
    const extra = h("span", { class: "row" });
    const esc = e => { if (e.key === "Escape" && !document.querySelector(".overlay.top-" + depth + " ~ .overlay")) close() };
    const depth = document.querySelectorAll(".overlay").length;
    const ov = h("div", { class: `overlay top-${depth}` },
        h("div", { class: `modal ${size}`, role: "dialog", "aria-label": title },
            h("div", { class: "modal-head" }, title, h("span", { class: "spacer" }), iconBtn("close", "Close", () => close())),
            tabbar, body,
            h("div", { class: "modal-foot" }, err, extra, btn(saveLabel ? "Cancel" : "Close", () => close()), saveBtn)));
    let closed = false;
    function close() { if (closed) return; closed = true; ov.remove(); document.removeEventListener("keydown", esc); onClose?.() }
    const ctl = { close, draw, setError: m => { err.textContent = m || "" }, get closed() { return closed }, setTab: id => { tab = id; draw() } };
    function draw() {
        if (closed) return;
        if (tabbar) tabbar.replaceChildren(...tabs.filter(t => !t.hidden?.()).map(t =>
            h("button", { class: t.id === tab ? "on" : "", type: "button", onclick: () => { tab = t.id; draw() } }, t.label)));
        const scroll = body.scrollTop;
        const content = tabs ? tabs.find(t => t.id === tab).render(draw, ctl) : render(draw, ctl);
        body.replaceChildren(...[content].flat(Infinity).filter(x => x !== null && x !== undefined && x !== false));
        body.scrollTop = scroll;
        if (actions) extra.replaceChildren(...actions(ctl));
    }
    async function save() {
        err.textContent = "";
        saveBtn.disabled = true;
        try { await onSave(ctl); close() } catch (e) { err.textContent = e.message; console.error(e) } finally { saveBtn.disabled = false }
    }
    document.body.append(ov);
    document.addEventListener("keydown", esc);
    draw();
    ov.querySelector(".modal-body input:not([readonly]):not([type=checkbox]):not([type=radio]), .modal-body select")?.focus();
    return ctl;
}

function confirmModal(title, message, label, action, extra) {
    openModal({ title, size: "small", saveLabel: label, kind: "danger solid", render: () => [h("p", {}, message), extra || null], onSave: action });
}

/* ---------------- state ---------------- */

const S = {
    page: "overview", self: null, admin: null,
    env: null, remotes: null, jobs: null, status: null, err: {},
    sel: { jobs: new Set() }, q: { jobs: "", remotes: "" },
    logf: { job: "", result: "" },
    tests: {}, // remote -> { state: "pending"|"ok"|"bad", msg }
    versions: { rclone: null, rcloneError: "" },
    busy: {},
};

let runnerChecked = false;
async function load(...what) {
    if (!what.length) what = ["env", "remotes", "jobs", "status"];
    if (what.includes("env")) {
        try { S.env = await CS.loadEnv(S.admin === true); delete S.err.env } catch (e) { S.err.env = e.message }
    }
    if (S.admin && S.env?.setup && !runnerChecked) {
        runnerChecked = true;
        if (S.env.runner !== S.env.runnerWanted) {
            try { await CS.installRunner(); S.env.runner = S.env.runnerWanted; toast("Job runner updated") }
            catch (e) { toast(`Couldn't update the job runner: ${e.message}`, true) }
        }
    }
    const fns = { remotes: CS.loadRemotes, jobs: CS.loadJobs, status: CS.loadStatus };
    await Promise.all(what.filter(k => fns[k]).map(async k => {
        if (!S.admin || !S.env?.setup || (k === "remotes" && !S.env.rclone)) { S[k] = null; delete S.err[k]; return }
        try { S[k] = await fns[k](); delete S.err[k] } catch (e) { S.err[k] = e.message }
    }));
    render();
    schedulePoll();
}

async function act(key, fn, ok, ...reload) {
    S.busy[key] = true; render();
    try { const r = await fn(); if (ok) toast(typeof ok === "function" ? ok(r) : ok) } catch (e) { toast(e.message, true) }
    delete S.busy[key];
    await load(...reload);
}

let pollTimer = null;
function schedulePoll() {
    clearTimeout(pollTimer);
    if (!S.admin || !S.env?.setup) return;
    const running = S.status && Object.keys(S.status.running).length > 0;
    pollTimer = setTimeout(() => { if (document.hidden) schedulePoll(); else load("status") }, running ? 3000 : 20000);
}

/* ---------------- formatting ---------------- */

const offset = () => S.env?.tzOffset ?? -new Date().getTimezoneOffset();
const nowSec = () => Math.round(Date.now() / 1000) + (S.env?.clockSkew || 0);
const toWall = s => s + offset() * 60;
const pad = n => String(n).padStart(2, "0");
function fmtWall(w, { date = true } = {}) {
    const d = new Date(w * 1000);
    const day = Math.floor(w / 86400) - Math.floor(toWall(nowSec()) / 86400);
    const t = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
    if (!date) return t;
    if (day === 0) return `Today ${t}`;
    if (day === 1) return `Tomorrow ${t}`;
    if (day === -1) return `Yesterday ${t}`;
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${t}`;
}
const fmtTime = s => s ? fmtWall(toWall(s)) : "—";
function fmtDur(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "—";
    sec = Math.round(sec);
    if (sec < 60) return `${sec}s`;
    if (sec < 3600) return `${Math.floor(sec / 60)}m ${pad(sec % 60)}s`;
    return `${Math.floor(sec / 3600)}h ${pad(Math.floor(sec % 3600 / 60))}m`;
}
function fmtBytes(b) {
    if (!Number.isFinite(b)) return "—";
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let i = 0;
    while (b >= 1024 && i < units.length - 1) { b /= 1024; i++ }
    return `${i === 0 || b >= 100 ? Math.round(b) : b.toFixed(1)} ${units[i]}`;
}
function tzLabel() {
    const o = offset(), a = Math.abs(o);
    return `${S.env?.tzName ? S.env.tzName + ", " : ""}UTC${o < 0 ? "−" : "+"}${Math.floor(a / 60)}${a % 60 ? ":" + pad(a % 60) : ""}`;
}

function nextRunWall(j) {
    if (!j.enabled) return null;
    let best = null;
    for (const s of j.schedules || []) {
        try { const t = CS.nextCron(CS.cronOf(s), toWall(nowSec())); if (t && (!best || t < best)) best = t } catch (_) { }
    }
    return best;
}

function locText(loc) {
    if (!loc) return "—";
    return loc.remote ? `${loc.remote}:${loc.path ? "/" + loc.path.replace(/^\/+/, "") : "/"}` : (loc.path || "/");
}
function locView(loc) {
    return h("span", { class: "loc", title: locText(loc) }, icon(loc.remote ? "cloud" : "server"), h("span", { class: "mono" }, locText(loc)));
}

const METHOD = {
    copy: { label: "Backup", desc: "Copy new and changed files. Nothing is ever deleted at the destination.", ic: "upload", kind: "info" },
    sync: { label: "Mirror", desc: "Make the destination identical to the source. Files deleted at the source are deleted at the destination too.", ic: "arrow", kind: "warn" },
    bisync: { label: "Two-way sync", desc: "Copy changes in both directions. The first run compares everything and may take longer.", ic: "swap", kind: "info" },
    move: { label: "Move", desc: "Transfer files, then delete them from the source.", ic: "download", kind: "warn" },
};
function methodLabel(j) {
    if (j.method === "copy" && j.src?.remote && !j.dst?.remote) return "Restore";
    return METHOD[j.method]?.label || j.method;
}

function lastRun(id) { return S.status?.history.find(r => r.id === id) }
function resultBadge(r) {
    if (!r) return badge("Never run");
    if (r.status === "ok") return r.trigger === "dryrun" ? badge("Test run OK", "info") : badge("Succeeded", "ok");
    if (r.status === "failed") return badge(`Failed${r.rc ? ` (code ${r.rc})` : ""}`, "bad");
    if (r.status === "stopped") return badge("Stopped", "warn");
    if (r.status === "skipped") return badge("Skipped", "", "The previous run was still going");
    return badge(r.status);
}
function statsText(st) {
    if (!st) return "";
    const parts = [];
    if (st.transfers) parts.push(`${st.transfers} file${st.transfers === 1 ? "" : "s"} · ${fmtBytes(st.bytes)}`);
    else parts.push(st.checks ? `No changes · ${st.checks} checked` : "Nothing transferred");
    if (st.deletes) parts.push(`${st.deletes} deleted`);
    if (st.errors) parts.push(`${st.errors} error${st.errors === 1 ? "" : "s"}`);
    return parts.join(" · ");
}
function progressView(r) {
    const st = r.stats || {};
    const pct = st.totalBytes ? Math.min(100, Math.round(st.bytes / st.totalBytes * 100)) : null;
    const fill = h("span", { class: pct === null ? "indet" : "" });
    if (pct !== null) fill.style.width = `${pct}%`;
    const bits = [];
    if (st.totalBytes) bits.push(`${fmtBytes(st.bytes)} of ${fmtBytes(st.totalBytes)}`);
    else if (st.bytes) bits.push(fmtBytes(st.bytes));
    if (st.speed) bits.push(`${fmtBytes(st.speed)}/s`);
    if (st.eta) bits.push(`ETA ${fmtDur(st.eta)}`);
    if (!bits.length) bits.push(st.checks ? `Checked ${st.checks} files…` : "Starting…");
    return h("div", { class: "prog" },
        h("div", { class: "row" }, badge(r.trigger === "dryrun" ? "Test run" : "Running", "info"), pct !== null ? h("b", {}, `${pct}%`) : null,
            h("span", { class: "sub" }, `for ${fmtDur(nowSec() - r.start)}`)),
        h("div", { class: "bar wide" }, fill),
        h("div", { class: "sub" }, bits.join(" · ")));
}

/* ---------------- remote types ---------------- */

/* Settings that hold a password, key or token: the root helper never sends their values (only "(hidden)"). */
const SENSITIVE = /pass|secret|token|(^|_)key$|_pem$|sas_url|credentials|connection_string/;
const OAUTH_HELP = kind => helpText("On a computer with a web browser and rclone installed, run ",
    h("code", {}, `rclone authorize "${kind}"`), ", sign in, then paste the token it prints (the {…} part) here.");
const TYPES = {
    s3: {
        label: "Amazon S3 / S3-compatible", short: "S3", color: "c-amber", fields: [
            { k: "provider", l: "Provider", kind: "select", def: "AWS", opts: [["AWS", "Amazon Web Services"], ["Wasabi", "Wasabi"], ["Cloudflare", "Cloudflare R2"], ["DigitalOcean", "DigitalOcean Spaces"], ["Minio", "MinIO"], ["Ceph", "Ceph"], ["IDrive", "IDrive e2"], ["Scaleway", "Scaleway"], ["Storj", "Storj"], ["Other", "Other S3-compatible"]] },
            { k: "access_key_id", l: "Access key ID", req: true },
            { k: "secret_access_key", l: "Secret access key", kind: "secret", req: true },
            { k: "region", l: "Region", ph: "us-east-1" },
            { k: "endpoint", l: "Endpoint", ph: "https://s3.example.com", help: "Needed for every provider except AWS." },
            { k: "acl", l: "Object ACL", kind: "select", def: "", opts: [["", "Provider default"], ["private", "private"], ["bucket-owner-full-control", "bucket-owner-full-control"]] },
            { k: "storage_class", l: "Storage class", ph: "e.g. STANDARD_IA (optional)" },
        ], summary: c => [c.provider, c.endpoint || c.region].filter(Boolean).join(" · "),
    },
    b2: {
        label: "Backblaze B2", short: "B2", color: "c-red", fields: [
            { k: "account", l: "Key ID", req: true },
            { k: "key", l: "Application key", kind: "secret", req: true },
            { k: "hard_delete", l: "Hard delete", kind: "bool", text: "Delete files permanently instead of hiding old versions" },
        ], summary: c => c.account ? `Key ${c.account}` : "",
    },
    sftp: {
        label: "SFTP (SSH)", short: "SFTP", color: "c-slate", fields: [
            { k: "host", l: "Host", req: true, ph: "backup.example.com" },
            { k: "port", l: "Port", ph: "22" },
            { k: "user", l: "Username" },
            { k: "pass", l: "Password", kind: "secret", help: "Leave empty to use a key file." },
            { k: "key_file", l: "Private key file", ph: "/root/.ssh/id_ed25519", help: "Path on this server, readable by root." },
            { k: "key_file_pass", l: "Key passphrase", kind: "secret" },
        ], summary: c => `${c.user ? c.user + "@" : ""}${c.host || ""}${c.port && c.port !== "22" ? ":" + c.port : ""}`,
    },
    smb: {
        label: "SMB / Windows share", short: "SMB", color: "c-teal", fields: [
            { k: "host", l: "Host", req: true, ph: "backup.example.com" },
            { k: "user", l: "Username" },
            { k: "pass", l: "Password", kind: "secret" },
            { k: "domain", l: "Domain", ph: "WORKGROUP" },
            { k: "port", l: "Port", ph: "445" },
        ], summary: c => `${c.user ? c.user + "@" : ""}${c.host || ""}`,
    },
    webdav: {
        label: "WebDAV (Nextcloud, ownCloud…)", short: "WebDAV", color: "c-blue", fields: [
            { k: "url", l: "URL", req: true, ph: "https://cloud.example.com/remote.php/dav/files/me" },
            { k: "vendor", l: "Vendor", kind: "select", def: "other", opts: [["nextcloud", "Nextcloud"], ["owncloud", "ownCloud"], ["sharepoint", "SharePoint Online"], ["sharepoint-ntlm", "SharePoint (NTLM)"], ["other", "Other"]] },
            { k: "user", l: "Username" },
            { k: "pass", l: "Password", kind: "secret" },
        ], summary: c => c.url || "",
    },
    ftp: {
        label: "FTP / FTPS", short: "FTP", color: "c-slate", fields: [
            { k: "host", l: "Host", req: true },
            { k: "port", l: "Port", ph: "21" },
            { k: "user", l: "Username" },
            { k: "pass", l: "Password", kind: "secret" },
            { k: "explicit_tls", l: "Encryption", kind: "bool", text: "Use explicit TLS (FTPES)" },
            { k: "tls", l: "", kind: "bool", text: "Use implicit TLS (FTPS, usually port 990)" },
        ], summary: c => `${c.user ? c.user + "@" : ""}${c.host || ""}`,
    },
    drive: {
        label: "Google Drive", short: "Drive", color: "c-green", fields: [
            { k: "scope", l: "Access", kind: "select", def: "drive", opts: [["drive", "Full access"], ["drive.file", "Only files created by rclone"], ["drive.readonly", "Read only"]] },
            { k: "token", l: "Token", kind: "token", req: true, help: OAUTH_HELP("drive") },
            { k: "root_folder_id", l: "Root folder ID", ph: "optional" },
            { k: "team_drive", l: "Shared drive ID", ph: "optional" },
        ], summary: c => c.token ? "Signed in" : "Not signed in",
    },
    onedrive: {
        label: "Microsoft OneDrive", short: "OneDrive", color: "c-blue", fields: [
            { k: "token", l: "Token", kind: "token", req: true, help: OAUTH_HELP("onedrive") },
            { k: "drive_type", l: "Drive type", kind: "select", def: "personal", opts: [["personal", "Personal"], ["business", "Business"], ["documentLibrary", "SharePoint document library"]] },
            { k: "drive_id", l: "Drive ID", req: true, help: "Shown by rclone when configuring OneDrive interactively (rclone config), or in the Graph API at /me/drive." },
        ], summary: c => `${c.drive_type || ""}${c.token ? " · signed in" : ""}`,
    },
    dropbox: {
        label: "Dropbox", short: "Dropbox", color: "c-blue", fields: [
            { k: "token", l: "Token", kind: "token", req: true, help: OAUTH_HELP("dropbox") },
        ], summary: c => c.token ? "Signed in" : "Not signed in",
    },
    crypt: {
        label: "Encrypted (wraps another remote)", short: "Encrypted", color: "c-violet", fields: [
            { k: "remote", l: "Store encrypted data in", req: true, ph: "b2-backup:my-bucket/encrypted", help: "An existing remote and path, written as remote:path." },
            { k: "password", l: "Password", kind: "secret", req: true, help: "Keep a copy somewhere safe – without it the backup can't be decrypted." },
            { k: "password2", l: "Salt password", kind: "secret", help: "Optional second password. Also needed for restores." },
            { k: "filename_encryption", l: "File names", kind: "select", def: "standard", opts: [["standard", "Encrypt"], ["obfuscate", "Obfuscate"], ["off", "Leave readable"]] },
            { k: "directory_name_encryption", l: "Folder names", kind: "select", def: "true", opts: [["true", "Encrypt"], ["false", "Leave readable"]] },
        ], summary: c => c.remote ? `→ ${c.remote}` : "",
    },
    other: { label: "Other rclone backend", short: "", color: "c-slate", fields: [], summary: () => "" },
};
const typeOf = t => TYPES[t] || TYPES.other;
const typeLabel = t => TYPES[t] ? TYPES[t].short || TYPES[t].label : t;

/* ---------------- shell ---------------- */

const NAV = [
    ["", [["overview", "Overview", "grid"]]],
    ["Jobs", [["jobs", "Backup & Sync", "sync"]]],
    ["Storage", [["remotes", "Remotes", "cloud"]]],
    ["System", [["logs", "Logs", "log"], ["settings", "Settings", "gear"]]],
];

function render() {
    const active = document.activeElement;
    const fk = active?.dataset?.fk, pos = active?.selectionStart;
    const running = S.status ? Object.keys(S.status.running).length : 0;
    const c = { jobs: S.jobs?.length, remotes: S.remotes ? Object.keys(S.remotes).length : undefined };
    const adminChip = S.admin === false
        ? h("span", { class: "chip warn", title: "Turn on administrative access in Cockpit's top bar" }, icon("lock"), "Limited access")
        : S.admin ? h("span", { class: "chip" }, icon("shield"), "Administrator") : null;

    document.getElementById("app").replaceChildren(
        h("header", { class: "topbar" },
            h("div", { class: "brand", title: `Cloud Sync ${CS.PLUGIN_VERSION}` }, h("span", { class: "logo" }, icon("logo")), "Cloud Sync",
                h("span", { class: "sub" }, `v${CS.PLUGIN_VERSION}`), typeof PluginUpdate === "undefined" || S.admin !== true ? null : PluginUpdate.badge({ name: "Cloud Sync", repo: "rzv1dk/cockpit-cloud-sync", installer: "cloud-sync", version: CS.PLUGIN_VERSION, versionFile: "VERSION" })),
            h("span", { class: "spacer" }),
            running ? h("span", { class: "chip" }, h("span", { class: "spin" }), `${running} running`) : null,
            adminChip,
            iconBtn("refresh", "Reload", () => load())),
        S.admin === false ? h("div", { class: "main locked-main" }, Kit.lockScreen("Cloud Sync", "runs backup jobs as root and keeps your storage credentials"))
        : h("div", { class: "main" },
            h("nav", { class: "sidebar" }, NAV.map(([sec, items]) => [
                sec ? h("div", { class: "sec" }, sec) : null,
                items.map(([id, label, ic]) => h("a", {
                    class: S.page === id ? "active" : "", href: `#/${id}`,
                    onclick: e => { e.preventDefault(); cockpit.location.go([id]) },
                }, icon(ic), h("span", {}, label), c[id] !== undefined ? h("span", { class: "count" }, c[id]) : null)),
            ])),
            h("main", { class: "content" }, (PAGES[S.page] || PAGES.overview)())));

    if (fk) {
        const el = document.querySelector(`#app [data-fk="${fk}"]`);
        if (el) { el.focus(); if (pos !== undefined && pos !== null) el.setSelectionRange(pos, pos) }
    }
}

function pageHead(title, desc, ...right) {
    return h("div", { class: "page-head" }, h("div", {}, h("h1", {}, title), desc ? h("p", {}, desc) : null),
        h("span", { class: "spacer" }), ...right);
}
const loading = () => h("div", { class: "loading" }, "Loading…");
function errBanner(key) {
    return S.err[key] ? h("div", { class: "banner bad" }, icon("warn"), h("div", { class: "txt" }, S.err[key])) : null;
}
function searchBox(key, placeholder) {
    return h("div", { class: "search" }, icon("search"),
        h("input", { type: "search", placeholder, value: S.q[key], "data-fk": `q-${key}`, oninput: e => { S.q[key] = e.target.value; render() } }));
}
const matches = (q, ...fields) => !q || fields.some(f => (f || "").toLowerCase().includes(q.toLowerCase()));

/* Banners for anything that stops Cloud Sync working. Returns [nodes, ready]. */
function gate() {
    if (S.admin === null || (!S.env && !S.err.env)) return [[loading()], false];
    if (S.admin === false) return [[h("div", { class: "banner warn" }, icon("lock"), h("div", { class: "txt" },
        h("b", {}, "Administrative access needed. "), "Backup jobs run as root, so Cloud Sync only works with administrative access. Click ",
        h("b", {}, "Limited access"), " in Cockpit's top bar and enter your password."))], false];
    const out = [errBanner("env")];
    const e = S.env;
    if (!e) return [out, false];
    if (!e.rclone) out.push(h("div", { class: "banner warn" }, icon("warn"), h("div", { class: "txt" },
        h("b", {}, "rclone isn't installed. "), "Cloud Sync uses rclone to talk to cloud storage.",
        h("div", { class: "row mt" }, installButtons()))));
    if (!e.setup) out.push(h("div", { class: "banner info" }, icon("info"), h("div", { class: "txt" },
        h("b", {}, "Cloud Sync isn't set up yet. "), "Setup creates its settings folder (", h("code", {}, CS.PATHS.ETC),
        "), the job runner and the schedule file. Nothing else on the system is changed.",
        h("div", { class: "row mt" }, btn(S.busy.setup ? "Setting up…" : "Set up now", () => act("setup", CS.setup, "Cloud Sync is ready", "env", "remotes", "jobs", "status"),
            { kind: "primary", ic: "check", disabled: S.busy.setup })))));
    if (e.setup && e.cron !== "active") out.push(h("div", { class: "banner warn" }, icon("clock"), h("div", { class: "txt" },
        h("b", {}, "systemd isn't running. "), "Scheduled jobs are systemd timers, so they won't start here.",
        )));
    return [out, e.setup];
}

function installButtons() {
    const busy = S.busy.apt || S.busy.latest;
    const cmp = CS.compareVersions(S.env?.rclone, S.versions.rclone);
    return [
        !S.env?.rclone || cmp === -1 ? btn(S.busy.latest ? "Installing…" : S.env?.rclone ? "Update from rclone.org" : "Install latest from rclone.org",
            () => act("latest", CS.installLatest, v => `Installed ${v.trim()}`, "env", "remotes"), { kind: "primary", ic: "download", disabled: busy }) : null,
        btn(S.busy.apt ? "Installing…" : "Install Ubuntu package (apt)",
            () => act("apt", CS.installApt, "rclone installed from Ubuntu", "env", "remotes"), { ic: "download", disabled: busy, title: "Ubuntu's package is usually a few versions behind" }),
    ];
}

async function refreshVersions() {
    S.busy.versions = true; render();
    try {
        await load("env");
        try { S.versions.rclone = await CS.latestRclone(); S.versions.rcloneError = "" }
        catch (e) { S.versions.rclone = null; S.versions.rcloneError = e.message }
    } finally { delete S.busy.versions; render() }
}

/* ---------------- pages ---------------- */

const PAGES = {};

/* The installed version beside the newest on GitHub, with a one-click update through Updates' installer. */
const versionPanel = () => typeof PluginUpdate === "undefined" ? null : h("div", { class: "panel ov-version" },
    h("div", { class: "panel-title" }, icon("info"), "Cloud Sync version"),
    h("div", { class: "panel-body" }, PluginUpdate.panel({ name: "Cloud Sync", repo: "rzv1dk/cockpit-cloud-sync", installer: "cloud-sync",
        version: CS.PLUGIN_VERSION, versionFile: "VERSION" })));
PAGES.overview = () => {
    const [banners, ready] = gate();
    const head = pageHead("Overview", "Back up, restore and sync this server's folders with cloud and network storage.");
    if (!ready) return [head, banners, versionPanel()];
    const jobs = S.jobs || [], hist = S.status?.history || [];
    const running = S.status ? Object.keys(S.status.running).length : 0;
    const day = hist.filter(r => r.start > nowSec() - 86400 && r.status !== "skipped");
    const nRemotes = S.remotes ? Object.keys(S.remotes).length : 0;
    const needRemote = fn => () => nRemotes ? fn() : (toast("Add a remote first – the cloud or server to back up to."), remoteModal());
    const n = (v, one, many) => `${v} ${v === 1 ? one : many}`;

    const upcoming = jobs.map(j => ({ j, t: nextRunWall(j) })).filter(x => x.t).sort((a, b) => a.t - b.t).slice(0, 6);
    const failedDay = day.filter(r => r.status === "failed").length;
    return [
        head, banners,
        Kit.tiles([
            { icon: icon("sync"), color: "blue", label: "Jobs", value: String(jobs.length),
              sub: running ? `${running} running now` : `${jobs.filter(j => j.enabled && j.schedules?.length).length} scheduled`, onclick: () => cockpit.location.go(["jobs"]) },
            { icon: icon(failedDay ? "warn" : "check"), color: failedDay ? "red" : "green", label: "Last 24 hours", value: String(failedDay ? failedDay : day.filter(r => r.status === "ok").length),
              sub: failedDay ? `failed · ${day.filter(r => r.status === "ok").length} succeeded` : "succeeded · none failed", onclick: () => { S.logf = { job: "", result: "" }; cockpit.location.go(["logs"]) } },
            { icon: icon("cloud"), color: "violet", label: "Remotes", value: String(nRemotes), sub: "cloud and network storage", onclick: () => cockpit.location.go(["remotes"]) },
            { icon: icon("clock"), color: S.env.cron === "active" ? (S.env.schedulePaused ? "amber" : "green") : "red", label: "Schedules",
              value: S.env.schedulePaused ? "Paused" : S.env.cron === "active" ? "On" : "Not running", sub: `${(S.env.timers || []).length} timers`, onclick: () => cockpit.location.go(["settings"]) }], "Status"),
        h("div", { class: "cols" },
            h("div", { class: "panel" },
                h("div", { class: "panel-title" }, icon("log"), "Recent activity"),
                hist.length ? h("table", { class: "grid" }, h("tbody", {}, hist.slice(0, 8).map(r => {
                    const j = jobs.find(x => x.id === r.id);
                    return h("tr", { class: "click", onclick: () => r.ts && logModal(r) },
                        h("td", {}, h("div", { class: "name" }, j?.name || r.id), h("div", { class: "sub" }, fmtTime(r.start))),
                        h("td", {}, resultBadge(r)),
                        h("td", { class: "sub" }, statsText(r.stats)));
                }))) : h("div", { class: "empty" }, "No jobs have run yet.")),
            h("div", { class: "panel" },
                h("div", { class: "panel-title" }, icon("clock"), "Coming up", h("span", { class: "muted" }, ` · server time (${tzLabel()})`)),
                upcoming.length ? h("table", { class: "grid" }, h("tbody", {}, upcoming.map(({ j, t }) => h("tr", { class: "click", onclick: () => jobModal(j) },
                    h("td", {}, h("div", { class: "name" }, j.name), h("div", { class: "sub" }, `${methodLabel(j)} · ${locText(j.src)} → ${locText(j.dst)}`)),
                    h("td", { class: "nowrap" }, fmtWall(t)))))) : h("div", { class: "empty" }, "Nothing scheduled."))),
        h("div", { class: "panel ov-create" },
            h("div", { class: "panel-title" }, icon("plus"), "Create"),
            h("div", { class: "panel-body row" },
                btn("Backup", needRemote(() => jobModal(null, "backup")), { ic: "upload" }),
                btn("Restore", needRemote(() => jobModal(null, "restore")), { ic: "download" }),
                btn("Sync", needRemote(() => jobModal(null, "sync")), { ic: "sync" }),
                btn("Add remote", () => remoteModal(), { ic: "cloud" }))),
        versionPanel(),
    ];
};

/* ----- Jobs ----- */

PAGES.jobs = () => {
    const [banners, ready] = gate();
    const head = pageHead("Backup & Sync", "Jobs that copy, mirror or sync folders between this server and your remotes.");
    if (!ready) return [head, banners];
    if (!S.jobs) return [head, banners, errBanner("jobs") || loading()];
    const rows = S.jobs.filter(j => matches(S.q.jobs, j.name, locText(j.src), locText(j.dst)));
    const sel = [...S.sel.jobs].filter(id => S.jobs.some(j => j.id === id));
    const running = S.status?.running || {};
    return [head, banners, errBanner("jobs"), errBanner("status"),
        h("div", { class: "panel" },
            h("div", { class: "toolbar" },
                searchBox("jobs", "Search jobs"), h("span", { class: "spacer" }),
                btn(sel.length ? `Run ${sel.length} selected` : "Run selected", () => sel.forEach(id => !running[id] && act(`run-${id}`, () => CS.runNow(id), null, "status")), { disabled: !sel.length }),
                btn(sel.length ? `Delete ${sel.length} selected` : "Delete selected", () => deleteJobs(sel), { kind: "danger", disabled: !sel.length }),
                btn("Create job", () => S.remotes && Object.keys(S.remotes).length ? jobModal() : (toast("Add a remote first."), remoteModal()), { kind: "primary", ic: "plus" })),
            rows.length ? h("table", { class: "grid" },
                h("thead", {}, h("tr", {},
                    h("th", { class: "chk" }, h("input", {
                        type: "checkbox", "aria-label": "Select all", checked: rows.length && rows.every(j => S.sel.jobs.has(j.id)),
                        onchange: e => { rows.forEach(j => e.target.checked ? S.sel.jobs.add(j.id) : S.sel.jobs.delete(j.id)); render() },
                    })),
                    h("th", {}, "Job"), h("th", {}, "Schedule"), h("th", {}, "Last run"), h("th", {}, "Enabled"), h("th", {}))),
                h("tbody", {}, rows.map(j => {
                    const r = running[j.id], last = lastRun(j.id), next = nextRunWall(j);
                    const m = METHOD[j.method] || {};
                    return h("tr", { class: S.sel.jobs.has(j.id) ? "sel" : "" },
                        h("td", { class: "chk" }, h("input", {
                            type: "checkbox", checked: S.sel.jobs.has(j.id), "aria-label": `Select ${j.name}`,
                            onchange: e => { e.target.checked ? S.sel.jobs.add(j.id) : S.sel.jobs.delete(j.id); render() },
                        })),
                        h("td", {},
                            h("div", { class: "row tight" }, h("span", { class: "name" }, j.name), badge(methodLabel(j), m.kind), j.opts?.dryRun ? badge("Dry run", "warn") : null),
                            h("div", { class: "route" }, locView(j.src), icon(j.method === "bisync" ? "swap" : "arrow"), locView(j.dst))),
                        h("td", { class: "sched" }, (j.schedules || []).length
                            ? [j.schedules.map(s => h("div", {}, CS.describe(s))), h("div", { class: "sub" }, j.enabled ? (next ? `Next: ${fmtWall(next)}` : "—") : "Paused")]
                            : h("span", { class: "muted" }, "Manual only")),
                        h("td", { class: "last" }, r ? progressView(r) : [
                            h("div", { class: "row tight" }, resultBadge(last), last ? h("span", { class: "sub" }, fmtTime(last.start)) : null),
                            last?.stats ? h("div", { class: "sub" }, statsText(last.stats), last.end ? ` · ${fmtDur(last.end - last.start)}` : "") : null]),
                        h("td", {}, switchIn(j.enabled, on => toggleJob(j, on), !(j.schedules || []).length, "Run on schedule")),
                        h("td", { class: "act" },
                            r ? btn("Stop", () => act(`stop-${j.id}`, () => CS.stop(j.id), "Stopping…", "status"), { kind: "danger" })
                                : btn("Run", () => act(`run-${j.id}`, () => CS.runNow(j.id), `${j.name} started`, "status"), { disabled: S.busy[`run-${j.id}`] }),
                            btn("Test run", () => act(`run-${j.id}`, () => CS.runNow(j.id, true), "Test run started", "status"), { disabled: !!r, title: "A dry run: shows what would change, changes nothing" }),
                            btn("Logs", () => { S.logf = { job: j.id, result: "" }; cockpit.location.go(["logs"]) }),
                            btn("Edit", () => jobModal(j)),
                            btn("Copy", () => jobModal({ ...structuredClone(j), id: CS.newId(), name: `${j.name} (copy)`, enabled: false }, null, true), { title: "A new job with the same settings" }),
                            btn("Delete", () => deleteJobs([j.id]), { kind: "danger", disabled: !!r })));
                }))
            ) : h("div", { class: "empty" }, S.q.jobs ? "No jobs match." : h("div", {},
                h("p", {}, "No jobs yet."),
                h("div", { class: "row center" },
                    btn("New backup", () => jobModal(null, "backup"), { ic: "upload", kind: "primary" }),
                    btn("New restore", () => jobModal(null, "restore"), { ic: "download" }),
                    btn("New sync", () => jobModal(null, "sync"), { ic: "sync" }))))),
    ];
};

/* Export: the jobs as they are saved, and the remotes they use (names and types only, never credentials). */
async function exportCloudSync() {
    const jobs = await CS.loadJobs(), remotes = await CS.loadRemotes();
    const used = [...new Set(jobs.flatMap(j => [j.src?.remote, j.dst?.remote]).filter(Boolean))].sort();
    return { plugin: "cloud-sync", version: CS.PLUGIN_VERSION, exported: new Date().toISOString(), jobs,
        remotes: used.map(name => ({ name, type: remotes[name]?.type || "" })) };
}
/* Import: new jobs are added switched off; a job with a name that is already here is skipped, or replaced (keeping its
   id, history and on or off state) when asked. Each is checked as when it's saved on the page. */
async function importCloudSync(data, replace) {
    if (!Array.isArray(data.jobs) || data.jobs.length > 500) throw new Error("This isn't a Cloud Sync export.");
    const remotes = await CS.loadRemotes();
    const result = { created: [], updated: [], skipped: [], failed: [] };
    await saveJobs(list => {
        const next = [...list];
        for (const raw of data.jobs) {
            const name = typeof raw?.name === "string" ? raw.name.slice(0, 120) : "";
            const at = next.findIndex(j => j.name === name);
            if (!name) { result.failed.push({ name: "(no name)", error: "A job needs a name." }); continue }
            if (at >= 0 && !replace) { result.skipped.push(name); continue }
            const job = at >= 0 ? { ...raw, id: next[at].id, enabled: next[at].enabled, updated: nowSec() }
                : { ...raw, id: CS.newId(), enabled: false, created: nowSec(), updated: nowSec() };
            try { CS.jobArgs(job, remotes) }
            catch (e) { result.failed.push({ name, error: e.message || String(e) }); continue }
            if (at >= 0) { next[at] = job; result.updated.push(name) } else { next.push(job); result.created.push(name) }
        }
        return next;
    });
    return result;
}

async function saveJobs(mutate) {
    const current = await CS.loadJobs();
    const next = mutate(current);
    await CS.applyJobs(next, S.remotes || undefined, current);
    return next;
}

function toggleJob(j, on) {
    act(`toggle-${j.id}`, () => saveJobs(list => list.map(x => x.id === j.id ? { ...x, enabled: on, updated: nowSec() } : x)),
        `${j.name} ${on ? "will run on schedule" : "paused"}`, "jobs");
}

function deleteJobs(ids) {
    const running = ids.filter(id => S.status?.running[id]);
    if (running.length) { toast("Stop running jobs before deleting them.", true); return }
    const names = ids.map(id => S.jobs.find(j => j.id === id)?.name || id);
    const o = { logs: true };
    confirmModal(ids.length > 1 ? `Delete ${ids.length} jobs` : `Delete job ${names[0]}`,
        `Delete ${names.join(", ")}? Files that were already backed up or synced are not touched.`, "Delete",
        async () => {
            await saveJobs(list => list.filter(j => !ids.includes(j.id)));
            if (o.logs) for (const id of ids) await CS.deleteJobData(id);
            ids.forEach(id => S.sel.jobs.delete(id));
            toast(`Deleted ${names.join(", ")}`);
            await load("jobs", "status");
        },
        checkIn(o, "logs", "Also delete this job's logs"));
}

function blankJob(preset) {
    const first = Object.keys(S.remotes || {})[0] || "";
    const j = {
        id: CS.newId(), name: "", enabled: true, method: "copy",
        src: { remote: "", path: "" }, dst: { remote: first, path: "" },
        schedules: [{ type: "daily", time: "02:00" }],
        filters: { exclude: "", include: "", skipHidden: false, excludeIfPresent: "", minSize: "", maxSize: "", maxAge: "" },
        opts: { versioning: false, versionsPath: "", bwlimit: "", transfers: "", checkers: "", checksum: false, emptyDirs: true, deleteExcluded: false, maxDelete: "", fastList: false, dryRun: false, keepLogs: 30, extra: "" },
    };
    if (preset === "restore") { j.src = { remote: first, path: "" }; j.dst = { remote: "", path: "" }; j.schedules = [] }
    if (preset === "sync") j.method = "sync";
    return j;
}

function locationPicker(loc, redraw, what) {
    const remotes = Object.keys(S.remotes || {});
    const opts = [["", "This server"], ...remotes.map(n => [n, `${n}  (${typeLabel(S.remotes[n].type)})`])];
    if (loc.remote && !remotes.includes(loc.remote)) opts.push([loc.remote, `${loc.remote} (missing)`]);
    const pathIn = textIn(loc, "path", { spellcheck: "false", placeholder: loc.remote ? (S.remotes[loc.remote]?.type === "s3" || S.remotes[loc.remote]?.type === "b2" ? "bucket/folder" : "folder/subfolder") : "/srv/data", class: "grow", "aria-label": `${what} path` });
    return [
        h("div", { class: "row nowrap-row" },
            selectIn(loc, "remote", opts, () => { loc.path = ""; redraw() }),
            pathIn,
            btn("Browse…", () => folderBrowser(loc, p => { loc.path = p; redraw() }), { ic: "folder" })),
        helpText(loc.remote ? `Path inside ${loc.remote}. Leave empty for the top level.` : "A folder on this server, e.g. a shared folder."),
    ];
}

function jobModal(job, preset, isCopy) {
    const isNew = !job || isCopy;
    const m = job ? structuredClone(job) : blankJob(preset);
    m.filters = { ...blankJob().filters, ...m.filters };
    m.opts = { ...blankJob().opts, ...m.opts };
    const orig = job && !isCopy ? JSON.stringify([job.method, job.src, job.dst, job.filters]) : null;
    const ui = { showCmd: false };
    if (isNew && !m.name && preset) m.name = { backup: "Backup", restore: "Restore", sync: "Sync" }[preset];

    const tabs = [
        {
            id: "general", label: "Source & destination", render: redraw => h("div", { class: "form" },
                field("Job name", textIn(m, "name", { placeholder: "e.g. Photos to B2" })),
                field("Method", h("div", { class: "methods" }, Object.entries(METHOD).map(([id, d]) => h("label", { class: `method ${m.method === id ? "on" : ""}` },
                    h("input", { type: "radio", name: "method", checked: m.method === id, onchange: () => { m.method = id; redraw() } }),
                    h("span", { class: "mi" }, icon(d.ic)),
                    h("span", {}, h("div", { class: "tt" }, d.label), h("div", { class: "ts" }, d.desc)))))),
                field("Source", locationPicker(m.src, redraw, "Source")),
                h("div", { class: "full swapline" }, btn("Swap source and destination", () => { [m.src, m.dst] = [m.dst, m.src]; redraw() }, { ic: "swap", kind: "small" })),
                field("Destination", locationPicker(m.dst, redraw, "Destination")),
                m.method === "sync" ? h("div", { class: "full banner warn" }, icon("warn"), h("div", { class: "txt" },
                    h("b", {}, "Mirror deletes files. "), "Anything at the destination that isn't in the source is removed. Turn on ",
                    h("b", {}, "Keep versions"), " under Options to keep removed and overwritten files.")) : null,
                m.method === "move" ? h("div", { class: "full banner warn" }, icon("warn"), h("div", { class: "txt" },
                    h("b", {}, "Move deletes files from the source "), "after they have been copied.")) : null,
                m.method === "bisync" ? h("div", { class: "full banner info" }, icon("info"), h("div", { class: "txt" },
                    "Two-way sync remembers the state of both sides between runs. The first run (and the first run after you change folders or filters) does a full comparison and keeps files from both sides.")) : null),
        },
        {
            id: "schedule", label: "Schedule", render: redraw => scheduleTab(m, redraw),
        },
        {
            id: "filters", label: "Filters", render: () => h("div", { class: "form" },
                field("Exclude", areaIn(m.filters, "exclude", { placeholder: "*.tmp\nnode_modules/**\n/Downloads/**" }),
                    helpText("One pattern per line. ", h("code", {}, "*"), " matches within a folder, ", h("code", {}, "**"), " matches across folders, a leading ", h("code", {}, "/"), " anchors to the top of the source.")),
                field("Only include", areaIn(m.filters, "include", { placeholder: "*.jpg\n*.raw", rows: 3 }),
                    helpText("If set, only matching files are transferred. Exclusions above still win.")),
                field("Hidden files", checkIn(m.filters, "skipHidden", "Skip files and folders whose names start with a dot")),
                field("Skip folders containing", textIn(m.filters, "excludeIfPresent", { placeholder: ".nobackup", spellcheck: "false" }),
                    helpText("Any folder with a file of this name is left out.")),
                field("File size", h("div", { class: "row nowrap-row" },
                    textIn(m.filters, "minSize", { placeholder: "min, e.g. 10k", class: "short" }), h("span", { class: "muted" }, "to"),
                    textIn(m.filters, "maxSize", { placeholder: "max, e.g. 4G", class: "short" }))),
                field("Modified within", textIn(m.filters, "maxAge", { placeholder: "e.g. 30d (empty = any age)", class: "short" }))),
        },
        {
            id: "options", label: "Options", render: redraw => {
                const canVer = m.method === "copy" || m.method === "sync";
                let verBase = "";
                try { verBase = CS.versionsBase(m) } catch (_) { }
                let cmd = null;
                if (ui.showCmd) { try { cmd = h("pre", { class: "cmd" }, CS.commandLine(m, S.remotes || {})) } catch (e) { cmd = h("div", { class: "banner bad" }, icon("warn"), h("div", { class: "txt" }, e.message)) } }
                return h("div", { class: "form" },
                    field("Keep versions", checkIn(m.opts, "versioning", "Move overwritten and deleted files to a versions folder instead of losing them", redraw, !canVer),
                        canVer ? null : helpText("Available for Backup and Mirror jobs."),
                        canVer && m.opts.versioning ? [textIn(m.opts, "versionsPath", { placeholder: verBase.replace(/^[^:/]+:/, "") || "versions folder", spellcheck: "false" }),
                            helpText(`Each run gets its own dated subfolder, e.g. ${verBase || "…"}/20260101-020000. Must be on the destination${m.dst.remote ? " remote" : ""} and outside the destination folder.`)] : null),
                    field("Bandwidth limit", textIn(m.opts, "bwlimit", { placeholder: "e.g. 10M, or 08:00,2M 19:00,off", spellcheck: "false" }),
                        helpText("Bytes per second. A timetable limits by time of day (server time).")),
                    field("Parallel transfers", h("div", { class: "row nowrap-row" }, numIn(m.opts, "transfers", { min: 1, max: 64, placeholder: "4", class: "short" }),
                        h("span", { class: "muted" }, "checks"), numIn(m.opts, "checkers", { min: 1, max: 128, placeholder: "8", class: "short" }))),
                    field("Comparison", h("div", { class: "checks" },
                        checkIn(m.opts, "checksum", "Compare by checksum instead of size and date (slower, more thorough)"),
                        checkIn(m.opts, "fastList", "Use fewer, larger listings (faster on S3/B2 with many files, uses more memory)"))),
                    field("Folders", checkIn(m.opts, "emptyDirs", "Copy empty folders too", null, m.method === "bisync")),
                    m.method === "sync" || m.method === "bisync" ? field("Delete safety limit", numIn(m.opts, "maxDelete", { min: 0, placeholder: "no limit", class: "short" }),
                        helpText("Allow up to this many file deletions per run, then stop with an error if more are needed. Deletions up to the limit are not undone. Leave blank for no limit; 0 prevents file deletions. This does not replace a source-mount check or backup.")) : null,
                    m.method === "sync" ? field("Excluded files", checkIn(m.opts, "deleteExcluded", "Also delete excluded files from the destination")) : null,
                    field("Dry run", checkIn(m.opts, "dryRun", "Always run as a test – report what would change, but change nothing")),
                    field("Keep logs", h("div", { class: "row nowrap-row" }, numIn(m.opts, "keepLogs", { min: 1, max: 500, class: "short" }), h("span", { class: "muted" }, "most recent runs"))),
                    field("Extra rclone options", areaIn(m.opts, "extra", { rows: 3, placeholder: "--s3-upload-concurrency=8\n--tpslimit 10" }),
                        helpText("Advanced: one rclone flag per line.")),
                    field("Command", btn(ui.showCmd ? "Hide command" : "Show rclone command", () => { ui.showCmd = !ui.showCmd; redraw() }, { kind: "small" }), cmd));
            },
        },
    ];

    openModal({
        title: isNew ? (preset ? `New ${preset} job` : "Create job") : `Edit job – ${job.name}`, size: "wide", tabs,
        saveLabel: isNew ? "Create" : "Save",
        onSave: async () => {
            m.name = m.name.trim();
            if (!m.name) throw new Error("Give the job a name.");
            if (/[\0\n\r]/.test(m.name) || m.name.length > 80) throw new Error("Job name is too long or contains line breaks.");
            if (S.jobs?.some(j => j.id !== m.id && j.name.toLowerCase() === m.name.toLowerCase())) throw new Error("Another job already has this name.");
            if (!m.src.remote && !m.src.path.trim()) throw new Error("Choose a source folder on this server.");
            if (!m.dst.remote && !m.dst.path.trim()) throw new Error("Choose a destination folder on this server.");
            m.schedules.forEach(CS.cronOf);
            CS.jobArgs(m, S.remotes || {}); // validate before writing anything
            m.updated = nowSec();
            if (isNew) m.created = m.updated;
            await saveJobs(list => isNew ? [...list, m] : list.map(j => j.id === m.id ? m : j));
            if (m.method === "bisync" && (!orig || orig !== JSON.stringify([m.method, m.src, m.dst, m.filters]))) await CS.resetBisync(m.id);
            toast(isNew ? `Job ${m.name} created` : `Job ${m.name} saved`);
            await load("jobs", "status");
        },
    });
}

const SCHED_DEFAULTS = {
    minutes: { every: 15 }, hourly: { every: 1, minute: 0 }, daily: { time: "02:00" },
    weekly: { days: [1, 2, 3, 4, 5], time: "02:00" }, monthly: { day: 1, time: "02:00" }, cron: { expr: "0 2 * * *" },
};
function scheduleTab(m, redraw) {
    const set = (s, k) => e => { s[k] = e.target.value; redraw() };
    const timeIn = s => h("input", { type: "time", value: s.time, onchange: set(s, "time"), "aria-label": "Time" });
    const rows = m.schedules.map((s, i) => {
        let ctl;
        switch (s.type) {
            case "minutes": ctl = [h("span", {}, "every"), selectIn(s, "every", [5, 10, 15, 20, 30].map(n => [n, `${n} minutes`]), redraw)]; break;
            case "hourly": ctl = [h("span", {}, "every"), selectIn(s, "every", [1, 2, 3, 4, 6, 8, 12].map(n => [n, n === 1 ? "hour" : `${n} hours`]), redraw),
                h("span", {}, "at minute"), h("input", { type: "number", min: 0, max: 59, value: s.minute, class: "short", onchange: set(s, "minute"), "aria-label": "Minute" })]; break;
            case "daily": ctl = [h("span", {}, "at"), timeIn(s)]; break;
            case "weekly": ctl = [h("span", { class: "days" }, [1, 2, 3, 4, 5, 6, 0].map(d => h("label", { class: `day ${s.days.includes(d) ? "on" : ""}` },
                h("input", { type: "checkbox", checked: s.days.includes(d), onchange: e => { s.days = e.target.checked ? [...s.days, d] : s.days.filter(x => x !== d); redraw() } }), CS.DOW[d]))),
                h("span", {}, "at"), timeIn(s)]; break;
            case "monthly": ctl = [h("span", {}, "on day"), selectIn(s, "day", Array.from({ length: 31 }, (_, k) => [k + 1, String(k + 1)]), redraw), h("span", {}, "at"), timeIn(s)]; break;
            case "cron": ctl = [h("input", { type: "text", value: s.expr, class: "mono cronin", spellcheck: "false", onchange: set(s, "expr"), "aria-label": "Cron expression" }),
                h("span", { class: "help" }, "minute hour day month weekday")]; break;
        }
        let err = null;
        try { CS.cronOf(s) } catch (e) { err = e.message }
        return h("div", { class: "sched" },
            h("div", { class: "row nowrap-row" },
                h("select", { "aria-label": "Repeat", onchange: e => { m.schedules[i] = { type: e.target.value, ...structuredClone(SCHED_DEFAULTS[e.target.value]) }; redraw() } },
                    [["minutes", "Every few minutes"], ["hourly", "Hourly"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["cron", "Custom (cron)"]]
                        .map(([v, l]) => h("option", { value: v, selected: s.type === v ? "" : null }, l))),
                ctl,
                h("span", { class: "spacer" }),
                iconBtn("trash", "Remove schedule", () => { m.schedules.splice(i, 1); redraw() }, "danger")),
            err ? h("div", { class: "sched-err" }, err) : null);
    });

    const upcoming = [];
    let from = toWall(nowSec());
    for (let k = 0; k < 5; k++) {
        let best = null;
        for (const s of m.schedules) { try { const t = CS.nextCron(CS.cronOf(s), from); if (t && (!best || t < best)) best = t } catch (_) { } }
        if (!best) break;
        upcoming.push(best); from = best;
    }
    return [
        m.schedules.length ? rows : h("div", { class: "empty small" }, "No schedule – this job only runs when you click Run."),
        h("div", { class: "row" },
            btn("Add schedule", () => { m.schedules.push({ type: "daily", ...structuredClone(SCHED_DEFAULTS.daily) }); redraw() }, { ic: "plus" }),
            h("span", { class: "spacer" }),
            checkIn(m, "enabled", "Run on schedule", null, !m.schedules.length)),
        h("div", { class: "upcoming" },
            h("div", { class: "help" }, `All times are server time (${tzLabel()}). If a run is still going when the next one is due, the next one is skipped.`),
            upcoming.length && m.enabled ? [h("div", { class: "lbl2" }, "Next runs"), h("div", { class: "tags" }, upcoming.map(t => badge(fmtWall(t), "info")))] : null),
    ];
}

/* ----- folder browser ----- */

function folderBrowser(loc, onPick) {
    if (loc.remote && !S.remotes?.[loc.remote]) { toast("Choose an existing remote first.", true); return }
    const local = !loc.remote;
    const norm = p => local ? ("/" + (p || "").trim().replace(/^\/+|\/+$/g, "")).replace(/^\/$/, "/") : (p || "").trim().replace(/^\/+|\/+$/g, "");
    const st = { path: norm(loc.path), dirs: null, err: "", newName: "", seq: 0 };
    const join = n => local ? (st.path === "/" ? `/${n}` : `${st.path}/${n}`) : (st.path ? `${st.path}/${n}` : n);
    const parent = () => { const i = st.path.lastIndexOf("/"); return local ? (i <= 0 ? "/" : st.path.slice(0, i)) : (i < 0 ? "" : st.path.slice(0, i)) };
    let redraw;
    async function fetch(path) {
        st.path = path; st.dirs = null; st.err = "";
        const my = ++st.seq;
        redraw();
        try { const d = await CS.listDirs({ remote: loc.remote, path }); if (my === st.seq) st.dirs = d }
        catch (e) { if (my === st.seq) { st.err = e.message; st.dirs = [] } }
        if (my === st.seq) redraw();
    }
    const crumbs = () => {
        const parts = st.path.split("/").filter(Boolean);
        const out = [h("button", { class: "crumb", type: "button", onclick: () => fetch(local ? "/" : "") }, local ? "/" : `${loc.remote}:`)];
        parts.forEach((p, i) => {
            const to = (local ? "/" : "") + parts.slice(0, i + 1).join("/");
            out.push(h("span", { class: "muted" }, i || !local ? "/" : ""), h("button", { class: "crumb", type: "button", onclick: () => fetch(to) }, p));
        });
        return out;
    };
    let started = false;
    openModal({
        title: `Choose a folder – ${loc.remote || "this server"}`, saveLabel: "Select this folder",
        render: (d) => {
            redraw = d;
            if (!started) { started = true; setTimeout(() => fetch(st.path)) }
            return [
                h("div", { class: "crumbs" }, iconBtn("up", "Up one level", () => fetch(parent()), "", st.path === "/" || st.path === ""), crumbs()),
                h("div", { class: "browser" },
                    st.dirs === null ? h("div", { class: "loading" }, "Loading…")
                        : st.err ? h("div", { class: "banner bad" }, icon("warn"), h("div", { class: "txt" }, st.err))
                            : st.dirs.length ? st.dirs.map(n => h("button", { type: "button", class: "dir", onclick: () => fetch(join(n)) }, icon("folder"), n))
                                : h("div", { class: "empty small" }, "No subfolders here.")),
                h("div", { class: "row nowrap-row" },
                    h("input", { type: "text", placeholder: "New folder name", value: st.newName, spellcheck: "false", oninput: e => st.newName = e.target.value, class: "grow" }),
                    btn("Create folder", async () => {
                        const n = st.newName.trim();
                        if (!n || n.includes("/") || n === "." || n === "..") { toast("Enter a folder name without slashes.", true); return }
                        try { await CS.mkdir({ remote: loc.remote, path: join(n) }); st.newName = ""; await fetch(join(n)) } catch (e) { toast(e.message, true) }
                    }, { ic: "folderPlus" })),
                h("div", { class: "help" }, "Selected: ", h("code", {}, local ? st.path : `${loc.remote}:${st.path ? "/" + st.path : "/"}`)),
            ];
        },
        onSave: async () => onPick(st.path),
    });
}

/* ----- Remotes ----- */

PAGES.remotes = () => {
    const [banners, ready] = gate();
    const head = pageHead("Remotes", "Cloud storage and other servers that jobs can back up to and restore from.");
    if (!ready) return [head, banners];
    if (!S.env.rclone) return [head, banners];
    if (!S.remotes) return [head, banners, errBanner("remotes") || loading()];
    const names = Object.keys(S.remotes).filter(n => matches(S.q.remotes, n, S.remotes[n].type, typeOf(S.remotes[n].type).label)).sort();
    const usedBy = n => (S.jobs || []).filter(j => j.src?.remote === n || j.dst?.remote === n);
    return [head, banners, errBanner("remotes"),
        h("div", { class: "panel" },
            h("div", { class: "toolbar" },
                searchBox("remotes", "Search remotes"), h("span", { class: "spacer" }),
                btn("Add remote", () => remoteModal(), { kind: "primary", ic: "plus" })),
            names.length ? h("table", { class: "grid" },
                h("thead", {}, h("tr", {}, h("th", {}, "Name"), h("th", {}, "Details"), h("th", {}, "Used by"), h("th", {}, "Connection"), h("th", {}))),
                h("tbody", {}, names.map(n => {
                    const c = S.remotes[n], t = typeOf(c.type), test = S.tests[n], jobs = usedBy(n);
                    let summary = "";
                    try { summary = t.summary(c) } catch (_) { }
                    return h("tr", {},
                        h("td", {}, h("div", { class: "row tight nowrap-row" }, h("span", { class: `tic sm ${t.color}` }, icon(c.type === "crypt" ? "lock" : c.type === "sftp" || c.type === "smb" || c.type === "ftp" ? "server" : "cloud")),
                            h("span", {}, h("div", { class: "name" }, n), h("div", { class: "sub" }, TYPES[c.type] ? t.label : c.type)))),
                        h("td", { class: "sub" }, summary || "—"),
                        h("td", {}, jobs.length ? h("div", { class: "tags" }, jobs.map(j => badge(j.name))) : h("span", { class: "muted" }, "—")),
                        h("td", {}, !test ? btn("Test", () => testRemote(n), { kind: "small", ic: "check" })
                            : test.state === "pending" ? h("span", { class: "muted" }, "Testing…")
                                : h("span", { class: "row tight" }, test.state === "ok" ? badge("Connected", "ok", test.msg) : badge("Failed", "bad", test.msg),
                                    iconBtn("refresh", "Test again", () => testRemote(n)))),
                        h("td", { class: "act" },
                            btn("Browse", () => folderBrowser({ remote: n, path: "" }, () => { })),
                            c.type !== "crypt" ? btn("Usage", () => aboutModal(n), { title: "Storage used and free" }) : null,
                            btn("Edit", () => remoteModal(n)),
                            btn("Delete", () => deleteRemote(n, jobs), { kind: "danger" })));
                }))
            ) : h("div", { class: "empty" }, S.q.remotes ? "No remotes match." : "No remotes yet. Add the cloud account or server you want to back up to.")),
        Object.values(S.tests).some(t => t.state === "bad") ? h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("warn"), "Connection problems"),
            h("div", { class: "panel-body" }, Object.entries(S.tests).filter(([, t]) => t.state === "bad").map(([n, t]) =>
                h("div", { class: "problem" }, h("b", {}, n), h("pre", { class: "cmd" }, t.msg))))) : null,
    ];
};

async function testRemote(n) {
    S.tests[n] = { state: "pending" }; render();
    try {
        const d = await CS.testRemote(n);
        S.tests[n] = { state: "ok", msg: `${d.length} item${d.length === 1 ? "" : "s"} at the top level` };
    } catch (e) { S.tests[n] = { state: "bad", msg: e.message } }
    render();
}

function aboutModal(n) {
    const st = { data: null, err: "" };
    let started = false;
    openModal({
        title: `Storage usage – ${n}`, size: "small", saveLabel: null,
        render: redraw => {
            if (!started) {
                started = true;
                CS.about(n).then(d => { st.data = d; redraw() }, e => { st.err = e.message; redraw() });
            }
            if (st.err) return h("div", { class: "banner warn" }, icon("info"), h("div", { class: "txt" }, "This remote doesn't report its usage. ", h("div", { class: "sub" }, st.err)));
            if (!st.data) return loading();
            const d = st.data;
            const row = (k, v) => v === undefined ? null : [h("label", { class: "lbl" }, k), h("div", {}, fmtBytes(v))];
            const pct = d.total ? Math.round((d.used || 0) / d.total * 100) : null;
            const fill = h("span", { class: pct >= 90 ? "hi" : pct >= 75 ? "mid" : "" });
            if (pct !== null) fill.style.width = `${pct}%`;
            return h("div", { class: "form" }, row("Total", d.total), row("Used", d.used), row("Free", d.free), row("In trash", d.trashed), row("Other", d.other),
                pct !== null ? [h("label", { class: "lbl" }, `${pct}% used`), h("div", { class: "bar wide" }, fill)] : null);
        },
    });
}

function deleteRemote(n, jobs) {
    if (jobs.length) { toast(`${n} is used by ${jobs.map(j => j.name).join(", ")}. Change or delete those jobs first.`, true); return }
    const usedByCrypt = Object.entries(S.remotes).filter(([, c]) => c.type === "crypt" && (c.remote || "").split(":")[0] === n).map(([k]) => k);
    confirmModal(`Delete remote ${n}`,
        `Remove the connection settings for ${n}? Files stored there are not deleted.${usedByCrypt.length ? ` The encrypted remote ${usedByCrypt.join(", ")} stores its data here and will stop working.` : ""}`,
        "Delete", async () => { await CS.deleteRemote(n); delete S.tests[n]; toast(`Remote ${n} deleted`); await load("remotes") });
}

function remoteModal(name) {
    const isNew = !name;
    const conf = isNew ? {} : S.remotes[name];
    const m = { name: name || "", type: isNew ? "s3" : conf.type, customType: "", vals: {}, secrets: {}, other: "" };
    let shownOther = [];
    function prime() {
        const t = typeOf(m.type);
        m.vals = {}; m.secrets = {};
        for (const f of t.fields) {
            if (f.kind === "secret" || f.kind === "token") { m.secrets[f.k] = ""; continue }
            m.vals[f.k] = conf[f.k] ?? (isNew ? (f.def ?? "") : (f.kind === "bool" ? "false" : f.def ?? ""));
        }
        const managed = new Set(["type", ...t.fields.map(f => f.k)]);
        shownOther = Object.keys(conf).filter(k => !managed.has(k) && !SENSITIVE.test(k));
        m.other = shownOther.map(k => `${k} = ${conf[k]}`).join("\n");
    }
    prime();

    const fieldView = (f, redraw) => {
        const had = !!conf[f.k];
        let ctl;
        if (f.kind === "select") ctl = selectIn(m.vals, f.k, f.opts.some(([v]) => v === m.vals[f.k]) ? f.opts : [...f.opts, [m.vals[f.k], m.vals[f.k]]], redraw);
        else if (f.kind === "bool") ctl = h("label", { class: "check" }, h("input", { type: "checkbox", checked: m.vals[f.k] === "true", onchange: e => m.vals[f.k] = e.target.checked ? "true" : "false" }), f.text);
        else if (f.kind === "secret") ctl = h("input", { type: "password", autocomplete: "new-password", placeholder: had ? "•••••••• (unchanged)" : "", oninput: e => m.secrets[f.k] = e.target.value });
        else if (f.kind === "token") ctl = h("textarea", { rows: 3, spellcheck: "false", placeholder: had ? "Signed in – paste a new token to replace it" : '{"access_token":"…","token_type":"Bearer",…}', oninput: e => m.secrets[f.k] = e.target.value });
        else ctl = textIn(m.vals, f.k, { placeholder: f.ph || "", spellcheck: "false" });
        return field(f.l + (f.req ? " *" : ""), ctl, f.help ? (typeof f.help === "string" ? helpText(f.help) : f.help) : null);
    };

    openModal({
        title: isNew ? "Add remote" : `Edit remote – ${name}`, size: "wide",
        saveLabel: isNew ? "Add" : "Save",
        render: redraw => {
            const t = typeOf(m.type);
            return h("div", { class: "form" },
                isNew ? field("Type", h("div", { class: "types" }, Object.entries(TYPES).map(([id, d]) => h("label", { class: `type ${m.type === id ? "on" : ""}` },
                    h("input", { type: "radio", name: "rtype", checked: m.type === id, onchange: () => { m.type = id; prime(); redraw() } }),
                    h("span", { class: `tic sm ${d.color}` }, icon(id === "crypt" ? "lock" : ["sftp", "smb", "ftp"].includes(id) ? "server" : "cloud")),
                    h("span", {}, d.label))))) : field("Type", h("div", {}, typeOf(m.type) === TYPES.other ? m.type : t.label)),
                field("Name *", textIn(m, "name", { readOnly: !isNew, spellcheck: "false", placeholder: "e.g. b2-backup" }),
                    isNew ? helpText("Used in jobs and logs. Letters, digits, . _ -; can't be changed later.") : null),
                isNew && m.type === "other" ? field("rclone backend *", textIn(m, "customType", { placeholder: "e.g. pcloud, mega, azureblob", spellcheck: "false" }),
                    helpText("Any backend from rclone.org/overview. Put its settings below as key = value lines.")) : null,
                t.fields.map(f => fieldView(f, redraw)),
                field(m.type === "other" || !TYPES[m.type] ? "Settings" : "Other settings",
                    areaIn(m, "other", { rows: m.type === "other" ? 6 : 3, placeholder: "key = value" }),
                    helpText("Advanced rclone options, one per line. Passwords entered here must already be obscured with ", h("code", {}, "rclone obscure"), ".")),
                m.type === "crypt" ? h("div", { class: "full banner warn" }, icon("warn"), h("div", { class: "txt" },
                    h("b", {}, "Store the password safely. "), "If it is lost, encrypted backups cannot be recovered by anyone.")) : null,
                h("div", { class: "full help" }, "Secrets are stored obscured in ", h("code", {}, CS.PATHS.CONF), ", readable only by root."));
        },
        onSave: async () => {
            const type = m.type === "other" && isNew ? m.customType.trim() : m.type;
            if (isNew && !type) throw new Error("Enter the rclone backend name.");
            const n = m.name.trim();
            const t = typeOf(type);
            const set = {}, secrets = {}, remove = [];
            for (const f of t.fields) {
                if (f.kind === "secret" || f.kind === "token") {
                    const v = m.secrets[f.k];
                    if (f.req && !v && !conf[f.k]) throw new Error(`${f.l} is required.`);
                    if (!v) continue;
                    if (f.kind === "token") {
                        const tok = v.trim();
                        try { if (typeof JSON.parse(tok) !== "object") throw 0 } catch (_) { throw new Error("The token must be the {…} JSON text that rclone authorize prints.") }
                        set[f.k] = JSON.stringify(JSON.parse(tok));
                    } else secrets[f.k] = v;
                } else {
                    const v = String(m.vals[f.k] ?? "").trim();
                    if (f.req && !v) throw new Error(`${f.l} is required.`);
                    set[f.k] = v;
                }
            }
            if (type === "crypt") {
                const target = (set.remote || "").split(":")[0];
                if (!set.remote.includes(":") || !S.remotes[target]) throw new Error("“Store encrypted data in” must be an existing remote, written as remote:path.");
                if (target === n) throw new Error("An encrypted remote can't store its data in itself.");
            }
            const seen = new Set();
            for (const line of (m.other || "").split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#"))) {
                const mm = /^([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
                if (!mm) throw new Error(`“${line}” isn't a key = value line.`);
                const k = mm[1].toLowerCase();
                if (k === "type") throw new Error("Change the type by creating a new remote.");
                set[k] = mm[2]; seen.add(k);
            }
            for (const k of shownOther) if (!seen.has(k)) remove.push(k);
            await CS.saveRemote(n, type, { set, secrets, remove }, isNew);
            toast(isNew ? `Remote ${n} added – testing connection…` : `Remote ${n} saved`);
            await load("remotes");
            testRemote(n);
        },
    });
}

/* ----- Logs ----- */

PAGES.logs = () => {
    const [banners, ready] = gate();
    const head = [pageHead("Logs", "Each job's run logs, and every change made to jobs and schedules with who made it."),
        h("p", { class: "help zone-note" }, `Times are in the server's time zone, ${tzLabel()}.`)];
    if (!ready) return [head, banners];
    if (!S.status) return [head, banners, errBanner("status") || loading()];
    const f = S.logf;
    const jobName = id => S.jobs?.find(j => j.id === id)?.name || `${id} (deleted)`;
    const ids = [...new Set([...(S.jobs || []).map(j => j.id), ...S.status.history.map(r => r.id)])];
    const rows = S.status.history.filter(r => (f.showHistory || r.logAvailable) &&
        (!f.job || r.id === f.job) && (!f.result || r.status === f.result));
    const running = Object.entries(S.status.running).filter(([id]) => !f.job || id === f.job);
    return [head, banners, errBanner("status"),
        h("div", { class: "panel" },
            h("div", { class: "toolbar" },
                selectIn(f, "job", [["", "All jobs"], ...ids.map(id => [id, jobName(id)])], render),
                selectIn(f, "result", [["", "Any result"], ["ok", "Succeeded"], ["failed", "Failed"], ["stopped", "Stopped"], ["skipped", "Skipped"]], render),
                checkIn(f, "showHistory", "Include history without log files", render),
                btn("Clear log files", () => {
                    const id = f.job;
                    const scope = id ? `the selected job (${jobName(id)})` : "all jobs, including deleted jobs";
                    confirmModal("Clear completed log files",
                        `Permanently delete completed run log files for ${scope}? Result filters do not limit this action. Running or busy jobs are skipped. Run-history summaries, job settings and transfer data are kept. A job starting at the exact same time may be skipped while its lock is held.`,
                        "Clear log files", async () => {
                            const result = await CS.clearLogFiles(id);
                            await load("status");
                            const summary = `Deleted ${result.removed} log file${result.removed === 1 ? "" : "s"}; ${result.busy} busy job${result.busy === 1 ? "" : "s"} skipped.`;
                            if (result.errors.length) toast(`${summary} Some files could not be cleared: ${result.errors.slice(0, 3).join(" · ")}`, true);
                            else toast(summary);
                        });
                }, { ic: "trash", disabled: S.admin !== true }),
                h("span", { class: "spacer" }),
                h("span", { class: "muted" }, `${rows.length} run${rows.length === 1 ? "" : "s"} · times are server time (${tzLabel()})`)),
            h("div", { class: "panel-body help" }, "Only runs with retained log files are shown by default. Clearing log files keeps run-history summaries; select ‘Include history without log files’ to see them."),
            rows.length || running.length ? h("table", { class: "grid" },
                h("thead", {}, h("tr", {}, h("th", {}, "Started"), h("th", {}, "Job"), h("th", {}, "Trigger"), h("th", {}, "Result"), h("th", {}, "Duration"), h("th", {}, "Transferred"), h("th", {}))),
                h("tbody", {},
                    running.map(([id, r]) => h("tr", { class: "click", onclick: () => logModal({ id, ...r, status: "running" }) },
                        h("td", { class: "nowrap" }, fmtTime(r.start)), h("td", { class: "name" }, jobName(id)), h("td", {}, triggerLabel(r.trigger)),
                        h("td", { colspan: 3 }, progressView(r)), h("td", { class: "act" }, btn("View", null, { kind: "small" })))),
                    rows.slice(0, 300).map(r => h("tr", { class: r.logAvailable ? "click" : "", onclick: r.logAvailable ? () => logModal(r) : null },
                        h("td", { class: "nowrap" }, fmtTime(r.start)),
                        h("td", { class: "name" }, jobName(r.id)),
                        h("td", {}, triggerLabel(r.trigger)),
                        h("td", {}, resultBadge(r)),
                        h("td", { class: "nowrap" }, r.status === "skipped" ? "—" : fmtDur(r.end - r.start)),
                        h("td", { class: "sub" }, r.stats ? statsText(r.stats) : "—", r.stats?.lastError ? h("div", { class: "errline", title: r.stats.lastError }, r.stats.lastError) : null),
                        h("td", { class: "act" }, r.logAvailable ? btn("View", null, { kind: "small" }) : h("span", { class: "muted" }, "No log file")))))
            ) : h("div", { class: "empty" }, f.showHistory ? "No runs match these filters." : "No retained log files match these filters.")),
        changesPanel(),
        h("div", { class: "panel" }, h("div", { class: "panel-title" }, icon("log"), "Keep logs"), h("div", { class: "panel-body" }, Kit.logControls({ name: "Cloud Sync", helper: ["/usr/local/sbin/cockpit-cloud-sync-runner"], onChange: () => void load() }))),
    ];
};

/* Every change made to jobs and schedules, with who made it (also shown in Updates > Logs). */
function changesPanel() {
    if (S.changes === undefined && !S.busy.changes) {
        S.busy.changes = true;
        CS.changes(720).then(r => { S.changes = r.entries }, () => { S.changes = [] }).finally(() => { S.busy.changes = false; render() });
    }
    const list = S.changes || [];
    return h("div", { class: "panel" },
        h("div", { class: "panel-title" }, icon("log"), "Changes in the last 30 days"),
        list.length ? h("table", { class: "grid" }, h("tbody", {}, list.slice(0, 200).map(c => h("tr", {},
            h("td", { class: "nowrap" }, fmtTime(c.at)),
            h("td", {}, h("div", { class: "name" }, c.title.replace(/^Cloud Sync: /, "")), h("div", { class: "sub" }, c.user ? `by ${c.user}` : "")),
            h("td", { class: "act" }, btn("Details", () => {
                openModal({ title: c.title, saveLabel: null, render: () => [h("pre", { class: "logview change-log" }, "Loading…")] });
                CS.change(c.ref).then(r => { const pre = document.querySelector(".change-log"); if (pre) pre.textContent = r.text },
                    e => { const pre = document.querySelector(".change-log"); if (pre) pre.textContent = e.message });
            }, { kind: "small" }))))))
            : h("div", { class: "empty" }, S.busy.changes ? "Loading…" : "No changes in the last 30 days."));
}
const triggerLabel = t => ({ schedule: "Scheduled", manual: "Manual", dryrun: "Test run" }[t] || t);

function fmtLogLine(line) {
    let o;
    try { o = JSON.parse(line) } catch (_) { return { level: "info", text: line } }
    const time = (o.time || "").slice(11, 19);
    if (o.stats) {
        const s = o.stats;
        const pct = s.totalBytes ? ` (${Math.round(s.bytes / s.totalBytes * 100)}%)` : "";
        return {
            level: "stats", time,
            text: `Progress: ${fmtBytes(s.bytes)}${s.totalBytes ? " / " + fmtBytes(s.totalBytes) : ""}${pct}, ${s.transfers}/${s.totalTransfers || s.transfers} files, ${s.checks} checked, ${s.errors} errors${s.speed ? `, ${fmtBytes(s.speed)}/s` : ""}${s.eta ? `, ETA ${fmtDur(s.eta)}` : ""}`,
        };
    }
    return { level: (o.level || "info").toLowerCase(), time, text: `${o.object ? o.object + ": " : ""}${(o.msg || "").trim()}` };
}

function logModal(r) {
    const st = { text: null, err: "", n: 1000, errorsOnly: false, hideStats: true };
    const name = S.jobs?.find(j => j.id === r.id)?.name || r.id;
    let timer = null;
    async function fetch(redraw) {
        try { st.text = await CS.readLog(r.id, r.ts, st.n); st.err = "" } catch (e) { st.err = `Log file unavailable; it may have been cleared or expired. ${e.message}`; st.text = st.text || "" }
        redraw();
        if (r.status === "running" && S.status?.running[r.id]?.ts === r.ts) timer = setTimeout(() => fetch(redraw), 3000);
    }
    let started = false;
    openModal({
        title: `Log – ${name} – ${fmtTime(r.start)}`, size: "wide", saveLabel: null,
        onClose: () => clearTimeout(timer),
        actions: ctl => [
            checkIn(st, "errorsOnly", "Errors only", ctl.draw),
            checkIn(st, "hideStats", "Hide progress lines", ctl.draw),
            btn("Load more", () => { st.n *= 5; clearTimeout(timer); fetch(ctl.draw) }, { disabled: st.text !== null && st.text.split("\n").length < st.n }),
            btn("Refresh", () => { clearTimeout(timer); fetch(ctl.draw) }, { ic: "refresh" }),
        ],
        render: redraw => {
            if (!started) { started = true; fetch(redraw) }
            const head = h("div", { class: "row loghead" },
                r.status === "running" ? badge("Running", "info") : resultBadge(r),
                h("span", { class: "muted" }, triggerLabel(r.trigger)),
                r.end ? h("span", { class: "muted" }, `· ${fmtDur(r.end - r.start)}`) : null,
                r.stats ? h("span", { class: "muted" }, `· ${statsText(r.stats)}`) : null);
            if (st.err) return [head, h("div", { class: "banner bad" }, icon("warn"), h("div", { class: "txt" }, st.err))];
            if (st.text === null) return [head, loading()];
            let lines = st.text.split("\n").filter(Boolean).map(fmtLogLine);
            if (st.hideStats) {
                const lastStats = lines.filter(l => l.level === "stats").pop();
                lines = lines.filter(l => l.level !== "stats");
                if (lastStats) lines.push(lastStats);
            }
            if (st.errorsOnly) lines = lines.filter(l => l.level === "error" || l.level === "critical" || l.level === "warning");
            return [head, h("div", { class: "logview" }, lines.length ? lines.map(l => h("div", { class: `ll ${l.level}` },
                h("span", { class: "lt" }, l.time || ""), h("span", { class: "lv" }, l.level === "stats" ? "STATS" : l.level.toUpperCase()), h("span", { class: "lm" }, l.text)))
                : h("div", { class: "muted" }, st.errorsOnly ? "No errors in this part of the log." : "The log is empty."))];
        },
    });
}

/* ----- Settings ----- */

PAGES.settings = () => {
    const head = pageHead("Settings", "Alerts, the components Cloud Sync relies on, and where things are kept.");
    if (S.admin === false || !S.env) return [head, gate()[0]];
    const e = S.env;
    const P = CS.PATHS;
    const okb = (ok, yes, no) => ok ? badge(yes, "ok") : badge(no, "bad");
    const rcloneCmp = CS.compareVersions(e.rclone, S.versions.rclone);
    const versionText = (v, err, cmp) => err ? `Update check failed: ${err}` : !v ? "Not checked yet" :
        cmp === null ? `Latest: ${v} (installed version could not be compared)` :
        cmp < 0 ? `Update available: ${v}` : cmp === 0 ? `Up to date (${v})` : `Installed version is newer than ${v}`;
    return [head, errBanner("env"),
        h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("warn"), "Alerts"),
            h("div", { class: "panel-body" },
                h("p", {}, "When a backup or sync job fails, Updates' notifications can tell you, with the other plugins' alerts (Updates > Settings > Notifications)."),
                e.notify === false ? h("p", { class: "muted" }, "Updates' notification helper isn't installed; update Updates to add it.") : null,
                h("div", { class: "row" }, btn("Open Notifications", () => cockpit.jump("/cockpit-updates/settings"))))),
        h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("download"), "Export and import"),
            h("div", { class: "panel-body" },
                h("p", {}, "Save the backup and sync jobs to a file, to keep or to load on another server. Remotes' credentials aren't included: the file lists the remotes the jobs use, which must be set up on the other server with the same names."),
                Kit.settingsTransfer({ name: "Cloud Sync", plugin: "cloud-sync", filename: "cloud-sync-settings.json",
                    exportData: exportCloudSync, importData: importCloudSync, onDone: () => void load("jobs", "status"),
                    describe: d => `${d.jobs?.length ?? 0} ${d.jobs?.length === 1 ? "job" : "jobs"}`,
                    note: "Imported jobs start switched off, so nothing copies or deletes until you've checked each one and turned it on." }))),
        h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("gear"), "Components", h("span", { class: "spacer" }),
                btn(S.busy.versions ? "Checking…" : "Refresh versions", refreshVersions, { ic: "refresh", disabled: S.busy.versions })),
            h("table", { class: "grid" }, h("tbody", {},
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "rclone"), h("div", { class: "sub" }, "Transfers files to and from remotes")),
                    h("td", {}, e.rclone ? [okb(true, e.rclone), h("div", { class: "sub mono" }, e.rclonePath), h("div", { class: "sub" }, versionText(S.versions.rclone, S.versions.rcloneError, rcloneCmp))] : okb(false, "", "Not installed")),
                    h("td", { class: "act" }, h("div", { class: "row tight end" }, installButtons()))),
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "Cloud Sync web interface"), h("div", { class: "sub" }, "Installed, updated and removed with the other plugins")),
                    h("td", {}, badge(`Version ${CS.PLUGIN_VERSION}`, "ok")),
                    h("td", { class: "act" }, h("a", { href: "/cockpit-updates/plugins", onclick: e => { e.preventDefault(); cockpit.jump("/cockpit-updates/plugins") } }, "Updates → Plugins"))),
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "Job runner"), h("div", { class: "sub mono" }, P.RUNNER)),
                    h("td", {}, e.runner ? okb(e.runner === e.runnerWanted, `Version ${e.runner}`, `Version ${e.runner} – update available`) : okb(false, "", "Not installed")),
                    h("td", { class: "act" }, btn(e.setup ? "Reinstall" : "Set up", () => act("setup", e.setup ? CS.installRunner : CS.setup, "Job runner installed", "env", "jobs"), { disabled: S.busy.setup || S.admin !== true }))),
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "Cloud Sync schedules"), h("div", { class: "sub" }, "Controls Cloud Sync only, not other timers or cron jobs")),
                    h("td", {}, e.schedulePaused ? badge("Paused / disabled", "bad") : badge("Enabled", "ok"),
                        h("div", { class: "sub" }, "Pausing skips scheduled runs; manual runs remain available.")),
                    h("td", { class: "act" }, h("div", { class: "row tight end" },
                        btn(e.schedulePaused ? "Enable schedules" : "Pause and disable schedules",
                            () => act("pause", () => CS.setSchedulePaused(!e.schedulePaused), e.schedulePaused ? "Cloud Sync schedules enabled" : "Cloud Sync schedules paused", "env", "status"),
                            { disabled: !e.setup || S.busy.pause }),
                        btn("Stop running jobs", () => confirmModal("Stop running Cloud Sync jobs", "Stop all currently running Cloud Sync jobs? Already copied or deleted files will not be rolled back.", "Stop jobs", async () => {
                            await Promise.all(Object.keys(S.status?.running || {}).map(id => CS.stop(id)));
                            await load("status");
                        }), { disabled: !S.status || !Object.keys(S.status.running || {}).length })))),
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "Scheduler (systemd timers)"), h("div", { class: "sub mono" }, "cockpit-cloud-sync-job-*.timer")),
                    h("td", {}, h("span", { class: "row tight" }, h("span", { class: `dot ${e.cron === "active" ? "ok" : "bad"}` }), e.cron === "active" ? "Running" : "Not running",
                        h("span", { class: "muted" }, `· ${(e.timers || []).length} job${(e.timers || []).length === 1 ? "" : "s"} scheduled`))),
                    h("td", {})),
                h("tr", {},
                    h("td", {}, h("div", { class: "name" }, "Server time"), h("div", { class: "sub" }, "Used for all schedules")),
                    h("td", {}, `${fmtWall(toWall(nowSec()))} (${tzLabel()})`, Math.abs(e.clockSkew) > 120 ? h("div", { class: "sub" }, `This browser's clock is ${fmtDur(Math.abs(e.clockSkew))} off from the server.`) : null),
                    h("td", {}))))),
        h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("info"), "Good to know"),
            h("div", { class: "panel-body prose" },
                h("p", {}, "Jobs run as root, so they can read every shared folder. Each job only runs once at a time – a run that's due while the previous one is still going is skipped and logged."),
                h("p", {}, "You can run a job from a terminal with ", h("code", {}, `sudo ${P.RUNNER} run <job-id> manual`), ". Each job's id is part of its timer's name, as in ", h("code", {}, "systemctl list-timers 'cockpit-cloud-sync-job-*'"), "."),
                h("p", {}, "To restore from an encrypted remote on another machine you need its rclone config section and both passwords – keep a copy of ", h("code", {}, P.CONF), " somewhere safe."))),
        h("div", { class: "panel" },
            h("div", { class: "panel-title" }, icon("info"), "About"),
            h("table", { class: "grid" }, h("tbody", {}, [
                ["Remotes (rclone config)", P.CONF], ["Job definitions and arguments", P.JOBS],
                ["Schedules", "/etc/systemd/system/cockpit-cloud-sync-job-<job>.timer"], ["Run logs", `${P.LOGS}/<job>/`],
                ["Change records", `${P.LOGS}/*.json`], ["Run history", `${P.LIB}/history.tsv`], ["Root helper", P.RUNNER],
            ].map(([k, v]) => h("tr", {}, h("td", {}, k), h("td", { class: "mono" }, v)))))),
    ];
};

/* ---------------- boot ---------------- */

function applyTheme() {
    let style = "auto";
    try { style = localStorage.getItem("shell:style") || "auto" } catch (_) { }
    const dark = style === "dark" || (style === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", dark);
}

function route() {
    const p = cockpit.location.path[0];
    S.page = PAGES[p] ? p : "overview";
    render();
}

function watchSuperuser() {
    try {
        const proxy = cockpit.dbus(null, { bus: "internal" }).proxy("cockpit.Superuser", "/superuser");
        const update = () => {
            const was = S.admin;
            S.admin = proxy.Current === "init" ? null : proxy.Current !== "none";
            if (was !== S.admin) { runnerChecked = false; load() }
        };
        proxy.wait(update);
        proxy.addEventListener("changed", update);
    } catch (e) {
        console.warn("superuser state unavailable", e);
        S.admin = true;
        load();
    }
}

document.addEventListener("DOMContentLoaded", () => {
    applyTheme();
    window.addEventListener("storage", applyTheme);
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
    cockpit.addEventListener("locationchanged", route);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && S.admin) load("status") });
    cockpit.user().then(u => { S.self = u.name });
    route();
    watchSuperuser();
});
