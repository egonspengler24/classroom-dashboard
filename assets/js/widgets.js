/*
 * Widget registry shared by the display board (display.js) and the admin
 * editor (admin.js). To add a new widget type, add an entry here with:
 *   - label:            shown in the admin "add widget" dropdown
 *   - icon:             (optional) inline SVG string shown next to the title
 *   - defaultSettings(): fresh settings object for a newly-added widget
 *   - renderDisplay(settings): returns an HTML string for the board
 *   - renderAdminForm(settings): returns an HTML string of form fields
 *   - readAdminForm(container): reads the form fields back into a settings object
 *
 * Most widgets are stateless: renderDisplay() is called fresh on every poll
 * and its returned HTML fully replaces the widget's body. A widget that
 * needs to keep running state across those re-renders (e.g. a countdown
 * timer) should instead provide:
 *   - mount(container, settings): builds its own DOM into `container` once
 *     and wires up any interactivity/timers itself. display.js calls this
 *     exactly once per widget instance and never touches `container` again
 *     afterwards, so the widget's live state survives the board's periodic
 *     re-renders. May return `{ update(settings) {...}, dispose() {...} }`:
 *     update() is called when the widget's settings are edited in the admin
 *     page (so a change shows up without rebuilding the widget or losing
 *     its state), dispose() cleans up (e.g. clears an interval) if the widget
 *     is later removed or scheduled out.
 *     Such widgets should still provide renderDisplay() for the admin
 *     page's (non-interactive) live preview.
 *   - initAdminForm(container, ctx): for a widget whose configuration is
 *     files rather than form fields (e.g. Start of the Day's content),
 *     builds interactivity into the already-inserted renderAdminForm()
 *     markup. Called once per widget instance after admin.js renders the
 *     widget list. `ctx` provides `commitFile(path, base64Content, message)`,
 *     `commitText(path, text, message)`, `deleteFile(path, message)`, `readText(path)`
 *     (null if the file doesn't exist yet) and `getLastCommitDate(path)`, all backed by the
 *     GitHub API using the admin's saved token, plus `imageUrl(path)` (a
 *     cache-busted URL for previewing a file already published to the repo). Such a widget's
 *     readAdminForm() typically just returns {}, since nothing it manages
 *     is stored in config.json.
 * Nothing else in the app needs to change.
 */

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday"];
const DAY_LABELS = { monday: "Monday", tuesday: "Tuesday", wednesday: "Wednesday", thursday: "Thursday", friday: "Friday" };

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

// ---- "Now" for the dashboard, with preview support ----
//
// Everything a viewer would see change with the date or time (which day's
// content to show, widget schedules, the header clock) asks dashboardNow()
// rather than reading the clock directly. Normally that's just the real time,
// but the admin page's "preview the board at..." picker and the board's
// ?at=YYYY-MM-DDTHH:MM link shift it by a fixed offset, so the clock keeps
// running from the chosen moment. Real-time bookkeeping (cache expiry, "saved
// 3 minutes ago") deliberately keeps using the real clock.
const TimeTravel = { offsetMs: 0, active: false };

function dashboardNow() {
  return new Date(Date.now() + TimeTravel.offsetMs);
}

// Pass a Date to preview that moment, or null to go back to the real time.
function setPreviewTime(date) {
  if (date instanceof Date && !isNaN(date)) {
    TimeTravel.offsetMs = date.getTime() - Date.now();
    TimeTravel.active = true;
  } else {
    TimeTravel.offsetMs = 0;
    TimeTravel.active = false;
  }
}

function isPreviewingTime() {
  return TimeTravel.active;
}

// Tells the board that some widget's data has just arrived, so it can redraw
// straight away instead of showing "Loading..." until its next periodic
// refresh. (The board listens for this; if it doesn't, nothing is lost.)
function notifyDashboardData() {
  if (typeof window !== "undefined" && window.dispatchEvent) window.dispatchEvent(new Event("dashboard:data"));
}

