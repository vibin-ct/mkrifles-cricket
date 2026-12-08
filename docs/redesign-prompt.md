# AI prompt: MK Rifles Cricket Club app redesign

Copy everything below the line into the AI coding tool.

---

## Role and context

You are a senior full-stack engineer and product designer. You are extending an existing app for a cricket club, **MK Rifles Cricket Club**. The app takes the admin work off the club's volunteers. More features will be added later, so keep the structure modular. Each module should live in its own file or section, with shared helpers for the database, auth and styling.

**Current stack (keep it):** Python + Streamlit (>= 1.40), SQLAlchemy 2.x, pandas, Altair, openpyxl. The app runs on SQLite locally and on Supabase Postgres in production, with `DATABASE_URL` coming from `st.secrets`. Deployment is on Streamlit Community Cloud. Currency is GBP (£).

**What exists today (`app.py`):**
- One shared app password (`APP_PASSWORD`).
- Tables: `teams`, `players` (team, name, contact, active), `sessions` (team, date, venue, fee, notes) and `session_players` (attended, paid, amount_paid, paid_date).
- Pages: Teams & Players, Sessions, Attendance & Payments, Dashboard, Poll vs Attendance and Player Profile.
- Business rule (keep it): only players who **attended** owe the session fee. Non-attendees appear under a separate status ("Did not attend - no fee" / "Did not attend - paid") and are never counted as outstanding.

## Users and navigation

There are two kinds of user. Separate them clearly in the menu, following standard app conventions (grouped sections with icons, a bottom tab bar on mobile):

1. **Committee members** use **Nets** (sessions, attendance, payments, nets dashboard). This section is locked by the **Nets password**.
2. **Captains** use **Team** (match days, Pick XI, player appearances dashboard).
3. **Admin** is a separate section, locked by the **Admin password**.

Bottom tab bar: `Nets 🔒` · `Team` · `Admin 🔒`. Within each tab, use a segmented sub-menu rather than a long sidebar:
- Nets: `Sessions` · `Attendance` · `Dashboard`
- Team: `Match days` · `Pick XI` · `Appearances`. Don't use "Game time"; it confused reviewers.

## Access control (two passwords)

- **Two separate passwords:** a **Nets password** for the committee section and an **Admin password** for the Admin section. Team needs no password. Replace the old single `APP_PASSWORD` gate with these. Unless the admin turns it on (see below), there is no extra password to open the app.
- **Admin manages the passwords** in a new Admin › **Access** card:
  - Change the Nets password.
  - Turn the Nets password on or off. When it's off, Nets is open.
  - Change the Admin password. Ask for the current one first.
  - Optionally turn on an app-entry password for the whole app.
- Store passwords **hashed** (`hashlib.scrypt` or PBKDF2 with a per-password salt) in a `settings` table, never in plain text. Seed them on first run from secrets (`NETS_PASSWORD`, `ADMIN_PASSWORD`). Keep the `ADMIN_PASSWORD` secret as a **recovery** password that always unlocks Admin, so the club can't get locked out.
- Compare with `hmac.compare_digest`. Remember each unlock separately in `st.session_state`, show a **Lock** button in each locked section, and re-lock after 30 minutes of inactivity. Limit wrong attempts: after 5 failures in a row, wait 60 seconds.
- Check permissions **on the server side**. Every write in Nets (sessions, attendance, payments, export) must check the Nets unlock. Every write in Admin (teams, players, tournaments, passwords) must check the Admin unlock. Hiding the button is not enough.

## Module 1: Admin (password-protected)

a. **Teams.** Add, rename and archive teams. Support **sub-teams within the club**: add a nullable `parent_team_id` (or a `squads` table) so one club can have several team names (for example "1st XI", "2nd XI"). Today there is one team, so the UI must work well with just one.

