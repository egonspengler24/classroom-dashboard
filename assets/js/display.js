(function () {
  const classNameEl = document.getElementById("className");
  const clockEl = document.getElementById("clock");
  const mainEl = document.getElementById("boardMain");

  // widgets.js provides dashboardNow()/setPreviewTime(); if the browser is
  // briefly holding an older widgets.js alongside this newer file, fall back
  // to the real time instead of failing to draw the board at all.
  const currentTime = () => (typeof dashboardNow === "function" ? dashboardNow() : new Date());

  let currentConfig = null;
  let lastConfigJson = null;
  const mountedWidgets = new Map(); // widget id -> { handle: { update?, dispose? }, settingsJson }

  // Text and spacing scale: 1 on a 1920px-wide screen, growing on bigger ones,
  // times the admin's "Text size" setting. The stylesheet multiplies its
  // capped sizes by this (--ui-scale), so a big display isn't stuck with sizes
  // chosen for a smaller one.
  function applyScale(config) {
    const auto = Math.max(1, window.innerWidth / 1920);
    const dial = Number(config?.textScale) > 0 ? Number(config.textScale) : 1;
    document.documentElement.style.setProperty("--ui-scale", String(+(auto * dial).toFixed(3)));
  }

  // SODA fits its Maths/English text to each panel (see fitSotdText).
  function fitText() {
    if (typeof fitSotdText === "function") fitSotdText(mainEl);
  }

  function updateClock() {
    const now = currentTime();
    const hh = now.getHours().toString().padStart(2, "0");
    const mm = now.getMinutes().toString().padStart(2, "0");
    clockEl.textContent = `${hh}:${mm}`;
  }

  function disposeWidget(id) {
    const mounted = mountedWidgets.get(id);
    if (mounted?.handle?.dispose) mounted.handle.dispose();
    mountedWidgets.delete(id);
  }

  function renderBoard(config) {
    classNameEl.textContent = config.className || "Our Class";
    document.documentElement.style.setProperty("--grid-columns", config.gridColumns || 3);
    applyScale(config);

    const now = currentTime();
    const widgets = (config.widgets || [])
      .filter((w) => w.enabled !== false)
      .filter((w) => widgetIsVisibleNow(w, now))
      .sort((a, b) => (a.order || 0) - (b.order || 0));

    if (!widgets.length) {
      mountedWidgets.forEach((_, id) => disposeWidget(id));
      mainEl.innerHTML = `<div class="board-empty">No widgets to show right now.</div>`;
      return;
    }

    const placeholder = mainEl.querySelector(".board-empty");
    if (placeholder) placeholder.remove();

    // Remove cards for widgets that are no longer visible (schedule ended,
    // deleted, disabled, etc.), disposing any live state (e.g. a running
    // countdown's interval) as we go.
    const desiredIds = new Set(widgets.map((w) => w.id));
    Array.from(mainEl.children).forEach((child) => {
      const id = child.dataset.widgetId;
      if (id && !desiredIds.has(id)) {
        disposeWidget(id);
        child.remove();
      }
    });

    widgets.forEach((w, index) => {
      const type = WidgetTypes[w.type];
      const colSpan = Math.max(1, w.colSpan || 1);
      const rowSpan = Math.max(1, w.rowSpan || 1);

      let card = Array.from(mainEl.children).find((el) => el.dataset.widgetId === w.id);
      if (!card) {
        card = document.createElement("section");
        card.className = "widget-card";
        card.dataset.widgetId = w.id;
        card.innerHTML = `<h2 class="widget-title"></h2>`;
        mainEl.appendChild(card);
      }
      card.style.gridColumn = `span ${colSpan}`;
      card.style.gridRow = `span ${rowSpan}`;
      card.style.order = index;

      const icon = type?.icon ? `<span class="widget-icon">${type.icon}</span>` : "";
      const safeTitle = (w.title || "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]));
      card.querySelector(".widget-title").innerHTML = `${icon}<span>${safeTitle}</span>`;

      if (type?.mount) {
        // Stateful widget: mount exactly once and leave its body alone after
        // that, so e.g. a running countdown or playing video survives the
        // board's periodic refresh. If its settings are edited, tell it (via
        // the optional update() it returned) rather than rebuilding it.
        const settingsJson = JSON.stringify(w.settings || {});
        const existing = mountedWidgets.get(w.id);
        if (!existing) {
          const body = document.createElement("div");
          card.appendChild(body);
          mountedWidgets.set(w.id, { handle: type.mount(body, w.settings || {}) || {}, settingsJson });
        } else if (existing.settingsJson !== settingsJson) {
          existing.settingsJson = settingsJson;
          if (existing.handle.update) existing.handle.update(w.settings || {});
        }
      } else {
        // Stateless widget: safe to fully rebuild the body every render.
        Array.from(card.children).forEach((child) => {
          if (!child.classList.contains("widget-title")) child.remove();
        });
        const bodyHtml = type ? type.renderDisplay(w.settings || {}) : `<div class="widget-body">Unknown widget type: ${w.type}</div>`;
        card.insertAdjacentHTML("beforeend", bodyHtml);
      }
    });
    fitText();
  }

  function reRenderIfVisibilityChanged() {
    // Widgets can enter/leave their scheduled time window between polls,
    // so re-run the visibility filter every tick even without new data.
    if (currentConfig) renderBoard(currentConfig);
  }

  async function fetchConfig() {
    try {
      const res = await fetch(`config.json?_=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const asString = JSON.stringify(json);
      currentConfig = json;
      if (asString !== lastConfigJson) {
        lastConfigJson = asString;
        renderBoard(json);
      }
    } catch (err) {
      console.error("Failed to load config.json", err);
      if (!currentConfig) {
        mainEl.innerHTML = `<div class="board-empty">Couldn't load the dashboard configuration. Retrying&hellip;</div>`;
      }
    }
  }

  // index.html?at=2026-12-01T10:00 shows the board as it will look at that
  // local date and time (the clock keeps running from there). A banner makes
  // it obvious this isn't the live board.
  function applyPreviewFromUrl() {
    const at = new URLSearchParams(location.search).get("at");
    if (!at) return;
    const when = new Date(at);
    if (isNaN(when) || typeof setPreviewTime !== "function") return;
    setPreviewTime(when);
    const banner = document.createElement("div");
    banner.className = "preview-banner";
    banner.innerHTML = `<span>Preview: showing the board as at <strong>${formatPreviewTime(when)}</strong>. Not live.</span> <a href="${location.pathname}">Back to live board</a>`;
    document.body.appendChild(banner);
  }

  // The admin page shows the board inside a frame (index.html?embed=1), shrunk
  // to fit. In that mode the board doesn't read config.json itself: it shows
  // whatever (unsaved) settings the admin page sends it, at the admin page's
  // chosen preview time, so the preview is exactly what the real board draws.
  const embedded = new URLSearchParams(location.search).has("embed");

  function startEmbedded() {
    document.documentElement.classList.add("embedded");
    window.addEventListener("message", (e) => {
      if (e.origin !== location.origin || e.source !== window.parent) return;
      const msg = e.data || {};
      if (msg.type !== "dashboard-preview-config" || !msg.config) return;
      if (typeof setPreviewTime === "function") {
        setPreviewTime(typeof msg.previewAt === "number" ? new Date(msg.previewAt) : null);
      }
      updateClock();
      currentConfig = msg.config;
      lastConfigJson = JSON.stringify(msg.config);
      renderBoard(msg.config);
    });
    if (window.parent !== window) {
      window.parent.postMessage({ type: "dashboard-preview-ready" }, location.origin);
    }
  }

  function start() {
    // Redraw as soon as a widget's data arrives (see notifyDashboardData in
    // widgets.js), instead of showing "Loading..." until the next 15s refresh.
    let dataTimer = null;
    window.addEventListener("dashboard:data", () => {
      clearTimeout(dataTimer);
      dataTimer = setTimeout(() => { if (currentConfig) renderBoard(currentConfig); }, 200);
    });
    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (!currentConfig) return;
        applyScale(currentConfig);
        fitText();
      }, 150);
    });
    updateClock();
    setInterval(updateClock, 1000);
    setInterval(reRenderIfVisibilityChanged, 15000);
    if (embedded) {
      startEmbedded();
      return;
    }
    applyPreviewFromUrl();
    updateClock();

    fetchConfig();
    const pollMs = 45000; // refreshed below once config loads with its own preferred interval
    let intervalHandle = setInterval(fetchConfig, pollMs);

    // Once we know the configured poll interval, restart the timer to match it.
    const checkInterval = setInterval(() => {
      if (currentConfig && currentConfig.pollIntervalSeconds) {
        clearInterval(intervalHandle);
        clearInterval(checkInterval);
        intervalHandle = setInterval(fetchConfig, currentConfig.pollIntervalSeconds * 1000);
      }
    }, 1000);
  }

  start();
})();