function formatPreviewTime(date) {
  return date.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Small line-icon set shown next to each widget's title. Kept as plain
// inline SVG (currentColor stroke) so there's no external asset or font
// dependency and icons always match the widget-title color.
const HeaderIcons = {
  plate: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>`,
  speaker: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h2l5 4V5L6 9H4a1 1 0 0 0-1 1Z"/><path d="M15 8a4 4 0 0 1 0 8"/><path d="M18 5a8 8 0 0 1 0 14"/></svg>`,
  sunCloud: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="7" r="2.6"/><path d="M8 2.3v1M8 12v1M3 7h1M13 7h1M4.6 3.6l.7.7M11.4 3.6l-.7.7"/><path d="M9.5 16.5a4 4 0 0 1 .3-8 5 5 0 0 1 9 2.2 3.5 3.5 0 0 1-.8 6.8H9.5Z"/></svg>`,
  book: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-1.5-1.5-4-2-8-2v14c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2V4c-4 0-6.5.5-8 2Z"/><path d="M12 6v14"/></svg>`,
  timer: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2h6"/><path d="M12 2v2"/><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2"/></svg>`,
  play: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9.2v5.6l5-2.8z" fill="currentColor"/></svg>`,
  sunrise: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 18h16"/><path d="M6 15a6 6 0 0 1 12 0"/><path d="M12 4v3"/><path d="M4.5 8.5l1.8 1.8"/><path d="M19.5 8.5l-1.8 1.8"/></svg>`,
};

const WidgetTypes = {
  "announcements": {
    label: "Announcements",
    icon: HeaderIcons.speaker,

    defaultSettings() {
      return { items: [] };
    },

    renderDisplay(settings) {
      const items = Array.isArray(settings?.items) ? settings.items.filter((i) => i && i.trim()) : [];
      if (!items.length) {
        return `<div class="widget-body announcements-widget"><p class="announcements-empty">No announcements right now.</p></div>`;
      }
      const lis = items.map((i) => `<li>${escapeHtml(i)}</li>`).join("");
      return `<div class="widget-body announcements-widget"><ul class="announcements-list">${lis}</ul></div>`;
    },

    renderAdminForm(settings) {
      const items = Array.isArray(settings?.items) ? settings.items : [];
      return `
        <label class="field">
          <span>One announcement per line</span>
          <textarea data-field="items" rows="6" placeholder="Remember PE kits tomorrow!&#10;Book fair this Friday">${escapeHtml(items.join("\n"))}</textarea>
        </label>
      `;
    },

    readAdminForm(container) {
      const el = container.querySelector('[data-field="items"]');
      const items = (el ? el.value : "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      return { items };
    },
  },
};

// ---- Weather widget helpers ----

const WEATHER_CACHE = {}; // key `${lat},${lon}` -> { data, fetchedAt, error, inFlight }
const WEATHER_STALE_MS = 20 * 60 * 1000; // refetch after 20 min
const WEATHER_RETRY_MS = 5 * 60 * 1000; // back off 5 min after a failed fetch

function weatherCacheKey(lat, lon) {
  return `${lat},${lon}`;
}

function clampHour(value, fallback) {
  const n = Number.isFinite(value) ? value : fallback;
  return Math.min(23, Math.max(0, n));
}

function fetchWeatherIfNeeded(lat, lon) {
  const key = weatherCacheKey(lat, lon);
  const entry = WEATHER_CACHE[key];
  const now = Date.now();
  if (entry) {
    if (entry.inFlight) return;
    if (entry.data && now - entry.fetchedAt < WEATHER_STALE_MS) return;
    if (entry.error && now - entry.fetchedAt < WEATHER_RETRY_MS) return;
  }
  WEATHER_CACHE[key] = { ...(entry || {}), inFlight: true };
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,weathercode,is_day&timezone=${encodeURIComponent("Europe/London")}&forecast_days=1`;
  fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((json) => {
      WEATHER_CACHE[key] = { data: json, fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    })
    .catch((err) => {
      WEATHER_CACHE[key] = { error: String(err), fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    });
}

function weatherCategory(code) {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly-cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "thunderstorm";
  return "cloudy";
}

function weatherIconSvg(category, isDay) {
  const open = 'viewBox="0 0 48 48" width="36" height="36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"';
  switch (category) {
    case "clear":
      return isDay
        ? `<svg ${open}><circle cx="24" cy="24" r="10" fill="#f5a623"/><g stroke="#f5a623" stroke-width="3" stroke-linecap="round"><line x1="24" y1="2" x2="24" y2="9"/><line x1="24" y1="39" x2="24" y2="46"/><line x1="2" y1="24" x2="9" y2="24"/><line x1="39" y1="24" x2="46" y2="24"/><line x1="8" y1="8" x2="13" y2="13"/><line x1="35" y1="35" x2="40" y2="40"/><line x1="8" y1="40" x2="13" y2="35"/><line x1="35" y1="13" x2="40" y2="8"/></g></svg>`
        : `<svg ${open}><path d="M32 8a16 16 0 1 0 8 29.7A13 13 0 0 1 32 8z" fill="#9fb3c8"/></svg>`;
    case "partly-cloudy":
      return `<svg ${open}><circle cx="18" cy="17" r="8" fill="#f5a623"/><path d="M14 34a9 9 0 0 1 1-18 11 11 0 0 1 21 4 8 8 0 0 1-2 14H14z" fill="#c9d4de"/></svg>`;
    case "fog":
      return `<svg ${open}><g stroke="#aebccb" stroke-width="3" stroke-linecap="round"><line x1="6" y1="16" x2="42" y2="16"/><line x1="10" y1="24" x2="38" y2="24"/><line x1="6" y1="32" x2="42" y2="32"/></g></svg>`;
    case "rain":
      return `<svg ${open}><path d="M12 26a9 9 0 0 1 1-18 11 11 0 0 1 21 4 8 8 0 0 1-2 14H12z" fill="#9aa9b8"/><g stroke="#4a90d9" stroke-width="3" stroke-linecap="round"><line x1="16" y1="34" x2="13" y2="42"/><line x1="24" y1="34" x2="21" y2="42"/><line x1="32" y1="34" x2="29" y2="42"/></g></svg>`;
    case "snow":
      return `<svg ${open}><path d="M12 26a9 9 0 0 1 1-18 11 11 0 0 1 21 4 8 8 0 0 1-2 14H12z" fill="#b8c6d4"/><g stroke="#7fb3e0" stroke-width="3" stroke-linecap="round"><line x1="16" y1="34" x2="16" y2="42"/><line x1="24" y1="34" x2="24" y2="42"/><line x1="32" y1="34" x2="32" y2="42"/></g></svg>`;
    case "thunderstorm":
      return `<svg ${open}><path d="M12 24a9 9 0 0 1 1-18 11 11 0 0 1 21 4 8 8 0 0 1-2 14H12z" fill="#7c8ba1"/><polygon points="24,30 18,40 23,40 20,46 30,34 25,34" fill="#f5c542"/></svg>`;
    case "cloudy":
    default:
      return `<svg ${open}><path d="M12 34a9 9 0 0 1 1-18 11 11 0 0 1 21 4 8 8 0 0 1-2 14H12z" fill="#aebccb"/></svg>`;
  }
}

WidgetTypes.weather = {
  label: "Weather",
  icon: HeaderIcons.sunCloud,

  defaultSettings() {
    return { locationName: "Morecambe, UK", latitude: 54.07, longitude: -2.86, startHour: 8, endHour: 18 };
  },

  renderDisplay(settings) {
    const lat = settings?.latitude ?? 54.07;
    const lon = settings?.longitude ?? -2.86;
    const locationName = settings?.locationName || "Morecambe, UK";
    const startHour = clampHour(settings?.startHour, 8);
    const endHour = clampHour(settings?.endHour, 18);

    fetchWeatherIfNeeded(lat, lon);
    const entry = WEATHER_CACHE[weatherCacheKey(lat, lon)];

    if (!entry || (!entry.data && !entry.error)) {
      return `<div class="widget-body weather-widget"><p class="weather-status">Loading weather for ${escapeHtml(locationName)}&hellip;</p></div>`;
    }
    if (entry.error || !entry.data?.hourly?.time) {
      return `<div class="widget-body weather-widget"><p class="weather-status weather-error">Couldn't load weather right now.</p></div>`;
    }

    const hourly = entry.data.hourly;
    const slots = [];
    for (let h = startHour; h <= endHour; h += 2) {
      const idx = hourly.time.findIndex((t) => parseInt(t.slice(11, 13), 10) === h);
      if (idx === -1) continue;
      const temp = Math.round(hourly.temperature_2m[idx]);
      const category = weatherCategory(hourly.weathercode[idx]);
      const isDay = hourly.is_day ? hourly.is_day[idx] === 1 : true;
      slots.push(`<div class="weather-slot">
        <span class="weather-time">${h.toString().padStart(2, "0")}:00</span>
        <span class="weather-icon">${weatherIconSvg(category, isDay)}</span>
        <span class="weather-temp">${temp}&deg;</span>
      </div>`);
    }

    if (!slots.length) {
      return `<div class="widget-body weather-widget"><p class="weather-status">No forecast hours in that range.</p></div>`;
    }

    return `<div class="widget-body weather-widget">
      <p class="weather-location">${escapeHtml(locationName)}</p>
      <div class="weather-slots">${slots.join("")}</div>
    </div>`;
  },

  renderAdminForm(settings) {
    return `
      <label class="field">
        <span>Location name (label only)</span>
        <input type="text" data-field="locationName" value="${escapeHtml(settings?.locationName ?? "Morecambe, UK")}">
      </label>
      <div class="row">
        <label class="field">
          <span>Latitude</span>
          <input type="text" data-field="latitude" value="${escapeHtml(settings?.latitude ?? 54.07)}">
        </label>
        <label class="field">
          <span>Longitude</span>
          <input type="text" data-field="longitude" value="${escapeHtml(settings?.longitude ?? -2.86)}">
        </label>
      </div>
      <div class="row">
        <label class="field">
          <span>Start hour (0-22)</span>
          <input type="number" min="0" max="22" data-field="startHour" value="${settings?.startHour ?? 8}">
        </label>
        <label class="field">
          <span>End hour (0-23)</span>
          <input type="number" min="1" max="23" data-field="endHour" value="${settings?.endHour ?? 18}">
        </label>
      </div>
      <p class="hint">Weather data from Open-Meteo (no API key needed), refreshed roughly every 20 minutes.</p>
    `;
  },

  readAdminForm(container) {
    const get = (f) => container.querySelector(`[data-field="${f}"]`)?.value;
    return {
      locationName: get("locationName") || "Morecambe, UK",
      latitude: parseFloat(get("latitude")) || 54.07,
      longitude: parseFloat(get("longitude")) || -2.86,
      startHour: clampHour(parseInt(get("startHour"), 10), 8),
      endHour: clampHour(parseInt(get("endHour"), 10), 18),
    };
  },
};

// ---- Lunch menu (Red/Green/Blue) widget helpers ----

const LUNCH_MENU_URL = "data/lunch-menu.json";
const LUNCH_MENU_STALE_MS = 60 * 60 * 1000; // refetch at most once an hour
const LUNCH_MENU_RETRY_MS = 5 * 60 * 1000; // back off 5 min after a failed fetch
let LUNCH_MENU_CACHE = null; // { data, fetchedAt, error, inFlight }