b. **Players.** Add, edit, deactivate and delete players. Add a **role** field with three values: `Bat`, `Bowl`, `All-rounder`. Show it as a selectable icon chip (🏏 bat, ⚾ ball, both icons for an all-rounder). Use a segmented icon picker, not a free-text field. Block deleting a player who has history; offer deactivate instead.

c. **Tournaments.** Create, rename and archive tournament names. Seed the two current tournaments. Table: `tournaments(id, name unique, season, active)`.

## Module 2: Nets Manager (committee, Nets password)

### a. Sessions

1. **Create a session:** date, venue, team, **default fee**, notes.
2. **Add players** with a searchable multi-select that has "select all active" and "clear" buttons.
3. **Attendance & Payments** (after the session):
   - Each player row has `Attended ☐`, `Paid ☐` and `Amount (£)`.
   - **Amount defaults to the session fee** set when the session was created. The manager can type a manual amount (part payment or discount). If the field is left empty, use the default fee.
   - A **"Mark all attended as paid (full fee)"** button. When clicked, it should **visibly tick the Paid checkboxes in the editor** for every attended player, before saving, so the manager can see exactly what will change. Then **Save** writes it in one batched statement.
4. **Locked when complete:** once every attended player has paid, mark the session **Completed**. Show it greyed out and read-only in the session list, with a lock badge. An **Edit** (✏️) button on the **right side of each session row** unlocks a completed session for changes (logged as `updated_at` / `updated_by`). Store `status` (`open` / `completed`) on `sessions`, or derive it.
5. **Session summary:** keep the current metrics (Selected, Attended, Did not attend, Paid, Pending, Expected, Collected, Outstanding).
6. **Players by payment status:** keep the table. **Remove both bar charts** below it.
7. **Export to Google Drive:** an "Export to Drive" button that writes the current session (session details, then one row per player with attended, paid, amount, paid date, status) to an `.xlsx` in a configured Google Drive folder. Use a Google service account (`GOOGLE_SERVICE_ACCOUNT` JSON and `DRIVE_FOLDER_ID` in secrets) with the Drive API, and show a link to the file afterwards. Name files `Nets_<YYYY-MM-DD>_<venue>.xlsx`, and overwrite the same file if it is exported again. Also offer a plain "Download .xlsx" as a fallback.

### b. Nets dashboard

- Keep the existing dashboard (metrics, attendance by player, player statistics).
- **Needs attention must be a table**, not a paragraph, because there can be many players. Columns: Player, Attended (e.g. `4 / 14`), Attendance %, Owed (£) and Reason (`Low attendance`, `Payment pending` or both). Make it sortable and filtered by the same date range. Show the 10 worst first, with a "Show all" option. Use status pills for Reason.
- Add a **"Pending payments" table**: every player who attended and still owes money in the **selected date range**, with columns Player, Sessions owed, Amount owed (£) and Oldest unpaid date. Sort by amount owed, largest first. Show a total row.

## Module 3: Team Manager (captains)

Two teams, each with a captain. Captains choose players for each game. Over a season this shows how much game time each player has had, which helps choose the next team.

