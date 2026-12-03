(function () {
  // Look up an element on the page, but never return null. The browser may
  // briefly hold an older admin.html while it runs this newer script (or the
  // other way round) -- GitHub Pages lets files be cached for up to 10
  // minutes, separately for each file. A missing piece of UI should then
  // simply do nothing, rather than throw and stop the whole page loading.
  const byId = (id) => document.getElementById(id) || document.createElement("div");

  // The same goes for the shared helpers in widgets.js that the "preview at a
  // chosen time" feature uses: if an older widgets.js is still cached, fall
  // back to the real time rather than throwing.
  const previewNow_ = () => (typeof dashboardNow === "function" ? dashboardNow() : new Date());
  const setPreview_ = (d) => { if (typeof setPreviewTime === "function") setPreviewTime(d); };
  const formatPreview_ = (d) => (typeof formatPreviewTime === "function" ? formatPreviewTime(d) : d.toLocaleString());

  // SHA-256 of the admin password. This is a *soft* deterrent, not real
  // security -- anyone with the browser devtools open can bypass it. Real
  // protection for the write path comes from the GitHub token below, which
  // never leaves this browser's localStorage.
  const ADMIN_PASSWORD_HASH = "219ac378b211f0eec1ed1116f91d472389f828ad0bc4e86197521592676428cf";
  const SESSION_KEY = "cd_admin_authed";
  const TOKEN_KEY = "cd_gh_token";
  const REPO_KEY = "cd_gh_repo";
  const CONFIG_PATH = "config.json";
  const DEFAULT_REPO = "egonspengler24/classroom-dashboard";
  // Shown at the top of the page and in save errors, so it's easy to tell
  // which copy of the page someone is actually running (an already-open tab
  // keeps running old code until it's reloaded). Bump when fixing something.
  const ADMIN_VERSION = "2026-12-03.2";

  // ---------- Login ----------
  const loginWrap = byId("loginWrap");
  const adminWrap = byId("adminWrap");
  const loginForm = byId("loginForm");
  const loginPassword = byId("loginPassword");
  const loginError = byId("loginError");
  const logoutBtn = byId("logoutBtn");

  async function sha256Hex(text) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const hash = await sha256Hex(loginPassword.value);
    if (hash === ADMIN_PASSWORD_HASH) {
      sessionStorage.setItem(SESSION_KEY, "1");
      loginError.textContent = "";
      showAdmin();
    } else {
      loginError.textContent = "Incorrect password.";
    }
  });

  logoutBtn.addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    location.reload();
  });

  function showAdmin() {
    loginWrap.style.display = "none";
    adminWrap.style.display = "block";
    initAdmin();
    // Diagnostic extras come second and can never stop the page working.
    try {
      byId("adminVersion").textContent = `Page version ${ADMIN_VERSION}`;
      watchForNewVersion();
    } catch (err) {
      console.error(err);
    }
  }

  // A tab that's been open for a while keeps running the code it loaded, and
  // browsers may also hold older copies for several minutes after a change.
  // So compare the scripts this page loaded (the cached copies) with the
  // current ones on the server, and offer a one-click refresh if they differ.
  const WATCHED_FILES = ["assets/js/admin.js", "assets/js/widgets.js", "assets/css/style.css", "admin.html"];
  let watchingForNewVersion = false;

  async function newerVersionAvailable() {
    for (const file of WATCHED_FILES) {
      const [loaded, current] = await Promise.all([
        fetch(file, { cache: "force-cache" }).then((r) => r.text()),
        fetch(`${file}?_=${Date.now()}`, { cache: "no-store" }).then((r) => r.text()),
      ]);
      if (loaded !== current) return true;
    }
    return false;
  }

  function watchForNewVersion() {
    if (watchingForNewVersion) return;
    watchingForNewVersion = true;
    const banner = byId("updateBanner");
    const check = async () => {
      try {
        if (!banner.hidden || !(await newerVersionAvailable())) return;
        banner.hidden = false;
      } catch (err) {
        // Offline or similar: just try again next time.
      }
    };
    byId("updateNowBtn").addEventListener("click", async () => {
      byId("updateNowBtn").disabled = true;
      // Refresh the browser's stored copies first, so the reload really
      // picks up the new code rather than the old cached files.
      await Promise.all(WATCHED_FILES.concat(["assets/js/display.js"]).map((f) => fetch(f, { cache: "reload" }).catch(() => null)));
      location.reload();
    });
    setTimeout(check, 3000);
    setInterval(check, 5 * 60 * 1000);
    window.addEventListener("focus", check);
  }

  // ---------- Admin state ----------
  let configState = null;
  let adminInitialised = false;

  const classNameInput = byId("classNameInput");
  const gridColumnsInput = byId("gridColumnsInput");
  const pollIntervalInput = byId("pollIntervalInput");
  const textScaleInput = byId("textScaleInput");
  const previewBoard = byId("previewBoard");
  const widgetListEl = byId("widgetList");
  const addWidgetType = byId("addWidgetType");
  const addWidgetBtn = byId("addWidgetBtn");
  const saveConfigBtn = byId("saveConfigBtn");
  const reloadConfigBtn = byId("reloadConfigBtn");
  const saveStatus = byId("saveStatus");
  const ghToken = byId("ghToken");
  const ghRepo = byId("ghRepo");
  const saveTokenBtn = byId("saveTokenBtn");
  const forgetTokenBtn = byId("forgetTokenBtn");
  const tokenStatus = byId("tokenStatus");
  const previewClassName = byId("previewClassName");
  const previewMain = byId("previewMain");
  const previewClock = byId("previewClock");
  const previewAt = byId("previewAt");
  const previewPrev = byId("previewPrev");
  const previewNext = byId("previewNext");
  const previewNow = byId("previewNow");
  const previewOpen = byId("previewOpen");
  const previewTimeNote = byId("previewTimeNote");

  function initAdmin() {
    if (adminInitialised) return;
    adminInitialised = true;

    Object.entries(WidgetTypes).forEach(([key, def]) => {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = def.label;
      addWidgetType.appendChild(opt);
    });

    ghToken.value = localStorage.getItem(TOKEN_KEY) || "";
    ghRepo.value = localStorage.getItem(REPO_KEY) || DEFAULT_REPO;
    updateTokenStatus();

    saveTokenBtn.addEventListener("click", () => {
      localStorage.setItem(TOKEN_KEY, ghToken.value.trim());
      localStorage.setItem(REPO_KEY, ghRepo.value.trim());
      updateTokenStatus();
    });

    forgetTokenBtn.addEventListener("click", () => {
      localStorage.removeItem(TOKEN_KEY);
      ghToken.value = "";
      updateTokenStatus();
    });

    [classNameInput, gridColumnsInput, pollIntervalInput, textScaleInput].forEach((el) => {
      el.addEventListener("input", () => {
        if (!configState) return;
        configState.className = classNameInput.value;
        configState.gridColumns = parseInt(gridColumnsInput.value, 10) || 3;
        configState.pollIntervalSeconds = parseInt(pollIntervalInput.value, 10) || 45;
        configState.textScale = parseFloat(textScaleInput.value) || 1;
        updatePreview();
      });
    });

    let previewDataTimer = null;
    window.addEventListener("dashboard:data", () => {
      clearTimeout(previewDataTimer);
      previewDataTimer = setTimeout(updatePreview, 200);
    });

    widgetListEl.addEventListener("input", handleWidgetListChange);
    widgetListEl.addEventListener("change", handleWidgetListChange);
    widgetListEl.addEventListener("click", handleWidgetListClick);

    addWidgetBtn.addEventListener("click", () => {
      if (!configState) return;
      const type = addWidgetType.value;
      const def = WidgetTypes[type];
      if (!def) return;
      const maxOrder = configState.widgets.reduce((m, w) => Math.max(m, w.order || 0), 0);
      configState.widgets.push({
        id: `${type}-${Date.now()}`,
        type,
        title: def.label,
        enabled: true,
        colSpan: 1,
        rowSpan: 1,
        order: maxOrder + 1,
        schedule: { start: "", end: "" },
        settings: def.defaultSettings(),
      });
      renderWidgetList();
      updatePreview();
    });

    saveConfigBtn.addEventListener("click", saveConfig);
    reloadConfigBtn.addEventListener("click", loadConfig);

    // ---- Preview the board at a chosen date and time ----
    const pad2 = (n) => String(n).padStart(2, "0");
    // The value format <input type="datetime-local"> uses, in local time.
    const toInputValue = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

    function applyPreviewTime() {
      const value = previewAt.value;
      const when = value ? new Date(value) : null;
      setPreview_(when);
      previewOpen.hidden = !when;
      if (when) previewOpen.href = `index.html?at=${encodeURIComponent(value)}`;
      previewNow.disabled = !when;
      previewTimeNote.textContent = when
        ? `Showing the board as at ${formatPreview_(when)}. The clock keeps running from there. Weather always shows the real forecast.`
        : "";
      updatePreview();
    }
    function stepPreviewDay(days) {
      const base = previewAt.value ? new Date(previewAt.value) : previewNow_();
      base.setDate(base.getDate() + days);
      previewAt.value = toInputValue(base);
      applyPreviewTime();
    }
    previewAt.addEventListener("input", applyPreviewTime);
    previewPrev.addEventListener("click", () => stepPreviewDay(-1));
    previewNext.addEventListener("click", () => stepPreviewDay(1));
    previewNow.addEventListener("click", () => { previewAt.value = ""; applyPreviewTime(); });
    previewNow.disabled = true;

    loadConfig();

    // Widgets like weather fetch data asynchronously and don't trigger a
    // re-render themselves, so poll the preview to pick up such updates.
    setInterval(() => {
      if (configState) updatePreview();
    }, 5000);
  }

  function updateTokenStatus() {
    const hasToken = !!localStorage.getItem(TOKEN_KEY);
    tokenStatus.textContent = hasToken
      ? `Connected to ${localStorage.getItem(REPO_KEY) || DEFAULT_REPO}`
      : "No token saved yet -- Save will not work until you add one.";
  }

  async function loadConfig() {
    setStatus("Loading current configuration&hellip;", "info");
    try {
      const res = await fetch(`${CONFIG_PATH}?_=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      configState = await res.json();
      configState.widgets = configState.widgets || [];
      classNameInput.value = configState.className || "";
      gridColumnsInput.value = configState.gridColumns || 3;
      pollIntervalInput.value = configState.pollIntervalSeconds || 45;
      textScaleInput.value = String(configState.textScale || 1);
      if (!textScaleInput.value) textScaleInput.value = "1"; // a value that isn't one of the choices
      renderWidgetList();
      updatePreview();
      setStatus("Loaded current configuration.", "ok");
    } catch (err) {
      console.error(err);
      setStatus(`Couldn't load config.json: ${err.message}`, "err");
    }
  }

  function renderWidgetList() {
    widgetListEl.innerHTML = configState.widgets.map((w, i) => buildWidgetEditorHtml(w, i)).join("")
      || `<p class="hint">No widgets yet -- add one below.</p>`;

    // Widgets whose configuration is files rather than form fields (e.g.
    // Start of the Day) wire up their own interactivity here.
    configState.widgets.forEach((w, i) => {
      const typeDef = WidgetTypes[w.type];
      if (!typeDef?.initAdminForm) return;
      const fieldsEl = widgetListEl.children[i]?.querySelector(".widget-type-fields");
      if (fieldsEl) typeDef.initAdminForm(fieldsEl, createWidgetFormContext());
    });
  }

  function buildWidgetEditorHtml(widget, index) {
    const typeDef = WidgetTypes[widget.type];
    const typeLabel = typeDef ? typeDef.label : widget.type;
    const typeFieldsHtml = typeDef ? typeDef.renderAdminForm(widget.settings || {}) : `<p class="hint">Unknown widget type "${escapeHtml(widget.type)}".</p>`;
    return `
      <div class="widget-editor" data-widget-index="${index}">
        <div class="widget-editor-head">
          <strong>${escapeHtml(typeLabel)}</strong>
          <button type="button" class="btn-danger btn-small" data-action="delete-widget" data-widget-index="${index}">Remove</button>
        </div>
        <div class="row">
          <label class="field">
            <span>Title shown on board</span>
            <input type="text" data-role="title" value="${escapeHtml(widget.title || "")}">
          </label>
          <label class="field" style="max-width:120px;">
            <span>Columns wide</span>
            <input type="number" data-role="colSpan" min="1" max="6" value="${widget.colSpan || 1}">
          </label>
          <label class="field" style="max-width:120px;">
            <span>Rows tall</span>
            <input type="number" data-role="rowSpan" min="1" max="4" value="${widget.rowSpan || 1}">
          </label>
          <label class="field" style="max-width:100px;">
            <span>Order</span>
            <input type="number" data-role="order" value="${widget.order || 0}">
          </label>
        </div>
        <div class="row">
          <label class="field" style="max-width:180px;">
            <span>Show from (blank = always)</span>
            <input type="time" data-role="scheduleStart" value="${escapeHtml(widget.schedule?.start || "")}">
          </label>
          <label class="field" style="max-width:180px;">
            <span>Show until</span>
            <input type="time" data-role="scheduleEnd" value="${escapeHtml(widget.schedule?.end || "")}">
          </label>
          <label class="field" style="max-width:140px; display:flex; align-items:center; gap:8px; flex-direction:row;">
            <input type="checkbox" data-role="enabled" ${widget.enabled !== false ? "checked" : ""} style="width:auto;">
            <span style="margin:0;">Enabled</span>
          </label>
        </div>
        <div class="widget-type-fields">${typeFieldsHtml}</div>
      </div>
    `;
  }

  function handleWidgetListChange(e) {
    const container = e.target.closest(".widget-editor");
    if (!container) return;
    const idx = parseInt(container.dataset.widgetIndex, 10);
    const widget = configState.widgets[idx];
    if (!widget) return;
    syncWidgetFromDom(container, widget);
    updatePreview();
  }

  function handleWidgetListClick(e) {
    const btn = e.target.closest('[data-action="delete-widget"]');
    if (!btn) return;
    const idx = parseInt(btn.dataset.widgetIndex, 10);
    configState.widgets.splice(idx, 1);
    renderWidgetList();
    updatePreview();
  }

  function syncWidgetFromDom(container, widget) {
    widget.title = container.querySelector('[data-role="title"]').value;
    widget.enabled = container.querySelector('[data-role="enabled"]').checked;
    widget.colSpan = parseInt(container.querySelector('[data-role="colSpan"]').value, 10) || 1;
    widget.rowSpan = parseInt(container.querySelector('[data-role="rowSpan"]').value, 10) || 1;
    widget.order = parseInt(container.querySelector('[data-role="order"]').value, 10) || 0;
    widget.schedule = {
      start: container.querySelector('[data-role="scheduleStart"]').value || "",
      end: container.querySelector('[data-role="scheduleEnd"]').value || "",
    };
    const typeDef = WidgetTypes[widget.type];
    if (typeDef) widget.settings = typeDef.readAdminForm(container);
  }

  function updatePreview() {
    if (!configState) return;
    previewClassName.textContent = configState.className || "Our Class";
    previewMain.style.setProperty("--grid-columns", configState.gridColumns || 3);
    previewMain.style.gridTemplateColumns = `repeat(${configState.gridColumns || 3}, 1fr)`;
    // Same text scaling as the real board (screen width x "Text size").
    previewBoard.style.setProperty("--ui-scale", String(+(Math.max(1, window.innerWidth / 1920) * (Number(configState.textScale) > 0 ? Number(configState.textScale) : 1)).toFixed(3)));

    const now = previewNow_();
    previewClock.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const widgets = (configState.widgets || [])
      .filter((w) => w.enabled !== false)
      .filter((w) => widgetIsVisibleNow(w, now))
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    if (!widgets.length) {
      previewMain.innerHTML = `<div class="board-empty">No widgets to show right now.</div>`;
      return;
    }

    previewMain.innerHTML = widgets.map((w) => {
      const type = WidgetTypes[w.type];
      const body = type ? type.renderDisplay(w.settings || {}) : `<div class="widget-body">Unknown widget type: ${escapeHtml(w.type)}</div>`;
      const icon = type?.icon ? `<span class="widget-icon">${type.icon}</span>` : "";
      return `<section class="widget-card" style="grid-column: span ${Math.max(1, w.colSpan || 1)}; grid-row: span ${Math.max(1, w.rowSpan || 1)};">
        <h2 class="widget-title">${icon}<span>${escapeHtml(w.title || "")}</span></h2>
        ${body}
      </section>`;
    }).join("");
    if (typeof fitSotdText === "function") fitSotdText(previewMain);
  }

  function utf8ToBase64(str) {
    return btoa(unescape(encodeURIComponent(str)));
  }

  function githubRepo() {
    return (localStorage.getItem(REPO_KEY) || DEFAULT_REPO).trim();
  }

  function githubHeaders() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) throw new Error("Add and save a GitHub token above before saving.");
    return { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" };
  }

  // Shared write path for anything committed to the repo -- config.json
  // (text) and any widget's uploaded files (e.g. Start of the Day's images)
  // all go through this same GET-sha-then-PUT dance against the GitHub
  // Contents API. `base64Content` must already be base64-encoded.
  //
  // Every GitHub lookup here uses cache: "no-store". GitHub lets browsers
  // cache these API replies for 60 seconds, and the cached copy is shared
  // between requests for the same address, so without it a save that follows
  // soon after a read (or an earlier save) can be handed the wrong reply:
  // another request's file contents (no "sha" in them -> GitHub rejects the
  // save with "sha wasn't supplied") or an out-of-date sha.
  async function commitFileToRepo(path, base64Content, message) {
    const headers = githubHeaders();
    const apiBase = `https://api.github.com/repos/${githubRepo()}/contents/${path}`;
    const fail = (text) => new Error(`${text} (admin page ${ADMIN_VERSION})`);

    // The sha of the version being replaced (undefined if the file is new),
    // plus the HTTP status of the lookup for use in error messages. The
    // changing query string is belt and braces on top of no-store, in case
    // anything between the browser and GitHub (a school web filter, say)
    // caches replies regardless.
    async function currentSha() {
      const getRes = await fetch(`${apiBase}?ref=main&_=${Date.now()}`, { headers, cache: "no-store" });
      if (getRes.status === 404) return { sha: undefined, status: 404 };
      if (!getRes.ok) {
        throw fail(`Couldn't check the existing file (HTTP ${getRes.status}). Check the token and repo name.`);
      }
      const sha = (await getRes.json()).sha;
      if (typeof sha !== "string") throw fail("GitHub's reply didn't include the file's version. Please try again.");
      return { sha, status: getRes.status };
    }

    async function put(sha) {
      return fetch(apiBase, {
        method: "PUT",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ message, content: base64Content, sha, branch: "main" }),
      });
    }

    let lookup = await currentSha();
    let putRes = await put(lookup.sha);
    if (!putRes.ok && (putRes.status === 409 || putRes.status === 422)) {
      // The file changed (or appeared) between our lookup and the save, e.g.
      // someone else saved at the same moment. Look again and retry once.
      const first = await putRes.json().catch(() => ({}));
      if (/sha/i.test(first.message || "")) {
        lookup = await currentSha();
        putRes = await put(lookup.sha);
      } else {
        throw fail(first.message || `HTTP ${putRes.status}`);
      }
    }
    if (!putRes.ok) {
      const errJson = await putRes.json().catch(() => ({}));
      // Only a rejection about the file's version gets the extra detail about
      // what the lookup found; any other failure (a server error, a bad
      // token) is reported as GitHub said it.
      const aboutSha = /sha/i.test(errJson.message || "");
      const detail = aboutSha && lookup.sha === undefined
        ? ` Looking up ${path} found no existing file (HTTP ${lookup.status}), but GitHub says one is there.`
        : "";
      throw fail((errJson.message || `HTTP ${putRes.status}`) + detail);
    }
    return putRes.json();
  }

  // Removes a file from the repo (used to tidy away pictures nothing refers to
  // any more). A file that's already gone is not an error.
  async function deleteRepoFile(path, message) {
    const headers = githubHeaders();
    const apiBase = `https://api.github.com/repos/${githubRepo()}/contents/${path}`;
    const look = await fetch(`${apiBase}?ref=main&_=${Date.now()}`, { headers, cache: "no-store" });
    if (look.status === 404) return;
    if (!look.ok) throw new Error(`Couldn't check the file (HTTP ${look.status}).`);
    const sha = (await look.json()).sha;
    const res = await fetch(apiBase, {
      method: "DELETE",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ message, sha, branch: "main" }),
    });
    if (!res.ok && res.status !== 404) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.message || `HTTP ${res.status}`);
    }
  }

  // Last time a given path was actually changed, via the Commits API (the
  // Contents API doesn't expose this). Returns null if there's no token,
  // the file has no history, or the lookup fails for any reason.
  async function getFileLastCommitDate(path) {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) return null;
    try {
      const res = await fetch(
        `https://api.github.com/repos/${githubRepo()}/commits?path=${encodeURIComponent(path)}&sha=main&per_page=1&_=${Date.now()}`,
        { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, cache: "no-store" }
      );
      if (!res.ok) return null;
      const commits = await res.json();
      return commits[0]?.commit?.committer?.date || commits[0]?.commit?.author?.date || null;
    } catch {
      return null;
    }
  }

  // Current contents of a text file in the repo, or null if it doesn't exist
  // yet. With a token this asks the GitHub API (always up to date, which
  // matters so a second save within a minute of the first never starts from
  // a stale copy); without one it falls back to the published site.
  async function readRepoText(path) {
    const token = localStorage.getItem(TOKEN_KEY);
    const res = token
      ? await fetch(`https://api.github.com/repos/${githubRepo()}/contents/${path}?ref=main&_=${Date.now()}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github.raw+json" },
          cache: "no-store",
        })
      : await fetch(`${path}?_=${Date.now()}`, { cache: "no-store" });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }

  function createWidgetFormContext() {
    return {
      commitFile: commitFileToRepo,
      commitText: (path, text, message) => commitFileToRepo(path, utf8ToBase64(text), message),
      deleteFile: deleteRepoFile,
      readText: readRepoText,
      getLastCommitDate: getFileLastCommitDate,
      imageUrl: (path) => `${path}?_=${Date.now()}`,
    };
  }

  async function saveConfig() {
    if (!configState) return;
    setStatus("Saving&hellip;", "info");
    try {
      await commitFileToRepo(
        CONFIG_PATH,
        utf8ToBase64(JSON.stringify(configState, null, 2)),
        "Update dashboard config via admin page"
      );
      setStatus("Saved! The board will pick this up within about a minute.", "ok");
    } catch (err) {
      console.error(err);
      setStatus(`Save failed: ${err.message}`, "err");
    }
  }

  function setStatus(html, kind) {
    saveStatus.innerHTML = `<div class="status-msg ${kind}">${html}</div>`;
  }

  if (sessionStorage.getItem(SESSION_KEY) === "1") {
    showAdmin();
  }
})();