function fetchLunchMenuIfNeeded() {
  const now = Date.now();
  if (LUNCH_MENU_CACHE) {
    if (LUNCH_MENU_CACHE.inFlight) return;
    if (LUNCH_MENU_CACHE.data && now - LUNCH_MENU_CACHE.fetchedAt < LUNCH_MENU_STALE_MS) return;
    if (LUNCH_MENU_CACHE.error && now - LUNCH_MENU_CACHE.fetchedAt < LUNCH_MENU_RETRY_MS) return;
  }
  LUNCH_MENU_CACHE = { ...(LUNCH_MENU_CACHE || {}), inFlight: true };
  fetch(`${LUNCH_MENU_URL}?_=${now}`, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      LUNCH_MENU_CACHE = { data, fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    })
    .catch((err) => {
      LUNCH_MENU_CACHE = { error: String(err), fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    });
}

// Works out which day-key (monday..friday, or null on a weekend) and which
// week of the repeating cycle applies to `date`, purely from the cycle's
// anchor date -- so it needs no stored "current week" and extrapolates
// indefinitely in both directions (before the anchor and beyond however
// many weeks are listed in the source document).
function lunchMenuForDate(cycle, date) {
  const dayKey = DAYS[date.getDay() - 1];
  if (!dayKey) return { dayKey: null, options: null };
  if (!cycle?.cycleAnchorDate || !Array.isArray(cycle.weeks) || !cycle.weeks.length) {
    return { dayKey, options: null };
  }
  const anchor = new Date(`${cycle.cycleAnchorDate}T00:00:00`);
  const todayMidnight = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const anchorMidnight = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  const diffDays = Math.round((todayMidnight - anchorMidnight) / 86400000);
  const cycleWeeks = cycle.cycleLengthWeeks || cycle.weeks.length;
  const weeksSinceAnchor = Math.floor(diffDays / 7);
  const weekIndex = ((weeksSinceAnchor % cycleWeeks) + cycleWeeks) % cycleWeeks;
  return { dayKey, options: cycle.weeks[weekIndex]?.[dayKey] || null };
}

const LUNCH_OPTION_COLORS = ["red", "green", "blue"];

WidgetTypes["dinner-menu"] = {
  label: "What's for Lunch",
  icon: HeaderIcons.plate,

  defaultSettings() {
    return {};
  },

  renderDisplay() {
    fetchLunchMenuIfNeeded();
    const entry = LUNCH_MENU_CACHE;

    if (!entry || (!entry.data && !entry.error)) {
      return `<div class="widget-body dinner-widget"><p class="dinner-status">Loading today's menu&hellip;</p></div>`;
    }
    if (entry.error) {
      return `<div class="widget-body dinner-widget"><p class="dinner-status dinner-error">Couldn't load the lunch menu.</p></div>`;
    }

    const { dayKey, options } = lunchMenuForDate(entry.data, dashboardNow());
    if (!dayKey) {
      return `<div class="widget-body dinner-widget"><p class="dinner-empty">No school lunch today &mdash; enjoy the weekend! 🎉</p></div>`;
    }
    if (!options) {
      return `<div class="widget-body dinner-widget"><p class="dinner-status dinner-error">No menu set for ${DAY_LABELS[dayKey]}.</p></div>`;
    }

    const rows = LUNCH_OPTION_COLORS.map((color) => {
      const text = options[color] && options[color].trim();
      if (!text) return "";
      return `<div class="dinner-option dinner-option-${color}">
        <span class="dinner-option-badge">${color.charAt(0).toUpperCase()}${color.slice(1)}</span>
        <span class="dinner-option-text">${escapeHtml(text)}</span>
      </div>`;
    }).join("");

    return `<div class="widget-body dinner-widget">
      <p class="dinner-day-heading">${DAY_LABELS[dayKey]}</p>
      <div class="dinner-options">${rows}</div>
    </div>`;
  },

  renderAdminForm() {
    return `<p class="hint">No setup needed &mdash; each day's Red/Green/Blue choices are read automatically from <code>data/lunch-menu.json</code> in the repo, based on a repeating 3-week cycle. To update the menu, edit that file on GitHub.</p>`;
  },

  readAdminForm() {
    return {};
  },
};

// ---- Word of the Week widget helpers ----

const WORD_LIST_URL = "data/word-of-the-week.json";
const WORD_LIST_STALE_MS = 60 * 60 * 1000; // refetch at most once an hour
const WORD_LIST_RETRY_MS = 5 * 60 * 1000; // back off 5 min after a failed fetch
let WORD_LIST_CACHE = null; // { data, fetchedAt, error, inFlight }

function fetchWordListIfNeeded() {
  const now = Date.now();
  if (WORD_LIST_CACHE) {
    if (WORD_LIST_CACHE.inFlight) return;
    if (WORD_LIST_CACHE.data && now - WORD_LIST_CACHE.fetchedAt < WORD_LIST_STALE_MS) return;
    if (WORD_LIST_CACHE.error && now - WORD_LIST_CACHE.fetchedAt < WORD_LIST_RETRY_MS) return;
  }
  WORD_LIST_CACHE = { ...(WORD_LIST_CACHE || {}), inFlight: true };
  fetch(`${WORD_LIST_URL}?_=${now}`, { cache: "no-store" })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      WORD_LIST_CACHE = { data, fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    })
    .catch((err) => {
      WORD_LIST_CACHE = { error: String(err), fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    });
}

// ISO-8601 week number (1-53), so the chosen word changes every Monday and
// is identical across every device without needing any shared "current
// word" state -- it's purely a function of the date and the word list.
function isoWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

WidgetTypes["word-of-the-week"] = {
  label: "Word of the Week",
  icon: HeaderIcons.book,

  defaultSettings() {
    return {};
  },

  renderDisplay() {
    fetchWordListIfNeeded();
    const entry = WORD_LIST_CACHE;

    if (!entry || (!entry.data && !entry.error)) {
      return `<div class="widget-body word-widget"><p class="word-status">Loading word of the week&hellip;</p></div>`;
    }
    if (entry.error || !Array.isArray(entry.data) || !entry.data.length) {
      return `<div class="widget-body word-widget"><p class="word-status word-error">Couldn't load the word list.</p></div>`;
    }

    const list = entry.data;
    const item = list[isoWeekNumber(dashboardNow()) % list.length];

    return `<div class="widget-body word-widget">
      <p class="word-headline">${escapeHtml(item.word || "")}</p>
      ${item.definition ? `<p class="word-definition">${escapeHtml(item.definition)}</p>` : ""}
      ${item.example ? `<p class="word-example">&ldquo;${escapeHtml(item.example)}&rdquo;</p>` : ""}
    </div>`;
  },

  renderAdminForm() {
    return `<p class="hint">No setup needed &mdash; a new word is chosen automatically every week from <code>data/word-of-the-week.json</code> in the repo, cycling through the list. To change the vocabulary, edit that file on GitHub.</p>`;
  },

  readAdminForm() {
    return {};
  },
};

// ---- Countdown widget helpers ----

const COUNTDOWN_DEFAULT_PRESETS = [60, 120, 180, 300, 420]; // 1:00, 2:00, 3:00, 5:00, 7:00

// "00:00" (zero-padded minutes) for the big digital readout.
function formatCountdownFull(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m.toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
}

// "1:00" (no leading zero on minutes) for the small preset buttons.
function formatCountdownShort(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toString().padStart(2, "0")}`;
}

function parseCountdownInput(str, fallbackSeconds) {
  const match = /^(\d{1,3}):([0-5]?\d)$/.exec(String(str ?? "").trim());
  if (!match) return fallbackSeconds;
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
}

function countdownPresets(settings) {
  return Array.isArray(settings?.presets) && settings.presets.length === 5
    ? settings.presets
    : COUNTDOWN_DEFAULT_PRESETS;
}

WidgetTypes.countdown = {
  label: "Countdown Timer",
  icon: HeaderIcons.timer,

  defaultSettings() {
    return { presets: [...COUNTDOWN_DEFAULT_PRESETS] };
  },

  // Static snapshot, used only for the admin page's live preview -- the
  // real interactive version is built by mount() below.
  renderDisplay(settings) {
    const buttons = countdownPresets(settings)
      .map((secs) => `<span class="countdown-preset countdown-preset-static">${formatCountdownShort(secs)}</span>`)
      .join("");
    return `<div class="widget-body countdown-widget">
      <div class="countdown-display">00:00</div>
      <div class="countdown-presets">${buttons}</div>
    </div>`;
  },

  renderAdminForm(settings) {
    const inputs = countdownPresets(settings)
      .map((secs, i) => `
        <label class="field" style="max-width:110px;">
          <span>Button ${i + 1}</span>
          <input type="text" data-field="preset.${i}" value="${escapeHtml(formatCountdownShort(secs))}" placeholder="M:SS">
        </label>
      `)
      .join("");
    return `
      <div class="row">${inputs}</div>
      <p class="hint">Each button is minutes:seconds, e.g. <code>2:00</code> or <code>0:30</code>. Tapping a button on the board instantly starts (or restarts) the countdown from that value.</p>
    `;
  },

  readAdminForm(container) {
    const presets = [0, 1, 2, 3, 4].map((i) => {
      const el = container.querySelector(`[data-field="preset.${i}"]`);
      return parseCountdownInput(el?.value, COUNTDOWN_DEFAULT_PRESETS[i]);
    });
    return { presets };
  },

  // Built once by display.js and left alone on every later re-render, so
  // an in-progress countdown survives the board's periodic refresh.
  mount(container, settings) {
    container.className = "widget-body countdown-widget";
    container.innerHTML = `
      <div class="countdown-display">00:00</div>
      <div class="countdown-presets"></div>
    `;
    const presetsEl = container.querySelector(".countdown-presets");

    function renderPresets(s) {
      presetsEl.innerHTML = countdownPresets(s)
        .map((secs) => `<button type="button" class="countdown-preset" data-seconds="${secs}">${formatCountdownShort(secs)}</button>`)
        .join("") + `<button type="button" class="countdown-reset" title="Reset" aria-label="Reset">&#8635;</button>`;
    }
    renderPresets(settings);

    const displayEl = container.querySelector(".countdown-display");
    let intervalHandle = null;
    let endTime = null;

    function render(totalSeconds) {
      displayEl.textContent = formatCountdownFull(totalSeconds);
    }

    function stop(resetDisplay) {
      if (intervalHandle) clearInterval(intervalHandle);
      intervalHandle = null;
      endTime = null;
      container.classList.remove("countdown-running", "countdown-done");
      if (resetDisplay) render(0);
    }

    function tick() {
      const remainingMs = endTime - Date.now();
      const remaining = Math.max(0, Math.round(remainingMs / 1000));
      render(remaining);
      if (remainingMs <= 0) {
        clearInterval(intervalHandle);
        intervalHandle = null;
        container.classList.remove("countdown-running");
        container.classList.add("countdown-done");
      }
    }

    function start(totalSeconds) {
      if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return;
      stop(false);
      endTime = Date.now() + totalSeconds * 1000;
      container.classList.add("countdown-running");
      container.classList.remove("countdown-done");
      tick();
      intervalHandle = setInterval(tick, 250);
    }

    // One listener for the whole row, so the buttons can be rebuilt freely.
    presetsEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".countdown-preset");
      if (btn) start(parseInt(btn.dataset.seconds, 10));
      else if (e.target.closest(".countdown-reset")) stop(true);
    });

    return {
      // Called by the board when the buttons are edited in the admin page.
      // Only the buttons change; a countdown already running carries on.
      update(newSettings) {
        renderPresets(newSettings);
      },
      dispose() {
        if (intervalHandle) clearInterval(intervalHandle);
      },
    };
  },
};

// ---- Start of the Day (SODA) widget ----
//
// Always shows the same three activities: Maths, English (words) and a
// Picture challenge. Unlike most widgets its content lives in files under
// data/sotd/ rather than in config.json, and each activity is edited from its
// own section of the admin form, which saves straight to GitHub:
//   maths.md      "# Maths", then a dd.mm.yy line for each day with that day's
//                 questions underneath. Markdown, but it pastes cleanly from Word.
//   words.json    { "monday": "word, word, word", ... "thursday": "..." }
//   pictures.json { days: { "2026-12-07": { file, caption, updatedAt } } } plus the images
//                 in data/sotd/pictures/: one picture per school date, chosen in advance
//   picture.json  the older single picture shown every day; still used until
//                 pictures.json exists, so nothing disappears before the new setup is used