a. **Create a match day:** pick a **tournament**, then date, opponent, venue, home/away and team (the captain's team is preselected).
b. **Pick the XI:** choose players for the game from the team's active players. Show each player's role icon and **games played so far this tournament** beside their name, so the captain can rotate fairly. Show a counter "9 / 11 selected", plus 12th man / reserves.
c. **Player Appearances dashboard** (sub-tab `Appearances`; don't call it "Game time"). It gives captains a per-player view of how many matches each player has played. Filter by tournament and team. Show one table with: Player, Role (icon), **Matches played**, **Matches so far** (match days in the tournament), **% played**, **Last played** (date) and a small inline bar. Sort by fewest matches first. Highlight players who have played 2 or fewer. Add summary tiles: Matches, Players used, Not played yet.

New tables: `matches(id, tournament_id, team_id, match_date, opponent, venue, home_away)` and `match_players(match_id, player_id, role_in_match)`.

## Design requirements

- **Mobile first.** Design for a 390 × 844 phone viewport. Desktop should simply centre a max-width column.
- **Light iOS-style "glassmorphism":** translucent white cards (`rgba(255,255,255,.55)`), `backdrop-filter: blur(20px) saturate(160%)`, 1px white inner border, 20px radius, soft shadows. Place them over a blurred colourful gradient background using the club colours (**deep green `#14532D`**, **red `#B3261E`**) with soft mint and peach accents.
- Simple, professional and calm. Use system font stack (`-apple-system, SF Pro, Inter`), large touch targets (at least 44px) and plenty of whitespace. Use status pills for Paid / Pending / Part paid / Did not attend.
- Inject the styling through one CSS block. Keep it light: no heavy JS components and no web fonts beyond one optional Google font.

### Transitions and motion

Add simple, quick transitions to every action, using **CSS only** (`transform` and `opacity`, which the graphics card handles). Use no JS animation libraries and nothing that causes extra Streamlit reruns.
- Changing screens or sub-tabs: the content fades in and slides up 8px (200ms, ease-out).
- Selecting (checkbox, chip, role picker, segmented control): the colour fades over 150ms with a small 0.96 → 1 scale "press" effect.
- Save, update or delete: a toast slides in from the top (250ms) and fades after 2.5s. Rows that changed get a soft highlight that fades over 600ms.
- Mark all as paid: the boxes tick one after another, 40ms apart. Totals count up over 300ms.
- Session locks when complete: the card fades to grey (300ms) and the lock icon appears.
- Respect `@media (prefers-reduced-motion: reduce)` by turning off all motion. Every animation must finish within 300ms, except the splash.

### Splash screen (app start)

A short, light animated splash before the main screen, using the **club logo** in the middle. The logo is a shield with a crossed bat and rifle, a cricket ball and a "MK RIFLES / CRICKET CLUB" banner.
- Redraw the logo as a **small inline SVG** (under 6 KB), not a large image. Change the colours slightly to match the app: deep green `#14532D` for the bat and rifle, dark green `#0B3D20` for the banner, gold trim `#E0A526`, red ball `#B3261E` and a white shield. Make the original navy/blue colours an option.
- Sequence, about 2.4s, CSS keyframes only:
  1. The shield pops in (scale 0.6 → 1).
  2. The **bat swings** into its diagonal.
  3. The **rifle slides** in to cross it.
  4. The **ball** arcs in, spinning, and lands with a small impact ring.
  5. The banner rises.
  6. A thin loading bar fills underneath.
- Show it on the app's **first load per browser session** only, replacing today's loading spinner. Skip straight to the app with reduced motion, or once the database is ready if that's sooner than 1.2s.
- The design reference is the **Splash** screen in the mock-up canvas.

## Performance requirements

- Front end: no unnecessary reruns. Use `st.fragment` for the attendance editor and pickers, and `st.form` for create screens.
- Back end: cache reads with `st.cache_data(ttl=…)` and clear the cache after writes. Batch writes with `executemany`. Index foreign keys (`match_players.player_id`, `matches.tournament_id`). Aggregate dashboards in SQL rather than pandas where it is simple.
- Add schema changes as safe, idempotent migrations (`create_all` + `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`) that run on both SQLite and Postgres without losing existing data.

## Deliverables

1. **UX mock-ups first.** Do not change code until the design is approved. The mock-ups and the animated splash design have been reviewed. The changes above already include that feedback.
2. A migration-safe schema update.
3. The refactored app with the modules above.
4. Updated tests in `tests/` for the fee/paid rules, the completed-session lock, the pending-payments and needs-attention tables, the appearances counts, and password hashing, lock and unlock.
5. A short README section listing the new secrets: `NETS_PASSWORD` and `ADMIN_PASSWORD` (initial values; `ADMIN_PASSWORD` also works as the recovery password), `GOOGLE_SERVICE_ACCOUNT` and `DRIVE_FOLDER_ID`. Explain how the admin changes passwords in the app.
