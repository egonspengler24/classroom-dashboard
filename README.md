# Classroom Dashboard

A two-page dashboard for a classroom smart board:

- **`index.html`** — the public display, meant to run full-screen on the smart board. Shows a fixed class-name header and a grid of widgets. Polls `config.json` automatically to pick up changes.
- **`admin.html`** — password-protected page for editing the class name and widgets. Saving here commits an updated `config.json` straight to this GitHub repo.

## Setting up admin access (one-time, per device/person)

The admin page needs a GitHub **Personal Access Token** to save changes, because a static GitHub Pages site has no server of its own — saving works by having your browser commit the updated `config.json` file directly via the GitHub API.

**Two people can both admin the dashboard.** The simplest way is to share the *same* token between devices — generate it once, then paste that same token into the admin page on each device. This is the recommended approach for something like a household with two admins; it doesn't need a second GitHub account. (If you'd rather each person use their own token for accountability, add them as a collaborator on this repo on GitHub first, then have them generate their own token following the steps below under their own account.)

1. Click this shortcut, which pre-fills the account and permission for you: [Create a Classroom Dashboard token](https://github.com/settings/personal-access-tokens/new?target_name=egonspengler24&description=Classroom+Dashboard+admin&contents=write). (If it ever stops working, go manually via **github.com → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.)
2. Check/set:
   - **Repository access**: "Only select repositories" → choose `classroom-dashboard`.
   - **Permissions** → **Repository permissions** → **Contents** should already show **Read and write** from the shortcut; double-check it, and leave everything else as "No access".
   - Set an expiration you're comfortable with (you can regenerate later; it won't affect the other device's saved token).
3. Click **Generate token** and copy it (starts with `github_pat_...`) — GitHub only shows it once.
4. Open `admin.html`, log in with the admin password, paste the token into **GitHub connection → GitHub token**, confirm the repo field says `egonspengler24/classroom-dashboard`, and click **Save connection**.

The token is stored only in that browser's `localStorage` — it is never sent anywhere except directly to GitHub's API. Don't do this on a shared/public computer, and don't send the token itself over email/chat if you're passing it to another device — read it out or use a password manager instead.

### If saving fails

- The admin page shows its **page version** under the title, and every save error ends with it, e.g. `(admin page 2026-11-29.3)`. If someone reports an error, check that version matches the latest: a tab that's been open for a while keeps running the code it loaded, and GitHub Pages lets browsers hold on to scripts for up to 10 minutes after a change.
- The page checks for this itself (when it opens, when you return to the tab, and every 5 minutes). If newer code is available a yellow bar appears at the top with a **Refresh now** button, which re-downloads the files and reloads. Hard-refreshing (Ctrl+Shift+R, or Cmd+Shift+R on a Mac) does the same by hand.
- All of the admin page's lookups against GitHub bypass the browser cache (`cache: "no-store"` plus a changing query string). This matters: GitHub allows replies to be cached for 60 seconds, and a cached reply used for the wrong request once caused `Invalid request. "sha" wasn't supplied` errors.

## Widgets

- **What's for Lunch** — fully autonomous, like Word of the Week: shows today's Red/Green/Blue meal choices, read from [`data/lunch-menu.json`](data/lunch-menu.json). That file encodes the menu as a repeating cycle (`cycleAnchorDate` — a Monday marking the start of "week 1" — plus `cycleLengthWeeks` and a `weeks` array), so the board works out which week applies to any date by counting whole weeks since the anchor, modulo the cycle length. This means the cycle repeats indefinitely in both directions, not just across the date range the source menu happened to list. To update the menu (new cycle, corrected dish, different length), edit that JSON file directly on GitHub — nothing in the admin page needs to change. The file currently holds the autumn 2026 / spring 2027 menu ("Week 1 commencing 16th Nov", so `cycleAnchorDate` is `2026-11-16`). When the school issues a new menu, replace `weeks` and move `cycleAnchorDate` to the Monday that starts its Week 1. The weekly School Packed Lunch row and the desserts are deliberately not shown.
- **Weather** — today's forecast for a configurable location, in 2-hour steps, via [Open-Meteo](https://open-meteo.com/) (no API key needed).
- **Announcements** — free-text list, one per line, via the admin page.
- **Word of the Week** — fully autonomous: picks a word from [`data/word-of-the-week.json`](data/word-of-the-week.json) based on the ISO calendar week, so it changes every Monday with no admin action needed and stays identical across every device. To change the vocabulary, edit that JSON file directly on GitHub (each entry is `{ "word", "definition", "example" }`); the board picks up edits the same way it picks up `config.json` changes.
- **Countdown Timer** — a digital `00:00` readout with 5 tappable preset buttons underneath (defaults: 1:00, 2:00, 3:00, 5:00, 7:00, editable in the admin page). Tapping a preset on the board instantly (re)starts the countdown from that value; a small reset button clears it back to idle. Runs entirely in the board's browser tab — nothing is saved or synced, so it resets on page reload, and each teacher/board just uses whatever is showing locally.
- **Start of the Day (SODA)** — always shows the same three colour-coded activities side by side: **Maths**, **English** and **Pictures**. Its content lives in files under `data/sotd/` rather than in `config.json`, and each activity is edited from its own section of the widget in the admin page, which saves straight to GitHub as soon as you click that section's button (there's no need to click the main "Save & publish" for these).
  - **Maths** — `data/sotd/maths.md`. A `# Maths` heading, then each day's date as `dd.mm.yy` on its own line with that day's questions underneath, one per line (a run of underscores, e.g. `10, 20, __, 40`, is drawn as a blank to fill in). The board finds today's date and shows its questions as a numbered list. It's plain Markdown but is deliberately forgiving, so text pasted straight from a Word document works (bare dates, pasted list numbers, `7.12.2026` or `09/12/26` dates, with or without the `#`). The admin page has a big text box for it with a live check ("12 days found… Today has 5 questions") that spots days with no questions. The starting content was converted from the "Morning Tasks Autumn 2" Word document.
  - **English** — `data/sotd/words.json`. A comma-separated list of words for each of Monday–Thursday (no Friday); the board shows the first three with the instructions "Write each word 3 times." and "Can you put these words in a sentence?".
  - **Pictures** — one picture per school *date*, chosen in advance. The admin page shows a week at a time (◀ ▶ to move between weeks, *This week* to jump back) with a card for each of Monday–Friday showing exactly the picture that day will use, an optional caption (shown on the board as "Draw: …"), and *Choose picture… / Replace… / Remove*. A day with no picture shows "No Picture Challenge today", so any day, not just Friday, can be left empty. A picture can be added by choosing a file, by **dragging** one onto the day (from the computer or straight from another web page), or by copying an image (right-click → Copy image), clicking the day and pressing **Ctrl+V / Cmd+V**; *Choose a whole week…* fills Monday→Friday from up to five files in file-name order. Each is saved immediately. Pictures are scaled down to at most 1600px on the longest side before saving (PNG if that stays under ~600 KB, JPEG otherwise), so a phone photo doesn't become a multi-megabyte download on the board. Stored as `data/sotd/pictures/YYYY-MM-DD.png|jpg` plus `data/sotd/pictures.json` (`{ days: { "2026-12-07": { file, caption, updatedAt } } }`); the admin page re-reads that file just before every change and saves one change at a time, so quick successive uploads can't overwrite each other. Pictures more than 12 weeks old are tidied away automatically, along with their files. Until `pictures.json` exists the board keeps showing the earlier single picture (`data/sotd/picture.json`) every day, and the admin page offers a one-click *Use this picture on every day of the week shown*. There is deliberately no built-in image search: it would need a paid image-service key or would show unfiltered results on a school screen, so find an image in a normal browser tab and drag or paste it in (only use pictures you're allowed to use in school). The earlier AI picture generator (Pollinations.ai) was removed: its pictures weren't good enough to draw from. Default widget size is 2 columns × 2 rows. The Maths and English text is fitted automatically (`fitSotdText` in `widgets.js`): it grows until it would overflow its panel, then stops, so it's as large as it can be whatever size the widget and screen are. To make SODA span the full width of the board, set its **Columns wide** to the number of grid columns (3 by default) in the widget's settings and click *Save & publish*; **Order** decides whether it sits above or below the other widgets.

- **Video clip** — plays an embedded YouTube video. Paste any YouTube address (`watch?v=`, `youtu.be/`, `/embed/`, `/shorts/`, `/live/`, or a bare video ID); optional *Start at* / *Stop at* times (`1:30` or seconds), *Start playing automatically (muted)* and *Repeat*. The admin form checks the link with YouTube as you type and shows the video's title, or warns if YouTube can't find it or the owner has switched embedding off. It uses YouTube's privacy-enhanced player (`youtube-nocookie.com`) with `rel=0` so suggested videos stay within the same channel. Without autoplay the board shows the video ready to play: tap play and it plays with sound (browsers only allow *automatic* playback when muted). The player is mounted once and told about edits via `update()`, so the board's periodic refresh never restarts it, while editing the link or options reloads it. It also plays in the admin preview.

## Text size and screen size

Text and spacing scale with the screen: every size that used to stop growing at a fixed pixel value is multiplied by `--ui-scale` (in `style.css`), which the board sets to *screen width ÷ 1920* (never below 1) times the admin's **Text size** setting (Board settings: Normal 100% / Large 125% / Extra large 150% / Huge 200%, stored as `textScale` in `config.json`). So a 4K display looks like a 1080p one, just sharper, and **Text size** is for very large screens that run at a lower resolution. Bigger text needs more room: if a card starts to clip, give that widget more **Rows tall** or **Columns wide** (the admin preview shows this before you publish). SODA is the exception: it always fills its space.

## Adding a widget type

Everything about a widget type lives in one place: `assets/js/widgets.js`. Add a new entry to the `WidgetTypes` object with:

- `label` — shown in the admin "add widget" dropdown
- `icon` — (optional) an inline SVG string shown next to the widget's title
- `defaultSettings()` — starting settings for a newly added widget
- `renderDisplay(settings)` — HTML string rendered on the board
- `renderAdminForm(settings)` — HTML string of the settings form in the admin page (return an info message instead of fields if the widget needs no per-instance configuration, like Word of the Week)
- `readAdminForm(container)` — reads that form back into a settings object

Most widgets are stateless — `renderDisplay()` is called fresh on every refresh and its HTML fully replaces the widget's body. A widget that needs to keep running state across those refreshes (like the countdown's live timer) should instead provide `mount(container, settings)`, which the display board calls exactly once per widget instance and never overwrites afterwards; it can return `{ update(settings) {...}, dispose() {...} }`: `update` is called when the widget's settings are edited in the admin page (so the change shows without rebuilding the widget or losing its live state), and `dispose` cleans up (e.g. clears an interval, or removes a player) if the widget is later removed or scheduled out. Such a widget should still implement `renderDisplay()` as a static fallback. See `widgets.js`'s countdown entry for a worked example.

A widget whose configuration is files rather than form fields (like Start of the Day's content) can provide `initAdminForm(container, ctx)` instead of relying only on `readAdminForm()`. It's called once per widget instance after the admin page renders `renderAdminForm()`'s markup, and `ctx` gives it `commitFile(path, base64Content, message)`, `commitText(path, text, message)`, `deleteFile(path, message)`, `readText(path)` (null if the file doesn't exist yet) and `getLastCommitDate(path)` — all backed by the GitHub API using the admin's saved token — plus `imageUrl(path)` for previewing an already-published file. Such a widget's `readAdminForm()` typically just returns `{}`, since nothing it manages lives in `config.json`.

No other file needs to change — both `index.html` and `admin.html` pick up new types automatically.

## Previewing the board at a different date or time

To check what the board will show at a particular moment (which day's Maths and words, the word of the week, whether a scheduled widget is on or off) there are two ways, both of which leave the real board untouched:

- **Admin page → Live preview:** pick a date and time (or step a day at a time with *Previous day* / *Next day*). The preview re-draws as if it were that moment, and the clock in its header keeps running from there. *Back to now* returns to real time. The preview also reflects edits you haven't saved yet. It is the real board page (`index.html?embed=1`) in a frame the size of a 1920×1080 screen, shrunk to fit, so it looks exactly like a 16:9 board, and interactive widgets such as the countdown work in it. In that mode the board doesn't read `config.json`; the admin page sends it the current settings (and preview time) with `postMessage`.
- **Full-size board:** the *Open the full-size board at this time* link opens `index.html?at=YYYY-MM-DDTHH:MM` (local time, e.g. `index.html?at=2026-12-03T08:00`). That's the real board at real size, with a yellow "Preview… Not live" banner and a *Back to live board* link so it can't be mistaken for the live display. You can also type that address yourself.

How it works: everything a viewer would see change with the date or time asks `dashboardNow()` (in `assets/js/widgets.js`) instead of reading the clock directly, and the preview just shifts that by a fixed offset. Cache expiry and "saved 3 minutes ago" deliberately keep using the real clock. Weather always shows the real forecast, since it comes from a live service.

## Widget layout & scheduling

Each widget has:
- `colSpan` / `rowSpan` — how many grid columns/rows it occupies (grid column count is set in Board Settings, default 3)
- `order` — display order, lowest first
- `schedule.start` / `schedule.end` — optional `HH:MM` window; leave blank to always show