const SOTD_DIR = "data/sotd";
const SOTD_MATHS_PATH = `${SOTD_DIR}/maths.md`;
const SOTD_WORDS_PATH = `${SOTD_DIR}/words.json`;
const SOTD_PICTURES_PATH = `${SOTD_DIR}/pictures.json`;
const SOTD_LEGACY_PICTURE_PATH = `${SOTD_DIR}/picture.json`;
const SOTD_WORD_DAYS = ["monday", "tuesday", "wednesday", "thursday"]; // no Friday words
const SOTD_WORDS_SHOWN = 3;
const SOTD_STALE_MS = 2 * 60 * 1000; // re-check the data files at most this often
const SOTD_CACHE = {}; // path -> { data?, missing?, error?, fetchedAt, inFlight }

// Chunky filled icons for the three activity headers, plus two small ones
// for the English instructions.
const SotdIcons = {
  maths: `<svg viewBox="0 0 48 48" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" aria-hidden="true"><path d="M14 7.5v13M7.5 14h13"/><path d="M28 14h13"/><path d="M8.5 29.5l11 11M19.5 29.5l-11 11"/><path d="M28 35h13"/><circle cx="34.5" cy="29" r="2" fill="#fff" stroke="none"/><circle cx="34.5" cy="41" r="2" fill="#fff" stroke="none"/></svg>`,
  english: `<svg viewBox="0 0 48 48" aria-hidden="true"><text x="24" y="31" text-anchor="middle" font-family="Trebuchet MS, Arial Rounded MT Bold, Arial, sans-serif" font-weight="800" font-size="21" fill="#fff">Abc</text><path d="M9 38h30" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>`,
  picture: `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="6.5" y="9.5" width="35" height="29" rx="5" stroke="#fff" stroke-width="3.2"/><circle cx="31" cy="19" r="3.6" fill="#fff"/><path d="M10 36l9-11 6 7 4-4 9 8z" fill="#fff"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l1.6-5.6L16.6 3.4l4 4L8.6 19.4z" fill="#f6b73c" stroke="#14213d" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.6 5.4l4 4" stroke="#14213d" stroke-width="1.6"/><path d="M3 21l1.6-5.6 4 4z" fill="#ffe4c4" stroke="#14213d" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  speech: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4.5h16a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-8l-5 4v-4H4a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z" fill="#fff" stroke="#14213d" stroke-width="1.6" stroke-linejoin="round"/><circle cx="8" cy="10.7" r="1.2" fill="#14213d"/><circle cx="12" cy="10.7" r="1.2" fill="#14213d"/><circle cx="16" cy="10.7" r="1.2" fill="#14213d"/></svg>`,
};

// Loads one of the data files with a short-lived cache, in the same style as
// the weather / word-of-the-week widgets: the first render shows "loading",
// and the board's periodic re-render picks the data up once it has arrived.
// A 404 isn't an error -- it just means that file hasn't been created yet.
function sotdLoad(path, kind) {
  const entry = SOTD_CACHE[path];
  const now = Date.now();
  if (entry && (entry.inFlight || now - entry.fetchedAt < SOTD_STALE_MS)) return entry;
  const pending = { ...(entry || {}), inFlight: true, fetchedAt: entry ? entry.fetchedAt : 0 };
  SOTD_CACHE[path] = pending;
  fetch(`${path}?_=${now}`, { cache: "no-store" })
    .then(async (res) => {
      if (res.status === 404) return { missing: true };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { data: kind === "json" ? await res.json() : await res.text() };
    })
    .then((result) => {
      SOTD_CACHE[path] = { ...result, fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    })
    .catch((err) => {
      // Keep showing any data we already had; just note the failure.
      SOTD_CACHE[path] = { ...(SOTD_CACHE[path] || {}), error: String(err), fetchedAt: Date.now(), inFlight: false };
      notifyDashboardData();
    });
  return pending;
}

function sotdPad2(n) {
  return String(n).padStart(2, "0");
}

function sotdFormatDate(date) {
  return `${sotdPad2(date.getDate())}.${sotdPad2(date.getMonth() + 1)}.${sotdPad2(date.getFullYear() % 100)}`;
}

function sotdTodayKey(date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

// A day's heading in the maths file: just a dd.mm.yy date on its own line.
// Tolerant of how it arrives -- plain text pasted from Word, **bold**, a
// "## " heading, a leading weekday ("Monday 30.11.26"), - or / separators,
// a 4-digit year, or a trailing colon.
const SOTD_DATE_LINE = /^\s*(?:#{1,6}\s*)?(?:[*_]{1,3}\s*)?(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+)?(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})\s*(?:[*_]{1,3})?\s*:?\s*$/i;
// Bullets / numbers a pasted Word list leaves at the start of each question.
const SOTD_LIST_MARKER = /^\s*(?:\d+[.)]|[-*•·▪])\s+/;

function sotdDateKey(d, m, y) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return (y < 100 ? 2000 + y : y) * 10000 + m * 100 + d;
}

// Reads the maths file into { days: Map(dateKey -> { label, questions[] }),
// hasHeading }. Everything between one date line and the next is that day's
// questions, one per non-blank line.
function sotdParseMaths(text) {
  const lines = String(text ?? "").replace(/ /g, " ").replace(/\r\n?/g, "\n").split("\n");
  const isMathsHeading = (l) => /^\s*(?:#\s+)?(?:[*_]{1,3}\s*)?maths\s*(?:[*_]{1,3})?\s*$/i.test(l);
  const isTopHeading = (l) => /^\s*#\s+\S/.test(l);

  let start = lines.findIndex(isMathsHeading);
  const hasHeading = start !== -1;
  start = hasHeading ? start + 1 : 0;
  let end = lines.length;
  if (hasHeading) {
    for (let i = start; i < lines.length; i++) {
      if (isTopHeading(lines[i])) { end = i; break; } // a different "# Heading" ends the maths section
    }
  }

  const days = new Map();
  let current = null;
  for (let i = start; i < end; i++) {
    const m = lines[i].match(SOTD_DATE_LINE);
    const key = m ? sotdDateKey(+m[1], +m[2], +m[3]) : null;
    if (key) {
      current = { label: `${sotdPad2(+m[1])}.${sotdPad2(+m[2])}.${sotdPad2(+m[3] % 100)}`, questions: [] };
      days.set(key, current);
    } else if (current) {
      const q = lines[i].replace(/^\s*#{1,6}\s*/, "").replace(SOTD_LIST_MARKER, "").replace(/\s+/g, " ").trim();
      if (q) current.questions.push(q);
    }
  }
  return { days, hasHeading };
}

// Escapes a question, supports **bold**, and turns a run of underscores (a
// blank in a number sequence, e.g. "10, 20, __, 40") into a drawn-in gap.
function sotdQuestionHtml(text) {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/_{2,}/g, '<span class="sotd-blank"></span>');
}

function sotdParseWords(str) {
  return String(str ?? "").split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
}

function sotdPanel(kind, subject, icon, bodyHtml) {
  return `<section class="sotd-panel sotd-${kind}">
    <header class="sotd-panel-head"><span class="sotd-badge">${icon}</span><span class="sotd-subject">${subject}</span></header>
    <div class="sotd-panel-body">${bodyHtml}</div>
  </section>`;
}

// What to show in a panel whose data file hasn't arrived (or doesn't exist).
function sotdPlaceholder(entry, missingText, errorText) {
  if (entry.data !== undefined) return null;
  if (entry.missing) return `<p class="sotd-note">${missingText}</p>`;
  if (entry.error) return `<p class="sotd-note sotd-note-error">${errorText}</p>`;
  return `<p class="sotd-note">Loading&hellip;</p>`;
}

function sotdMathsBody(entry, now) {
  const placeholder = sotdPlaceholder(entry, "No Maths challenges have been added yet.", "Couldn't load the Maths challenge.");
  if (placeholder) return placeholder;
  const day = sotdParseMaths(entry.data).days.get(sotdTodayKey(now));
  if (!day || !day.questions.length) {
    return `<p class="sotd-note">There's no Maths challenge for today (${sotdFormatDate(now)}) yet.</p>`;
  }
  const items = day.questions.map((q) => `<li><span class="sotd-q">${sotdQuestionHtml(q)}</span></li>`).join("");
  return `<ol class="sotd-questions">${items}</ol>`;
}

function sotdEnglishBody(entry, dayKey) {
  if (!SOTD_WORD_DAYS.includes(dayKey)) {
    return `<p class="sotd-note">No new words today.</p>`;
  }
  const placeholder = sotdPlaceholder(entry, "No words have been added yet.", "Couldn't load today's words.");
  if (placeholder) return placeholder;
  const words = sotdParseWords(entry.data?.[dayKey]).slice(0, SOTD_WORDS_SHOWN);
  if (!words.length) return `<p class="sotd-note">No words have been set for today yet.</p>`;
  const chips = words.map((w) => `<li>${escapeHtml(w)}</li>`).join("");
  return `<ul class="sotd-words">${chips}</ul>
    <ul class="sotd-instructions">
      <li><span class="sotd-ico">${SotdIcons.pencil}</span>Write each word 3 times.</li>
      <li><span class="sotd-ico">${SotdIcons.speech}</span>Can you put these words in a sentence?</li>
    </ul>`;
}

function sotdDateIso(date) {
  return `${date.getFullYear()}-${sotdPad2(date.getMonth() + 1)}-${sotdPad2(date.getDate())}`;
}

// A file name from pictures.json, relative to data/sotd/: letters, digits,
// . _ - and folders, never ".." -- so a bad entry can't point anywhere else.
function sotdSafeFile(file) {
  const f = String(file || "");
  return /^[\w.\-]+(\/[\w.\-]+)*$/.test(f) && !f.includes("..") ? f : "";
}

function sotdPictureHtml(src, caption) {
  const text = String(caption || "").trim();
  const shown = text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
  return `<div class="sotd-picture"><img src="${src}" alt="${escapeHtml(shown)}" onerror="handleSotdPictureError(this)"></div>
    ${shown ? `<p class="sotd-draw">Draw: <strong>${escapeHtml(shown)}</strong></p>` : ""}`;
}

// Today's picture. pictures.json holds one picture per school date, chosen in
// advance. Until it exists the older single picture (picture.json) is shown
// every day, so nothing disappears before the new setup has been used.
function sotdPictureBody(pictures, legacy, now) {
  if (pictures.data !== undefined) {
    const day = pictures.data?.days?.[sotdDateIso(now)];
    const file = sotdSafeFile(day?.file);
    if (!file) return `<p class="sotd-note">No Picture Challenge today.</p>`;
    return sotdPictureHtml(`${SOTD_DIR}/${file}?v=${encodeURIComponent(day.updatedAt || "")}`, day.caption);
  }
  if (pictures.missing) {
    const placeholder = sotdPlaceholder(legacy, "No Picture Challenge has been set yet.", "Couldn't load the Picture Challenge.");
    if (placeholder) return placeholder;
    const file = sotdSafeFile(legacy.data?.file);
    if (!file) return `<p class="sotd-note">No Picture Challenge has been set yet.</p>`;
    return sotdPictureHtml(`${SOTD_DIR}/${file}?v=${encodeURIComponent(legacy.data.updatedAt || "")}`, legacy.data.topic);
  }
  return sotdPlaceholder(pictures, "", "Couldn't load the Picture Challenge.");
}

// Makes the Maths and English text as large as will fit its panel, whatever
// size the widget has been given and however big the screen is. The
// stylesheet's size is only the starting point: it grows the panel's font
// until the content would overflow, then settles on the largest size that
// fits. Called by the board and the admin preview after each draw.
function fitSotdText(root) {
  (root || document).querySelectorAll(".sotd-maths .sotd-panel-body, .sotd-english .sotd-panel-body").forEach((body) => {
    // "Loading..." and "nothing set yet" messages keep the stylesheet's size.
    if (!body.querySelector(".sotd-questions, .sotd-words")) {
      body.style.fontSize = "";
      return;
    }
    const fits = (px) => {
      body.style.fontSize = `${px}px`;
      return body.scrollHeight <= body.clientHeight + 1 && body.scrollWidth <= body.clientWidth + 1;
    };
    let lo = 10;
    let hi = Math.max(lo + 1, Math.min(body.clientWidth / 6, body.clientHeight / 4, 150));
    if (fits(hi)) return; // plenty of room: use the biggest size we allow
    if (!fits(lo)) return; // can't fit even at the smallest size
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    body.style.fontSize = `${lo.toFixed(1)}px`;
  });
}

function handleSotdPictureError(imgEl) {
  const box = imgEl.closest(".sotd-picture");
  if (box) box.innerHTML = `<p class="sotd-note sotd-note-error">The picture couldn't be loaded.</p>`;
}

function sotdRelativeTime(iso) {
  if (!iso) return { text: "Never uploaded", cls: "stale" };
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return { text: "Updated just now", cls: "fresh" };
  if (mins < 60) return { text: `Updated ${mins} min${mins === 1 ? "" : "s"} ago`, cls: "fresh" };
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return { text: `Updated ${hrs} hour${hrs === 1 ? "" : "s"} ago`, cls: "fresh" };
  const days = Math.floor(hrs / 24);
  if (days === 1) return { text: "Updated yesterday", cls: "aging" };
  if (days < 14) return { text: `Updated ${days} days ago`, cls: "aging" };
  return { text: `Updated ${days} days ago`, cls: "stale" };
}

function sotdSavedText(iso) {
  if (!iso) return { text: "Not saved yet", cls: "stale" };
  const rel = sotdRelativeTime(iso);
  return { text: rel.text.replace(/^Updated/, "Last saved"), cls: rel.cls };
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] || "");
    reader.onerror = () => reject(reader.error || new Error("Couldn't read the file"));
    reader.readAsDataURL(file);
  });
}

// Gets a chosen, pasted or dragged-in picture ready for the board: scaled down
// (a phone photo can be many megabytes, which would be a slow download on the
// smart board and a bulky file to keep) and saved as PNG if that stays small,
// which keeps drawings crisp, or as JPEG otherwise. Transparent areas become
// white. Returns { blob, ext }.
async function sotdPrepareImage(file) {
  if (!file || !String(file.type).startsWith("image/")) throw new Error("that isn't a picture file.");
  if (file.size > 40 * 1024 * 1024) throw new Error("that picture is too large (over 40 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch (err) {
      throw new Error("this browser couldn't read that picture. Try saving it as a JPEG or PNG first.");
    }
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("that picture has no size, so it can't be shown.");

    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(img, 0, 0, canvas.width, canvas.height);

    const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
    let blob = null;
    if (file.type !== "image/jpeg") {
      blob = await toBlob("image/png");
      if (blob && blob.size > 600 * 1024) blob = null; // too heavy for a PNG: use a JPEG
    }
    if (!blob) blob = await toBlob("image/jpeg", 0.88);
    if (!blob) throw new Error("this browser couldn't prepare that picture.");
    return { blob, ext: blob.type === "image/png" ? "png" : "jpg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A picture dropped from another web page arrives as an address rather than a
// file, so fetch it. Some sites don't allow that; the error says what to do.
async function sotdFileFromDrop(dt) {
  const direct = [...(dt.files || [])].find((f) => String(f.type).startsWith("image/"));
  if (direct) return direct;
  let url = (dt.getData("text/uri-list") || "").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("#")) || "";
  if (!url) {
    const m = (dt.getData("text/html") || "").match(/<img[^>]+src=["']([^"']+)["']/i);
    if (m) url = m[1];
  }
  if (!/^(https?|data):/i.test(url)) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("bad reply");
    const blob = await res.blob();
    if (!String(blob.type).startsWith("image/")) return null;
    return new File([blob], "dragged-picture", { type: blob.type });
  } catch (err) {
    throw new Error("That website doesn't let its picture be copied across. Right-click the picture and choose Copy image, then click this day and paste (Ctrl+V), or save it and use Choose picture.");
  }
}

WidgetTypes["start-of-day"] = {
  label: "Start of the Day",
  icon: HeaderIcons.sunrise,

  defaultSettings() {
    return {};
  },

  renderDisplay() {
    const now = dashboardNow();
    const dayKey = DAYS[now.getDay() - 1];
    if (!dayKey) {
      return `<div class="widget-body sotd-widget"><p class="sotd-empty">No activities today &mdash; enjoy the weekend! 🎉</p></div>`;
    }
    const maths = sotdMathsBody(sotdLoad(SOTD_MATHS_PATH, "text"), now);
    const english = sotdEnglishBody(sotdLoad(SOTD_WORDS_PATH, "json"), dayKey);
    const pictures = sotdLoad(SOTD_PICTURES_PATH, "json");
    // Looked up alongside pictures.json (not after it) so the older picture
    // appears at once if the new file doesn't exist yet.
    const legacy = pictures.data === undefined ? sotdLoad(SOTD_LEGACY_PICTURE_PATH, "json") : null;
    const picture = sotdPictureBody(pictures, legacy, now);
    return `<div class="widget-body sotd-widget"><div class="sotd-panels">
      ${sotdPanel("maths", "Maths", SotdIcons.maths, maths)}
      ${sotdPanel("english", "English", SotdIcons.english, english)}
      ${sotdPanel("picture-panel", "Pictures", SotdIcons.picture, picture)}
    </div></div>`;
  },

  // Static skeleton; initAdminForm() fills it in and wires up the buttons.
  renderAdminForm() {
    const wordRows = SOTD_WORD_DAYS.map((d) => `
      <label class="sotd-words-row">
        <span class="sotd-words-day">${DAY_LABELS[d]}</span>
        <input type="text" data-word-day="${d}" placeholder="e.g. volcano, lava, erupt" autocomplete="off">
        <span class="sotd-count" data-count="${d}"></span>
      </label>
    `).join("");

    return `
      <div class="sotd-admin">
        <p class="hint">The board always shows three activities: <strong>Maths</strong>, <strong>English</strong> and a <strong>Picture</strong> challenge. Each section below saves on its own, straight to GitHub, as soon as you click its button.</p>

        <section class="sotd-admin-section">
          <h4 class="sotd-admin-h"><span class="sotd-admin-badge maths">${SotdIcons.maths}</span>Maths</h4>
          <p class="hint">Start with <code># Maths</code>, then put each day's date as <code>dd.mm.yy</code> on its own line with that day's questions underneath, one per line. You can paste straight in from Word.</p>
          <textarea rows="14" data-role="mathsText" spellcheck="false" placeholder="# Maths&#10;&#10;30.11.26&#10;24 + 1 =&#10;36 - 1 =&#10;10, 20, __, 40"></textarea>
          <p class="sotd-check" data-role="mathsCheck">Loading&hellip;</p>
          <div class="sotd-actions">
            <button type="button" class="btn-primary btn-small" data-role="mathsSave">Save Maths</button>
            <span class="sotd-saved" data-role="mathsSaved"></span>
          </div>
        </section>

        <section class="sotd-admin-section">
          <h4 class="sotd-admin-h"><span class="sotd-admin-badge english">${SotdIcons.english}</span>English: words</h4>
          <p class="hint">Separate the words with commas. The board shows the first three for each day. There are no words on Fridays.</p>
          ${wordRows}
          <div class="sotd-actions">
            <button type="button" class="btn-primary btn-small" data-role="wordsSave">Save words</button>
            <span class="sotd-saved" data-role="wordsSaved"></span>
          </div>
        </section>

        <section class="sotd-admin-section" data-role="picSection">
          <h4 class="sotd-admin-h"><span class="sotd-admin-badge picture">${SotdIcons.picture}</span>Pictures</h4>
          <p class="hint">Choose a picture for each school day, in advance if you like, using the arrows to move between weeks. A day with no picture shows &ldquo;No Picture Challenge today&rdquo;. To add one: <strong>Choose picture&hellip;</strong>, or <strong>drag</strong> a picture onto the day (from your computer or straight from another web page), or copy an image (right-click &rarr; Copy image), <strong>click the day</strong> and press Ctrl+V (Cmd+V on a Mac). Each is saved straight away and shrunk automatically so it loads quickly. The caption, if you add one, shows as &ldquo;Draw: &hellip;&rdquo;. Please only use pictures you're allowed to use in school. Pictures more than 12 weeks old are tidied away automatically.</p>
          <div class="pic-week-nav">
            <button type="button" class="btn-secondary btn-small" data-role="picPrev">&larr; Previous week</button>
            <strong data-role="picWeekLabel"></strong>
            <button type="button" class="btn-secondary btn-small" data-role="picNext">Next week &rarr;</button>
            <button type="button" class="btn-secondary btn-small" data-role="picThis">This week</button>
            <button type="button" class="btn-secondary btn-small" data-role="picWhole" title="Pick up to five pictures; they fill Monday to Friday in file-name order">Choose a whole week&hellip;</button>
          </div>
          <div class="pic-days" data-role="picDays"><p class="sotd-form-status">Loading&hellip;</p></div>
          <p class="sotd-check" data-role="picStatus"></p>
          <div data-role="picLegacy"></div>
        </section>
        </section>
      </div>
    `;
  },

  // Nothing here is stored in config.json: the three sections above commit
  // their own files.
  readAdminForm() {
    return {};
  },

  initAdminForm(container, ctx) {
    const $ = (selector) => container.querySelector(selector);

    const showSaved = (el, iso) => {
      const s = sotdSavedText(iso);
      el.textContent = s.text;
      el.className = `sotd-saved ${s.cls}`;
    };
    const showMessage = (el, text, cls) => {
      el.textContent = text;
      el.className = `sotd-saved ${cls}`;
    };

    // ---- Maths ----
    const mathsText = $('[data-role="mathsText"]');
    const mathsCheck = $('[data-role="mathsCheck"]');
    const mathsSave = $('[data-role="mathsSave"]');
    const mathsSaved = $('[data-role="mathsSaved"]');

    function updateMathsCheck() {
      const setCheck = (text, cls) => { mathsCheck.textContent = text; mathsCheck.className = `sotd-check ${cls}`; };
      if (!mathsText.value.trim()) return setCheck("Nothing here yet.", "warn");
      const { days } = sotdParseMaths(mathsText.value);
      if (!days.size) return setCheck("No dates found yet. Put each date as dd.mm.yy on its own line.", "bad");
      const keys = [...days.keys()].sort((a, b) => a - b);
      const empty = keys.filter((k) => !days.get(k).questions.length).map((k) => days.get(k).label);
      const today = new Date();
      const todayDay = days.get(sotdTodayKey(today));
      let text = `${days.size} day${days.size === 1 ? "" : "s"} found, ${days.get(keys[0]).label} to ${days.get(keys[keys.length - 1]).label}. `;
      text += todayDay && todayDay.questions.length
        ? `Today (${sotdFormatDate(today)}) has ${todayDay.questions.length} question${todayDay.questions.length === 1 ? "" : "s"}.`
        : `Nothing for today (${sotdFormatDate(today)}).`;
      if (empty.length) text += ` No questions under ${empty.join(", ")}.`;
      setCheck(text, empty.length ? "warn" : todayDay ? "ok" : "warn");
    }

    mathsText.addEventListener("input", updateMathsCheck);
    mathsSave.addEventListener("click", async () => {
      mathsSave.disabled = true;
      showMessage(mathsSaved, "Saving…", "aging");
      try {
        const text = mathsText.value.replace(/\s+$/, "") + "\n";
        await ctx.commitText(SOTD_MATHS_PATH, text, "Update Start of the Day maths challenges");
        showSaved(mathsSaved, new Date().toISOString());
      } catch (err) {
        showMessage(mathsSaved, `Save failed: ${err.message}`, "stale");
      } finally {
        mathsSave.disabled = false;
      }
    });

    (async () => {
      try {
        const text = await ctx.readText(SOTD_MATHS_PATH);
        if (text !== null) mathsText.value = text;
      } catch (err) {
        showMessage(mathsSaved, `Couldn't load the current file: ${err.message}`, "stale");
      }
      updateMathsCheck();
      showSaved(mathsSaved, await ctx.getLastCommitDate(SOTD_MATHS_PATH));
    })();

    // ---- English: words ----
    const wordInputs = {};
    SOTD_WORD_DAYS.forEach((d) => { wordInputs[d] = $(`[data-word-day="${d}"]`); });
    const wordsSave = $('[data-role="wordsSave"]');
    const wordsSaved = $('[data-role="wordsSaved"]');

    function updateWordCount(day) {
      const n = sotdParseWords(wordInputs[day].value).length;
      const el = $(`[data-count="${day}"]`);
      el.textContent = n === 0 ? "" : n === SOTD_WORDS_SHOWN ? `${n} words ✓`
        : n < SOTD_WORDS_SHOWN ? `${n} word${n === 1 ? "" : "s"}: add ${SOTD_WORDS_SHOWN - n} more`
        : `${n} words: only the first ${SOTD_WORDS_SHOWN} are shown`;
    }
    SOTD_WORD_DAYS.forEach((d) => wordInputs[d].addEventListener("input", () => updateWordCount(d)));

    wordsSave.addEventListener("click", async () => {
      wordsSave.disabled = true;
      showMessage(wordsSaved, "Saving…", "aging");
      try {
        const words = {};
        SOTD_WORD_DAYS.forEach((d) => { words[d] = sotdParseWords(wordInputs[d].value).join(", "); });
        await ctx.commitText(SOTD_WORDS_PATH, JSON.stringify(words, null, 2) + "\n", "Update Start of the Day words");
        showSaved(wordsSaved, new Date().toISOString());
      } catch (err) {
        showMessage(wordsSaved, `Save failed: ${err.message}`, "stale");
      } finally {
        wordsSave.disabled = false;
      }
    });

    (async () => {
      try {
        const text = await ctx.readText(SOTD_WORDS_PATH);
        const saved = text ? JSON.parse(text) : {};
        SOTD_WORD_DAYS.forEach((d) => { wordInputs[d].value = saved[d] || ""; updateWordCount(d); });
      } catch (err) {
        showMessage(wordsSaved, `Couldn't load the current words: ${err.message}`, "stale");
      }
      showSaved(wordsSaved, await ctx.getLastCommitDate(SOTD_WORDS_PATH));
    })();

    // ---- Pictures: one per school date, chosen in advance ----
    const picSection = $('[data-role="picSection"]');
    const picDaysEl = $('[data-role="picDays"]');
    const picWeekLabel = $('[data-role="picWeekLabel"]');
    const picStatus = $('[data-role="picStatus"]');
    const picLegacy = $('[data-role="picLegacy"]');
    const PIC_KEEP_DAYS = 84; // pictures older than this are tidied away automatically

    const pad = (n) => String(n).padStart(2, "0");
    const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const mondayOf = (d) => {
      const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
      return x;
    };

    let weekStart = mondayOf(dashboardNow());
    let pictures = { days: {} }; // last known contents of pictures.json
    let legacyMeta = null; // the older single picture, while that's still what the board shows
    const localPreviews = {}; // date -> blob URL of a picture just saved, shown before the site has republished
    let queue = Promise.resolve();
    // Saves touch one shared file (pictures.json), so run them one at a time.
    const enqueue = (job) => {
      const run = queue.then(job);
      queue = run.catch(() => {});
      return run;
    };

    const setPicStatus = (text, cls) => { picStatus.textContent = text; picStatus.className = `sotd-check ${cls || ""}`; };
    const cardOf = (el) => (el && el.closest ? el.closest(".pic-day") : null);
    const say = (card, text, cls) => {
      const s = card && card.querySelector("[data-state]");
      if (s) { s.textContent = text; s.className = `pic-state ${cls || ""}`; }
    };

    function weekDates() {
      return DAYS.map((_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d; });
    }

    function renderWeek() {
      const today = isoDate(dashboardNow());
      const dates = weekDates();
      picWeekLabel.textContent = `Week of Monday ${dates[0].toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
      picDaysEl.innerHTML = dates.map((d, i) => {
        const key = isoDate(d);
        const entry = pictures.days[key];
        const file = sotdSafeFile(entry && entry.file);
        const src = localPreviews[key] || (file ? ctx.imageUrl(`${SOTD_DIR}/${file}`) : "");
        const isToday = key === today;
        return `<div class="pic-day${isToday ? " is-today" : ""}" tabindex="0" data-date="${key}">
          <div class="pic-day-head">
            <strong>${DAY_LABELS[DAYS[i]]}</strong>
            <span>${escapeHtml(d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }))}${isToday ? ' <em class="pic-today">Today</em>' : ""}</span>
          </div>
          <div class="pic-thumb">${src ? `<img src="${src}" alt="">` : `<p class="sotd-form-status">No picture</p>`}</div>
          <input type="text" class="pic-caption" placeholder="Caption (optional)" maxlength="80" value="${escapeHtml((entry && entry.caption) || "")}" ${file ? "" : "disabled"}>
          <div class="pic-actions">
            <button type="button" class="btn-secondary btn-small" data-act="choose">${file ? "Replace&hellip;" : "Choose picture&hellip;"}</button>
            ${file ? `<button type="button" class="btn-danger btn-small" data-act="remove">Remove</button>` : ""}
          </div>
          <span class="pic-state" data-state></span>
        </div>`;
      }).join("");
    }

    // Reads pictures.json fresh, applies one change, and writes it back, so a
    // save never starts from a stale copy. Also tidies away pictures older than
    // PIC_KEEP_DAYS, and deletes any picture file that nothing refers to any
    // more (only ones this tool created, in data/sotd/pictures/), whichever
    // kind of save caused it.
    async function updatePictures(mutator) {
      const text = await ctx.readText(SOTD_PICTURES_PATH);
      let data = {};
      if (text) {
        try { data = JSON.parse(text) || {}; }
        catch (err) { throw new Error("pictures.json couldn't be read, so nothing was changed."); }
      }
      if (!data.days || typeof data.days !== "object") data.days = {};
      const before = new Set(Object.values(data.days).map((d) => d && d.file));
      mutator(data);
      const cutoff = isoDate(new Date(Date.now() - PIC_KEEP_DAYS * 86400000));
      Object.keys(data.days).forEach((k) => { if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k < cutoff) delete data.days[k]; });
      await ctx.commitText(SOTD_PICTURES_PATH, JSON.stringify(data, null, 2) + "\n", "Update Start of the Day pictures");
      const after = new Set(Object.values(data.days).map((d) => d && d.file));
      const orphans = [...before].filter((f) => f && !after.has(f) && /^pictures\/\d{4}-\d{2}-\d{2}\.(png|jpg)$/.test(f));
      pictures = data;
      legacyMeta = null; // pictures.json exists now, so the board uses it
      renderLegacy();
      await deleteOrphans(orphans);
      return data;
    }

    async function deleteOrphans(orphans) {
      for (const f of orphans) {
        try { await ctx.deleteFile(`${SOTD_DIR}/${f}`, "Remove a Start of the Day picture that is no longer used"); }
        catch (err) { /* harmless: just an unused file left behind */ }
      }
    }

    async function setPicture(dateKey, file) {
      const card = picDaysEl.querySelector(`[data-date="${dateKey}"]`);
      try {
        say(card, "Preparing…", "aging");
        const { blob, ext } = await sotdPrepareImage(file);
        const previewUrl = URL.createObjectURL(blob);
        const thumb = card && card.querySelector(".pic-thumb");
        if (thumb) thumb.innerHTML = `<img src="${previewUrl}" alt="">`; // show it straight away
        say(card, "Saving…", "aging");
        const caption = card ? card.querySelector(".pic-caption").value.trim() : "";
        await enqueue(async () => {
          const fileName = `pictures/${dateKey}.${ext}`;
          await ctx.commitFile(`${SOTD_DIR}/${fileName}`, await readFileAsBase64(blob), `Update Start of the Day picture for ${dateKey}`);
          await updatePictures((data) => {
            const previous = data.days[dateKey];
            data.days[dateKey] = { file: fileName, caption: caption || (previous && previous.caption) || "", updatedAt: new Date().toISOString() };
          });
        });
        localPreviews[dateKey] = previewUrl;
        renderWeek();
        say(picDaysEl.querySelector(`[data-date="${dateKey}"]`), "Saved just now", "fresh");
      } catch (err) {
        renderWeek();
        say(picDaysEl.querySelector(`[data-date="${dateKey}"]`), `Couldn't save: ${err.message}`, "stale");
      }
    }

    async function removePicture(dateKey) {
      const card = picDaysEl.querySelector(`[data-date="${dateKey}"]`);
      say(card, "Removing…", "aging");
      try {
        await enqueue(() => updatePictures((data) => { delete data.days[dateKey]; }));
        delete localPreviews[dateKey];
        renderWeek();
        say(picDaysEl.querySelector(`[data-date="${dateKey}"]`), "Removed", "aging");
      } catch (err) {
        say(card, `Couldn't remove: ${err.message}`, "stale");
      }
    }

    async function saveCaption(dateKey, caption) {
      const card = picDaysEl.querySelector(`[data-date="${dateKey}"]`);
      say(card, "Saving…", "aging");
      try {
        await enqueue(() => updatePictures((data) => { if (data.days[dateKey]) data.days[dateKey].caption = caption; }));
        say(card, "Caption saved", "fresh");
      } catch (err) {
        say(card, `Couldn't save: ${err.message}`, "stale");
      }
    }

    function renderLegacy() {
      if (!legacyMeta) { picLegacy.innerHTML = ""; return; }
      const file = sotdSafeFile(legacyMeta.file);
      picLegacy.innerHTML = `<div class="pic-legacy">
        ${file ? `<img src="${ctx.imageUrl(`${SOTD_DIR}/${file}`)}" alt="">` : ""}
        <div>
          <strong>The board is currently showing one picture every day:</strong> ${escapeHtml(legacyMeta.topic || "")}.<br>
          That's the earlier single-picture setting. As soon as you save a picture for any day above, the board switches to the days you choose.
          <button type="button" class="btn-secondary btn-small" data-role="picLegacyUse">Use this picture on every day of the week shown</button>
        </div>
      </div>`;
    }

    // ---- wiring ----
    picDaysEl.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      const key = cardOf(btn).dataset.date;
      if (btn.dataset.act === "remove") return removePicture(key);
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = "image/*";
      picker.onchange = () => { if (picker.files[0]) setPicture(key, picker.files[0]); };
      picker.click();
    });
    picDaysEl.addEventListener("change", (e) => {
      if (e.target.classList && e.target.classList.contains("pic-caption")) saveCaption(cardOf(e.target).dataset.date, e.target.value.trim());
    });
    ["dragenter", "dragover"].forEach((evt) => picDaysEl.addEventListener(evt, (e) => {
      const card = cardOf(e.target);
      if (!card) return;
      e.preventDefault();
      card.classList.add("drag-over");
    }));
    picDaysEl.addEventListener("dragleave", (e) => { const card = cardOf(e.target); if (card) card.classList.remove("drag-over"); });
    picDaysEl.addEventListener("drop", async (e) => {
      const card = cardOf(e.target);
      if (!card) return;
      e.preventDefault();
      card.classList.remove("drag-over");
      try {
        const file = await sotdFileFromDrop(e.dataTransfer);
        if (!file) return say(card, "That doesn't look like a picture.", "stale");
        setPicture(card.dataset.date, file);
      } catch (err) {
        say(card, err.message, "stale");
      }
    });
    // Ctrl+V / Cmd+V: pastes a copied image into the day that was clicked
    // (or whose caption box is active). Ordinary text pastes are left alone.
    picSection.addEventListener("paste", (e) => {
      const images = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => String(f.type).startsWith("image/"));
      if (!images.length) return;
      const card = cardOf(e.target);
      e.preventDefault();
      if (!card) return setPicStatus("Click a day first, then paste.", "warn");
      setPicStatus("", "");
      setPicture(card.dataset.date, images[0]);
    });

    $('[data-role="picPrev"]').addEventListener("click", () => { weekStart.setDate(weekStart.getDate() - 7); renderWeek(); });
    $('[data-role="picNext"]').addEventListener("click", () => { weekStart.setDate(weekStart.getDate() + 7); renderWeek(); });
    $('[data-role="picThis"]').addEventListener("click", () => { weekStart = mondayOf(dashboardNow()); renderWeek(); });
    $('[data-role="picWhole"]').addEventListener("click", () => {
      const picker = document.createElement("input");
      picker.type = "file";
      picker.accept = "image/*";
      picker.multiple = true;
      picker.onchange = async () => {
        const files = [...picker.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        if (files.length > 5) setPicStatus("Only the first five pictures were used: they fill Monday to Friday.", "warn");
        const dates = weekDates();
        for (let i = 0; i < Math.min(5, files.length); i++) await setPicture(isoDate(dates[i]), files[i]);
      };
      picker.click();
    });
    picLegacy.addEventListener("click", async (e) => {
      if (!e.target.closest('[data-role="picLegacyUse"]') || !legacyMeta) return;
      const meta = legacyMeta;
      const keys = weekDates().map(isoDate);
      setPicStatus("Saving…", "");
      try {
        await enqueue(() => updatePictures((data) => {
          keys.forEach((k) => { data.days[k] = { file: sotdSafeFile(meta.file), caption: meta.topic || "", updatedAt: meta.updatedAt || new Date().toISOString() }; });
        }));
        renderWeek();
        setPicStatus("Saved. Every day of this week now shows that picture; change any day to something else.", "ok");
      } catch (err) {
        setPicStatus(`Couldn't save: ${err.message}`, "bad");
      }
    });

    (async () => {
      try {
        const text = await ctx.readText(SOTD_PICTURES_PATH);
        if (text) {
          const parsed = JSON.parse(text);
          pictures = { ...parsed, days: parsed.days || {} };
        } else {
          const older = await ctx.readText(SOTD_LEGACY_PICTURE_PATH);
          if (older) legacyMeta = JSON.parse(older);
        }
      } catch (err) {
        setPicStatus(`Couldn't load the pictures: ${err.message}`, "bad");
      }
      renderWeek();
      renderLegacy();
    })();
  },
};

// ---- Video clip (YouTube) widget ----
//
// Plays an embedded YouTube video on the board. Uses YouTube's
// privacy-enhanced embed (youtube-nocookie.com), and rel=0 so any suggested
// videos at the end come from the same channel rather than anything at all.
// Stateful (mount/update) so the video isn't restarted by the board's
// periodic refresh.

const YOUTUBE_ID = /^[\w-]{11}$/;

// "90", "1:30", "1:02:03" or "1m30s" -> seconds, or null if blank/unreadable.
function videoParseTime(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text) return null;
  if (/^\d+$/.test(text)) return parseInt(text, 10);
  const colon = text.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/);
  if (colon) return (+(colon[1] || 0)) * 3600 + (+colon[2]) * 60 + (+colon[3]);
  const hms = text.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (hms && (hms[1] || hms[2] || hms[3])) return (+(hms[1] || 0)) * 3600 + (+(hms[2] || 0)) * 60 + (+(hms[3] || 0));
  return null;
}

// Accepts a pasted YouTube address in any of its usual forms (watch?v=,
// youtu.be/, /embed/, /shorts/, /live/) or a bare 11-character video ID.
// Returns { id, start } (start in seconds from a ?t= in the link, or null).
function youtubeParse(input) {
  const text = String(input ?? "").trim();
  if (!text) return null;
  if (YOUTUBE_ID.test(text)) return { id: text, start: null };
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch (err) {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") {
    id = url.pathname.split("/")[1];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else if (["embed", "shorts", "live", "v"].includes(parts[0])) id = parts[1];
  }
  if (!id || !YOUTUBE_ID.test(id)) return null;
  return { id, start: videoParseTime(url.searchParams.get("t") || url.searchParams.get("start")) };
}

function videoEmbedUrl(settings) {
  const yt = youtubeParse(settings?.url);
  if (!yt) return null;
  const params = new URLSearchParams({ rel: "0", modestbranding: "1", playsinline: "1" });
  const start = videoParseTime(settings.start) ?? yt.start;
  const end = videoParseTime(settings.end);
  if (start) params.set("start", String(start));
  if (end) params.set("end", String(end));
  if (settings.autoplay) {
    // Browsers only allow automatic playback if the sound is off.
    params.set("autoplay", "1");
    params.set("mute", "1");
  }
  if (settings.loop) {
    params.set("loop", "1");
    params.set("playlist", yt.id); // YouTube only repeats a single video when it's also its own playlist
  }
  return `https://www.youtube-nocookie.com/embed/${yt.id}?${params}`;
}

WidgetTypes.video = {
  label: "Video clip",
  icon: HeaderIcons.play,

  defaultSettings() {
    return { url: "", start: "", end: "", autoplay: false, loop: false };
  },

  // Admin live preview only: a still of the video, not a playing player.
  renderDisplay(settings) {
    const yt = youtubeParse(settings?.url);
    if (!yt) {
      return `<div class="widget-body video-widget"><p class="video-note">Add a YouTube link in the admin page to show a video here.</p></div>`;
    }
    return `<div class="widget-body video-widget"><div class="video-box video-still">
      <img src="https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg" alt="">
      <span class="video-play-badge">${HeaderIcons.play}</span>
    </div></div>`;
  },

  renderAdminForm(settings) {
    const s = { ...this.defaultSettings(), ...(settings || {}) };
    return `
      <div class="video-admin">
        <label class="field">
          <span>YouTube link</span>
          <input type="text" data-field="url" value="${escapeHtml(s.url)}" placeholder="https://www.youtube.com/watch?v=..." autocomplete="off">
        </label>
        <p class="video-check" data-role="videoCheck"></p>
        <div class="row">
          <label class="field" style="max-width:200px;">
            <span>Start at (optional)</span>
            <input type="text" data-field="start" value="${escapeHtml(s.start)}" placeholder="e.g. 0:30">
          </label>
          <label class="field" style="max-width:200px;">
            <span>Stop at (optional)</span>
            <input type="text" data-field="end" value="${escapeHtml(s.end)}" placeholder="e.g. 2:15">
          </label>
        </div>
        <label class="video-option"><input type="checkbox" data-field="autoplay" ${s.autoplay ? "checked" : ""}> Start playing automatically (muted, as browsers require)</label>
        <label class="video-option"><input type="checkbox" data-field="loop" ${s.loop ? "checked" : ""}> Repeat when it finishes</label>
        <p class="hint">Paste any YouTube address. Without "Start playing automatically", the board shows the video ready to play: tap play on the board and it plays with sound. Start and stop times are minutes:seconds (e.g. <code>1:30</code>) or seconds. If you schedule the widget, the video stops when it disappears. Save &amp; publish for changes to reach the board.</p>
      </div>
    `;
  },

  readAdminForm(container) {
    const get = (f) => container.querySelector(`[data-field="${f}"]`);
    return {
      url: (get("url")?.value || "").trim(),
      start: (get("start")?.value || "").trim(),
      end: (get("end")?.value || "").trim(),
      autoplay: !!get("autoplay")?.checked,
      loop: !!get("loop")?.checked,
    };
  },

  // Live check as the link is typed: is it a YouTube link, and does YouTube
  // say it can be embedded? (YouTube's oEmbed answers 200 with the title if
  // so, 401 if the owner has switched embedding off, 404 if there's no such
  // video.)
  initAdminForm(container) {
    const input = container.querySelector('[data-field="url"]');
    const check = container.querySelector('[data-role="videoCheck"]');
    const show = (text, cls) => { check.textContent = text; check.className = `video-check ${cls}`; };
    let timer = null;
    let latest = 0;

    async function verify() {
      const raw = input.value.trim();
      const yt = youtubeParse(raw);
      const ticket = ++latest;
      if (!raw) return show("", "");
      if (!yt) return show("That doesn't look like a YouTube link.", "bad");
      show("Checking with YouTube…", "");
      try {
        const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${yt.id}`)}`);
        if (ticket !== latest) return;
        if (res.ok) show(`✓ ${(await res.json()).title}`, "ok");
        else if (res.status === 401) show("YouTube won't allow this video to be shown on other sites. Try a different video.", "bad");
        else if (res.status === 404) show("YouTube can't find that video. Check the link.", "bad");
        else show("Couldn't check this video with YouTube just now.", "warn");
      } catch (err) {
        if (ticket === latest) show("Couldn't check this video with YouTube just now.", "warn");
      }
    }
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(verify, 500); });
    verify();
  },

  // The real player. Built once and left alone, so the board's 15-second
  // refresh doesn't restart the video; update() only rebuilds it if the
  // video or its options were actually changed.
  mount(container, settings) {
    container.className = "widget-body video-widget";
    let shown = null;

    function render(s) {
      const url = videoEmbedUrl(s);
      if (url === shown) return;
      shown = url;
      container.innerHTML = url
        ? `<div class="video-box"><iframe src="${escapeHtml(url)}" title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`
        : `<p class="video-note">Add a YouTube link in the admin page to show a video here.</p>`;
    }
    render(settings);

    return {
      update: render,
      dispose() {
        container.innerHTML = ""; // removes the iframe, which stops the video
      },
    };
  },
};

function widgetIsVisibleNow(widget, now = dashboardNow()) {
  const sched = widget.schedule || {};
  if (!sched.start && !sched.end) return true;
  const hhmm = now.getHours().toString().padStart(2, "0") + ":" + now.getMinutes().toString().padStart(2, "0");
  if (sched.start && hhmm < sched.start) return false;
  if (sched.end && hhmm >= sched.end) return false;
  return true;
}

if (typeof module !== "undefined") {
  module.exports = { WidgetTypes, widgetIsVisibleNow, DAYS, DAY_LABELS, escapeHtml };
}
