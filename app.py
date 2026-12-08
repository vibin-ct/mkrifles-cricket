"""MK Rifles Cricket Club app - Streamlit + SQLAlchemy.
Nets (committee, Nets password), Team (captains) and Admin (Admin password).
Runs on SQLite locally (zero setup) and Postgres/Supabase in production (set DATABASE_URL)."""
import hashlib
import hmac
import html
import io
import json
import os
import re
import time
from contextlib import contextmanager
from datetime import date

import altair as alt
import numpy as np
import pandas as pd
import requests
import sqlalchemy as sa
import streamlit as st

CLUB_NAME = "MK Rifles Cricket Club"  # <- change to your club's name
GREEN = "#14532D"
RED = "#B3261E"
IDLE_LOCK = 30 * 60  # Nets and Admin lock again after 30 minutes without activity
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_here = os.path.dirname(os.path.abspath(__file__))
LOGO = next((os.path.join(_here, "assets", f) for f in ("logo.png", "logo.jpg", "logo.jpeg", "logo.svg")
             if os.path.exists(os.path.join(_here, "assets", f))), None)

st.set_page_config(page_title=CLUB_NAME, page_icon=LOGO or "🏏", layout="wide")
if LOGO:
    st.logo(LOGO, size="large")

# Light "glass" look: translucent white cards over a soft blurred colour background.
# Motion is CSS only (transform/opacity), short, and switched off for people who ask for reduced motion.
CSS = """
[data-testid="stApp"] { background:
    radial-gradient(42rem 32rem at -8% -10%, rgba(127,211,164,.55), transparent 62%),
    radial-gradient(38rem 30rem at 108% 28%, rgba(255,185,143,.42), transparent 62%),
    radial-gradient(42rem 32rem at 6% 100%, rgba(168,216,200,.55), transparent 62%), #EEF4EF;
    background-attachment: fixed; }
[data-testid="stHeader"] { background: rgba(255,255,255,.55); border-bottom: 1px solid rgba(255,255,255,.8);
    backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%); }
.block-container { padding-top: 4.6rem; max-width: 1100px; }
h1, h2, h3 { color: #10231A; font-weight: 700; letter-spacing: -.01em; }
[data-testid="stMetric"], [data-testid="stForm"], [data-testid="stExpander"] details, [class*="st-key-card"] {
    background: rgba(255,255,255,.58); border: 1px solid rgba(255,255,255,.85) !important; border-radius: 18px;
    box-shadow: 0 8px 28px rgba(20,83,45,.10);
    backdrop-filter: blur(20px) saturate(170%); -webkit-backdrop-filter: blur(20px) saturate(170%); }
[data-testid="stMetric"] { padding: 12px 16px; }
[data-testid="stMetricLabel"] p { color: #4A5A50; font-weight: 600; }
[data-testid="stMetricValue"] { color: #10231A; }
[data-testid="stDataFrame"] { border-radius: 14px; overflow: hidden; box-shadow: 0 4px 18px rgba(20,83,45,.08); }
[class*="st-key-card_done"] { opacity: .62; filter: grayscale(.35); }
.stButton > button, .stDownloadButton > button, .stFormSubmitButton > button { border-radius: 12px;
    font-weight: 600; min-height: 44px; transition: transform .12s ease, box-shadow .15s ease, background-color .15s ease; }
.stButton > button:active, .stDownloadButton > button:active, .stFormSubmitButton > button:active { transform: scale(.97); }
[data-testid="stCheckbox"] *, [data-baseweb="tab"] { transition: background-color .15s ease, color .15s ease; }
.nm-pill { display: inline-block; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600;
    white-space: nowrap; }
.nm-paid { background: #DCF2E3; color: #0F5132; } .nm-due { background: #FDE8D7; color: #8A3B12; }
.nm-grey { background: #E6EAE8; color: #46524B; } .nm-blue { background: #E3ECF7; color: #1E4A7A; }
.nm-row b { font-size: 15px; } .nm-sub { color: #4A5A50; font-size: 13px; }
footer { visibility: hidden; }
@keyframes nm-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
[data-testid="stMainBlockContainer"] > div, [class*="st-key-card"], [data-testid="stMetric"] { animation: nm-in .22s ease-out both; }
.nm-loading { display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 18px; min-height: 60vh; }
.nm-spin { width: 54px; height: 54px; border-radius: 50%; border: 6px solid #DDE7E0;
    border-top-color: #B3261E; border-right-color: #14532D; animation: nm-spin .9s linear infinite; }
.nm-loading p { color: #14532D; font-weight: 600; margin: 0; }
@keyframes nm-spin { to { transform: rotate(360deg); } }
@media (max-width: 640px) { .block-container { padding-left: 1rem; padding-right: 1rem; padding-top: 4rem; }
    [data-testid="stHorizontalBlock"]:has([data-testid="stMetric"]) { flex-wrap: wrap; gap: .6rem; }
    [data-testid="stHorizontalBlock"]:has([data-testid="stMetric"]) > div { flex: 1 1 calc(50% - .6rem) !important;
        min-width: calc(50% - .6rem) !important; }
    [data-testid="stMetricValue"] { font-size: 1.5rem; } }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
"""
st.markdown(f"<style>{CSS}</style>", unsafe_allow_html=True)

# Only players who attended owe the session fee. Everyone else goes in a separate category,
# so they never show up as outstanding.
PAID, PART, PENDING, NO_FEE = "Paid", "Part paid", "Payment pending", "Nothing due"
ABSENT, ABSENT_PAID, UPCOMING = "Did not attend - no fee", "Did not attend - paid", "Upcoming"
STATUS_ORDER = [PENDING, PART, PAID, NO_FEE, ABSENT_PAID, ABSENT, UPCOMING]
ROLES = {"bat": "🏏 Bat", "ball": "⚾ Ball", "both": "🏏⚾ All-rounder"}
ROLE_FROM_LABEL = {v: k for k, v in ROLES.items()}


def secret(key, default=None):
    try:
        return st.secrets[key]
    except (KeyError, FileNotFoundError):
        return os.environ.get(key, default)


# ---------------- database ----------------
C = sa.Column
md = sa.MetaData()
teams = sa.Table("teams", md, C("id", sa.Integer, primary_key=True),
                 C("name", sa.String(100), nullable=False, unique=True))
players = sa.Table("players", md, C("id", sa.Integer, primary_key=True),
                   C("team_id", sa.ForeignKey("teams.id"), nullable=False),
                   C("name", sa.String(100), nullable=False), C("contact", sa.String(100), default=""),
                   C("active", sa.Boolean, default=True), C("role", sa.String(10), default=""),
                   sa.UniqueConstraint("team_id", "name"))
sessions = sa.Table("sessions", md, C("id", sa.Integer, primary_key=True),
                    C("team_id", sa.ForeignKey("teams.id"), nullable=False),
                    C("session_date", sa.Date, nullable=False),
                    C("venue", sa.String(100), nullable=False, default=""),
                    C("fee", sa.Float, default=0), C("notes", sa.Text, default=""),
                    sa.UniqueConstraint("team_id", "session_date", "venue"))
sp = sa.Table("session_players", md, C("id", sa.Integer, primary_key=True),
              C("session_id", sa.ForeignKey("sessions.id"), nullable=False),
              C("player_id", sa.ForeignKey("players.id"), nullable=False),
              C("attended", sa.Boolean, nullable=False, default=False),
              C("paid", sa.Boolean, nullable=False, default=False),
              C("amount_paid", sa.Float, default=0), C("paid_date", sa.Date),
              sa.UniqueConstraint("session_id", "player_id"))
tournaments = sa.Table("tournaments", md, C("id", sa.Integer, primary_key=True),
                       C("name", sa.String(100), nullable=False, unique=True),
                       C("season", sa.String(20), default=""), C("active", sa.Boolean, default=True))
matches = sa.Table("matches", md, C("id", sa.Integer, primary_key=True),
                   C("tournament_id", sa.ForeignKey("tournaments.id"), nullable=False),
                   C("team_id", sa.ForeignKey("teams.id"), nullable=False),
                   C("match_date", sa.Date, nullable=False),
                   C("opponent", sa.String(100), nullable=False, default=""),
                   C("venue", sa.String(100), default=""), C("home_away", sa.String(10), default="Home"),
                   C("notes", sa.Text, default=""),
                   sa.UniqueConstraint("tournament_id", "team_id", "match_date", "opponent"))
mp = sa.Table("match_players", md, C("id", sa.Integer, primary_key=True),
              C("match_id", sa.ForeignKey("matches.id"), nullable=False),
              C("player_id", sa.ForeignKey("players.id"), nullable=False),
              sa.UniqueConstraint("match_id", "player_id"))
settings_t = sa.Table("settings", md, C("name", sa.String(50), primary_key=True), C("value", sa.Text, default=""))
# Postgres does not index foreign keys by itself. The unique constraints above already cover the
# leading columns; these cover lookups by player and by tournament.
sa.Index("ix_session_players_player_id", sp.c.player_id)
sa.Index("ix_match_players_player_id", mp.c.player_id)
sa.Index("ix_matches_team_id", matches.c.team_id)


# ---------------- passwords ----------------
def hash_pw(pw, salt=None):
    """scrypt with a random salt per password; only this hash is stored, never the password."""
    salt = salt or os.urandom(16)
    h = hashlib.scrypt(str(pw).encode(), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return f"scrypt${salt.hex()}${h.hex()}"


def check_pw(pw, stored):
    try:
        _, salt, _ = str(stored).split("$")
        return hmac.compare_digest(hash_pw(pw, bytes.fromhex(salt)), str(stored))
    except ValueError:
        return False


def seed_settings(e):
    """First run only: take the starting passwords from secrets. After that the admin manages them in the app.
    NETS_PASSWORD / ADMIN_PASSWORD fall back to APP_PASSWORD, so an existing deployment keeps working."""
    app_pw = secret("APP_PASSWORD")
    nets_pw = secret("NETS_PASSWORD") or app_pw
    admin_pw = secret("ADMIN_PASSWORD") or app_pw
    with e.begin() as c:
        have = set(c.execute(sa.select(settings_t.c.name)).scalars())
        want = {"app_lock": lambda: "1" if app_pw else "0", "nets_lock": lambda: "1" if nets_pw else "0"}
        if app_pw:
            want["app_pw"] = lambda: hash_pw(app_pw)
        if nets_pw:
            want["nets_pw"] = lambda: hash_pw(nets_pw)
        if admin_pw:
            want["admin_pw"] = lambda: hash_pw(admin_pw)
        rows = [{"name": k, "value": f()} for k, f in want.items() if k not in have]
        if rows:
            c.execute(settings_t.insert(), rows)


@st.cache_resource(show_spinner=False)  # no "Running get_engine()" message for visitors
def get_engine():
    url = sa.engine.make_url(secret("DATABASE_URL"))
    pg = url.get_backend_name() == "postgresql"
    if pg and "sslmode" not in url.query:
        url = url.update_query_dict({"sslmode": "require"})  # never connect unencrypted
    kw = {"executemany_mode": "values_plus_batch"} if url.get_driver_name() == "psycopg2" else {}
    e = sa.create_engine(url, pool_pre_ping=True, pool_recycle=300, **kw)  # batch: many rows, one round trip
    md.create_all(e)
    for t in md.sorted_tables:  # create_all skips tables that already exist, so add new indexes to them
        for ix in t.indexes:
            ix.create(e, checkfirst=True)
    # Columns added after the first release: add them to existing tables, keeping the data.
    if "role" not in {c["name"] for c in sa.inspect(e).get_columns("players")}:
        with e.begin() as c:
            c.execute(sa.text("ALTER TABLE players ADD COLUMN role VARCHAR(10) DEFAULT ''"))
    if pg:  # lock the tables away from Supabase's public API (only those not locked yet)
        with e.begin() as c:
            off = c.execute(sa.text(
                "select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace "
                "where n.nspname = current_schema() and c.relname = any(:t) and not c.relrowsecurity"),
                {"t": list(md.tables)}).scalars().all()
            for t in off:
                c.execute(sa.text(f'ALTER TABLE "{t}" ENABLE ROW LEVEL SECURITY'))
    seed_settings(e)
    return e


if not secret("DATABASE_URL"):
    st.error("DATABASE_URL is not configured, so data would not be saved. "
             "Add it to the app's Secrets (cloud) or .streamlit/secrets.toml (local).")
    st.stop()


@st.cache_resource(show_spinner=False)
def boot_state():
    return {"ready": False}  # shared by all visitors; True once the database connection is set up


loading = st.empty()
if not boot_state()["ready"]:  # only the first load after the app starts or wakes up, not every click
    loading.markdown(f'<div class="nm-loading"><div class="nm-spin"></div><p>Loading {CLUB_NAME}…</p></div>',
                     unsafe_allow_html=True)
eng = get_engine()
boot_state()["ready"] = True
loading.empty()


@st.cache_data(ttl=600, show_spinner=False)
def q(sql, **p):
    """Read query. Cached for all users, so clicks and page changes don't go back to the database;
    tx() empties the cache after every save, and the ttl picks up changes made outside the app."""
    with eng.connect() as c:
        return pd.read_sql(sa.text(sql), c, params=p)


@contextmanager
def tx():
    """Write transaction. Afterwards the read cache is emptied so every user sees the change."""
    with eng.begin() as c:
        yield c
    st.cache_data.clear()


def run(stmt):
    with tx() as c:
        return c.execute(stmt)


def clean(v):
    return "" if v is None or (not isinstance(v, str) and pd.isna(v)) else str(v).strip()


def to_date(v):
    return None if v is None or (not isinstance(v, str) and pd.isna(v)) or v == "" else pd.to_datetime(v).date()


def num(v):
    try:
        return 0.0 if v is None or pd.isna(v) else float(v)
    except (TypeError, ValueError):
        return 0.0


def flash(msg):
    """Show a toast after the next rerun (a toast shown right before st.rerun() would be lost)."""
    st.session_state["_flash"] = msg


# ---------------- access control ----------------
def settings():
    return dict(q("select name, value from settings").itertuples(index=False))


def set_setting(c, name, value):
    c.execute(settings_t.delete().where(settings_t.c.name == name))
    c.execute(settings_t.insert().values(name=name, value=value))


def lock_on(area):
    cfg = settings()
    if area == "admin":
        return bool(cfg.get("admin_pw") or recovery_pw())
    return cfg.get(f"{area}_lock") == "1" and bool(cfg.get(f"{area}_pw"))


def recovery_pw():
    """The ADMIN_PASSWORD secret (or APP_PASSWORD) always unlocks Admin, so the club can't get locked out."""
    return secret("ADMIN_PASSWORD") or secret("APP_PASSWORD")


def unlocked(area):
    if not lock_on(area):
        return True
    t = st.session_state.get(f"ok_{area}")
    if t and (area == "app" or time.time() - t < IDLE_LOCK):
        st.session_state[f"ok_{area}"] = time.time()
        return True
    st.session_state.pop(f"ok_{area}", None)
    return False


def try_unlock(area, pw):
    fails = st.session_state.setdefault("_fails", {})
    n, until = fails.get(area, (0, 0.0))
    if time.time() < until:
        return f"Too many wrong attempts. Try again in {int(until - time.time()) + 1} seconds."
    stored = settings().get(f"{area}_pw", "")
    ok = bool(pw) and bool(stored) and check_pw(pw, stored)
    if area == "admin" and not ok and pw and recovery_pw():
        ok = hmac.compare_digest(str(pw).encode(), str(recovery_pw()).encode())
    if ok:
        fails.pop(area, None)
        st.session_state[f"ok_{area}"] = time.time()
        return None
    n += 1
    fails[area] = (0, time.time() + 60) if n >= 5 else (n, 0.0)
    return "Wrong password."


def lock(area):
    st.session_state.pop(f"ok_{area}", None)


AREA_NAME = {"app": CLUB_NAME, "nets": "Nets", "admin": "Admin"}
AREA_HELP = {"app": "Sign in to continue.",
             "nets": "Sessions, attendance and payments are for committee members. "
                     "Captains can use the Team menu without a password.",
             "admin": "Teams, players, tournaments and passwords can only be changed with the admin password."}


def require(area):
    """Stop the page with an unlock form unless this area is unlocked. Runs before any write on the page."""
    if unlocked(area):
        return
    if area == "app" and LOGO:
        st.image(LOGO, width=130)
    with st.container(border=True, key=f"card_lock_{area}"):
        st.subheader(f"🔒 {AREA_NAME[area]}" + ("" if area == "app" else " is locked"))
        st.caption(AREA_HELP[area])
        with st.form(f"unlock_{area}"):
            pw = st.text_input("Password", type="password")
            if st.form_submit_button("Unlock", type="primary"):
                err = try_unlock(area, pw)
                if err:
                    st.error(err)
                else:
                    st.rerun()
    st.stop()


def header(title, area=None, caption=None):
    if area:
        require(area)
    a, b = st.columns([5, 1], vertical_alignment="bottom")
    a.header(title)
    if area and lock_on(area):
        b.button("🔒 Lock", key=f"lock_{area}", on_click=lock, args=(area,), use_container_width=True)
    if caption:
        st.caption(caption)


require("app")  # optional password for the whole app; the admin turns it on or off


# ---------------- shared pickers and data ----------------
def pick_team(key, label="Team"):
    t = q("select id, name from teams order by name")
    if t.empty:
        st.info("No teams yet. An admin can add one in Admin › Teams.")
        st.stop()
    if st.session_state.get(key) not in t.name.tolist():
        st.session_state.pop(key, None)
    name = st.selectbox(label, t.name, key=key)
    return int(t.loc[t.name == name, "id"].iloc[0])


def session_label(d, venue):
    return pd.to_datetime(d).strftime("%a %d %b %Y") + (f" · {venue}" if clean(venue) else "")


def pick_session(tid, key):
    s = q("select id, session_date, venue, fee, notes from sessions where team_id=:t "
          "order by session_date desc", t=tid)
    if s.empty:
        return None
    lab = {int(i): session_label(d, v) for i, d, v in zip(s.id, s.session_date, s.venue)}
    if st.session_state.get(key) not in lab:
        st.session_state.pop(key, None)
    sid = st.selectbox("Session", list(lab), format_func=lab.get, key=key)
    return s[s.id == sid].iloc[0]


def all_rows():
    df = q("""select sp.id, sp.session_id, s.team_id, t.name as team, s.session_date, s.venue, s.fee,
              sp.player_id, p.name as player, sp.attended, sp.paid, sp.amount_paid, sp.paid_date
              from session_players sp join sessions s on s.id = sp.session_id
              join teams t on t.id = s.team_id join players p on p.id = sp.player_id""")
    df["session_date"] = pd.to_datetime(df.session_date)
    for c in ("attended", "paid"):
        df[c] = df[c].fillna(False).astype(bool)
    df["amount_paid"] = df.amount_paid.fillna(0.0)
    df["fee"] = df.fee.fillna(0.0)
    df["expected"] = df.fee.where(df.attended, 0.0)  # no fee is due from players who did not attend
    df["outstanding"] = (df.expected - df.amount_paid).clip(lower=0).where(~df.paid, 0.0)
    att, got = df.attended, df.amount_paid > 0
    df["status"] = np.select(
        [att & (df.outstanding > 0) & got, att & (df.outstanding > 0), att & (df.expected > 0), att,
         df.session_date.dt.date > date.today(), got],
        [PART, PENDING, PAID, NO_FEE, UPCOMING, ABSENT_PAID], default=ABSENT)
    return df


def session_overview(tid):
    """One row per session with counts; completed = held, someone attended and nobody still owes."""
    s = q("select id, session_date, venue, fee from sessions where team_id=:t order by session_date desc", t=tid)
    a = all_rows()
    a = a[a.team_id == tid]
    g = a.groupby("session_id").agg(players=("id", "count"), came=("attended", "sum"),
                                    owed=("status", lambda x: int(x.isin([PENDING, PART]).sum())),
                                    due=("outstanding", "sum"), got=("amount_paid", "sum"))
    s = s.merge(g, left_on="id", right_index=True, how="left")
    s[["players", "came", "owed"]] = s[["players", "came", "owed"]].fillna(0).astype(int)
    s[["due", "got"]] = s[["due", "got"]].fillna(0.0)
    s["fee"] = s.fee.fillna(0.0)
    s["session_date"] = pd.to_datetime(s.session_date).dt.date
    s["completed"] = (s.session_date <= date.today()) & (s.came > 0) & (s.owed == 0)
    return s


def pill(text, kind):
    return f'<span class="nm-pill nm-{kind}">{html.escape(text)}</span>'


# ---------------- Nets: sessions ----------------
def open_session(sid, tname, edit):
    st.session_state["att_team"] = tname
    st.session_state["att_sid"] = sid
    if edit:
        st.session_state[f"unlock_ses{sid}"] = True
    st.session_state["_goto"] = "attendance"


def session_form(tid, r=None):
    sid = int(r["id"]) if r is not None else -1
    opts = q("""select id, name, role from players where team_id=:t and
                (active = :a or id in (select player_id from session_players where session_id=:s))
                order by name""", t=tid, a=True, s=sid)
    names = {int(i): n + (f"  {ROLES[ro].split(' ')[0]}" if ro in ROLES else "")
             for i, n, ro in zip(opts.id, opts.name, opts.role.fillna(""))}
    default = (q("select player_id from session_players where session_id=:s", s=sid).player_id.tolist()
               if r is not None else list(names))
    with st.form(f"sess{sid}"):
        c1, c2 = st.columns(2)
        d = c1.date_input("Practice date", to_date(r["session_date"]) if r is not None else date.today())
        fee = c2.number_input("Default fee per player (£)", min_value=0.0, step=0.5,
                              value=float(r["fee"] or 0) if r is not None else 0.0,
                              help="Used on the Attendance screen when no other amount is typed.")
        venue = st.text_input("Venue (optional)", clean(r["venue"]) if r is not None else "")
        notes = st.text_area("Notes (optional)", clean(r["notes"]) if r is not None else "", height=68)
        ids = st.multiselect("Players selected (voted yes)", list(names),
                             default=[int(i) for i in default if int(i) in names], format_func=names.get)
        if st.form_submit_button("Save session", type="primary"):
            if not ids:
                st.error("Select at least one player.")
                return
            try:
                with tx() as c:
                    if r is None:
                        s_id = c.execute(sessions.insert().values(
                            team_id=tid, session_date=d, venue=venue.strip(), fee=fee, notes=notes)
                        ).inserted_primary_key[0]
                    else:
                        s_id = sid
                        c.execute(sessions.update().where(sessions.c.id == sid).values(
                            session_date=d, venue=venue.strip(), fee=fee, notes=notes))
                    have = {x[0] for x in c.execute(sa.select(sp.c.player_id).where(sp.c.session_id == s_id))}
                    add, drop = set(ids) - have, have - set(ids)
                    if add:  # one batched insert
                        c.execute(sp.insert(), [{"session_id": s_id, "player_id": int(p)} for p in add])
                    if drop:  # one delete
                        c.execute(sp.delete().where(sp.c.session_id == s_id, sp.c.player_id.in_(drop)))
            except sa.exc.IntegrityError:
                st.error("A session for this team, date and venue already exists.")
            else:
                flash("Session saved")
                st.rerun()


def page_sessions():
    header("Nets Sessions", "nets")
    tid = pick_team("ses_team")
    tname = q("select name from teams where id=:i", i=tid).name.iloc[0]
    t_list, t_new, t_edit = st.tabs(["Sessions", "➕ New session", "✏️ Edit session"])
    with t_list:
        s = session_overview(tid)
        if s.empty:
            st.info("No sessions yet. Create one in the New session tab.")
        show_all = len(s) > 12 and st.toggle("Show all sessions", key="ses_all")
        today = date.today()
        for r in (s if show_all else s.head(12)).itertuples():
            if r.session_date > today:
                tag = pill("Upcoming", "blue")
            elif r.completed:
                tag = pill("Paid in full 🔒", "paid")
            elif r.owed:
                tag = pill(f"{r.owed} to pay · £{r.due:,.2f}", "due")
            else:
                tag = pill("Attendance not marked", "grey")
            kind = "done" if r.completed else "open"
            with st.container(border=True, key=f"card_{kind}_{r.id}"):
                a, b = st.columns([4, 1], vertical_alignment="center")
                a.markdown(f'<div class="nm-row"><b>{html.escape(session_label(r.session_date, r.venue))}</b><br>'
                           f'<span class="nm-sub">{r.players} players · {r.came} came · £{r.fee:,.2f} fee · '
                           f'£{r.got:,.2f} collected</span><br>{tag}</div>', unsafe_allow_html=True)
                if r.completed:
                    b.button("✏️ Edit", key=f"sed{r.id}", on_click=open_session, args=(int(r.id), tname, True),
                             use_container_width=True, help="Unlock this completed session to change it")
                else:
                    b.button("Open", key=f"sop{r.id}", on_click=open_session, args=(int(r.id), tname, False),
                             use_container_width=True)
    with t_new:
        session_form(tid)
    with t_edit:
        r = pick_session(tid, "ses_edit")
        if r is None:
            st.info("No sessions yet.")
        else:
            st.caption("Removing a player here also removes their attendance/payment row for this session.")
            session_form(tid, r)


# ---------------- Nets: attendance & payments ----------------
def apply_edits(df, state):
    """The data editor keeps edits as {row position: {column: value}}; apply them to a copy of df."""
    df = df.copy()
    for i, ch in ((state or {}).get("edited_rows") or {}).items():
        for col, v in ch.items():
            df.at[df.index[int(i)], col] = to_date(v) if col == "paid_date" else v
    return df


@st.fragment
def attendance_editor(sid, fee, d):
    """Fragment: ticking boxes reruns only this part of the page, not the whole app."""
    key, dk, hk = f"att{sid}", f"draft{sid}", f"hint{sid}"
    base = st.session_state.get(dk, d)

    def mark_all():
        cur = apply_edits(base, st.session_state.get(key))
        cur["paid"] = cur.paid.astype(bool)
        m = cur.attended.astype(bool) & ~cur.paid
        cur.loc[m, "paid"] = True
        cur.loc[m & (cur.amount_paid.fillna(0) == 0), "amount_paid"] = fee
        cur.loc[m & cur.paid_date.isna(), "paid_date"] = date.today()
        st.session_state[dk] = cur
        st.session_state.pop(key, None)  # the editor redraws from the draft, so the new ticks show
        st.session_state[hk] = (f"Ticked Paid for {int(m.sum())} players at £{fee:,.2f}. Check the list, then Save."
                                if m.any() else "Every player who attended is already ticked as paid.")

    st.button("✅ Mark all attended players as paid (full fee)", on_click=mark_all, use_container_width=True)
    if st.session_state.get(hk):
        st.info(st.session_state[hk])
    ed = st.data_editor(
        base, hide_index=True, use_container_width=True, key=key, disabled=["name"],
        column_config={"id": None, "name": "Player",
                       "attended": st.column_config.CheckboxColumn("Came"),
                       "paid": st.column_config.CheckboxColumn("Paid"),
                       "amount_paid": st.column_config.NumberColumn(
                           "Amount (£)", min_value=0.0, step=0.5, format="%.2f",
                           help=f"Leave empty to use the session fee (£{fee:,.2f}). Type an amount only "
                                "for a part payment or a different amount."),
                       "paid_date": st.column_config.DateColumn("Paid on")})
    if st.button("Save attendance & payments", type="primary", use_container_width=True):
        orig = d.set_index("id")
        rows = []
        for _, x in ed.iterrows():
            rid = int(x["id"])
            o = orig.loc[rid]
            amt, paid, o_amt, o_paid = num(x["amount_paid"]), bool(x["paid"]), num(o["amount_paid"]), bool(o["paid"])
            if paid and amt == 0:
                amt = fee    # ticked Paid, nothing typed: use the session fee
            elif not paid and o_paid and amt == o_amt:
                amt = 0.0    # un-ticked Paid: clear the auto-filled amount
            pdte = to_date(x["paid_date"]) or (date.today() if (paid or amt > 0) else None)
            if not paid and amt == 0:
                pdte = None
            new = dict(rid=rid, att=bool(x["attended"]), pd=paid, amt=amt, pdt=pdte)
            if (new["att"], paid, amt, pdte) != (bool(o["attended"]), o_paid, o_amt, to_date(o["paid_date"])):
                rows.append(new)  # only rows that changed
        if rows:
            with tx() as c:  # one batched statement, not one round trip per player
                c.execute(sp.update().where(sp.c.id == sa.bindparam("rid")).values(
                    attended=sa.bindparam("att"), paid=sa.bindparam("pd"),
                    amount_paid=sa.bindparam("amt"), paid_date=sa.bindparam("pdt")), rows)
        for k in (key, dk, hk, f"unlock_ses{sid}"):
            st.session_state.pop(k, None)
        flash(f"Saved {len(rows)} change{'s' * (len(rows) != 1)}" if rows else "No changes to save")
        st.rerun(scope="app")


def session_xlsx(r, s):
    buf = io.BytesIO()
    info = pd.DataFrame({"Field": ["Date", "Venue", "Fee per player (£)", "Notes", "Players", "Attended",
                                   "Expected (£)", "Collected (£)", "Outstanding (£)"],
                         "Value": [to_date(r["session_date"]).isoformat(), clean(r["venue"]), float(r["fee"] or 0),
                                   clean(r["notes"]), len(s), int(s.attended.sum()), s.expected.sum(),
                                   s.amount_paid.sum(), s.outstanding.sum()]})
    pl = s[["player", "attended", "paid", "amount_paid", "paid_date", "outstanding", "status"]].copy()
    pl["paid_date"] = [to_date(v) for v in pl.paid_date]
    pl.columns = ["Player", "Attended", "Paid", "Amount paid (£)", "Paid on", "Outstanding (£)", "Status"]
    with pd.ExcelWriter(buf, engine="openpyxl") as w:
        info.to_excel(w, index=False, sheet_name="Session")
        pl.sort_values("Player").to_excel(w, index=False, sheet_name="Players")
    return buf.getvalue()


DRIVE_KEYS = ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "DRIVE_FOLDER_ID")


def drive_upload(name, data):
    """Save (or overwrite) an .xlsx in the club's Google Drive folder. Uses an OAuth refresh token, which works
    for a personal Gmail Drive. Setup: docs/google-drive-setup.md. Returns the file's web link."""
    tok = requests.post("https://oauth2.googleapis.com/token", timeout=20, data={
        "client_id": secret("GOOGLE_CLIENT_ID"), "client_secret": secret("GOOGLE_CLIENT_SECRET"),
        "refresh_token": secret("GOOGLE_REFRESH_TOKEN"), "grant_type": "refresh_token"})
    tok.raise_for_status()
    h = {"Authorization": f"Bearer {tok.json()['access_token']}"}
    folder = secret("DRIVE_FOLDER_ID")
    found = requests.get("https://www.googleapis.com/drive/v3/files", headers=h, timeout=20, params={
        "q": f"name = '{name}' and '{folder}' in parents and trashed = false", "fields": "files(id)",
        "supportsAllDrives": "true", "includeItemsFromAllDrives": "true"})
    found.raise_for_status()
    files = found.json().get("files", [])
    meta = {"name": name} if files else {"name": name, "parents": [folder]}
    b = "nm-boundary-7f3a"
    body = (f"--{b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{json.dumps(meta)}\r\n"
            f"--{b}\r\nContent-Type: {XLSX}\r\n\r\n").encode() + data + f"\r\n--{b}--".encode()
    url = "https://www.googleapis.com/upload/drive/v3/files" + (f"/{files[0]['id']}" if files else "")
    r = requests.request("PATCH" if files else "POST", url, data=body, timeout=60,
                         headers={**h, "Content-Type": f"multipart/related; boundary={b}"},
                         params={"uploadType": "multipart", "fields": "id,webViewLink", "supportsAllDrives": "true"})
    r.raise_for_status()
    return r.json().get("webViewLink", "")


def page_attendance():
    header("Attendance & Payments", "nets")
    tid = pick_team("att_team")
    r = pick_session(tid, "att_sid")
    if r is None:
        st.info("No sessions yet.")
        return
    sid, fee = int(r["id"]), float(r["fee"] or 0)
    d = q("""select sp.id, p.name, sp.attended, sp.paid, sp.amount_paid, sp.paid_date
             from session_players sp join players p on p.id = sp.player_id
             where sp.session_id = :s order by p.name""", s=sid)
    if d.empty:
        st.warning("No players selected for this session.")
        return
    for c in ("attended", "paid"):
        d[c] = d[c].fillna(False).astype(bool)
    d["amount_paid"] = d.amount_paid.where(d.amount_paid.fillna(0) > 0)  # empty = use the default fee
    d["paid_date"] = [to_date(v) for v in d.paid_date]

    s = all_rows()
    s = s[s.session_id == sid]
    n, att = len(s), int(s.attended.sum())
    cnt = s.status.value_counts()
    paid_n, pend = int(cnt.get(PAID, 0)), int(cnt.get(PENDING, 0) + cnt.get(PART, 0))
    completed = to_date(r["session_date"]) <= date.today() and att > 0 and pend == 0

    st.caption(f"Default fee: **£{fee:,.2f}** per player (set when the session was created). "
               "Only players who came owe the fee. Tick Paid and Save; the amount fills in by itself.")
    if completed and not st.session_state.get(f"unlock_ses{sid}"):
        with st.container(border=True, key=f"card_done_att{sid}"):
            st.markdown("**🔒 Completed** · everyone who came has paid, so this session is locked.")
            v = d.drop(columns="id").rename(columns={"name": "Player", "attended": "Came", "paid": "Paid",
                                                     "amount_paid": "Amount (£)", "paid_date": "Paid on"})
            st.dataframe(v, hide_index=True, use_container_width=True)
        st.button("✏️ Edit this session", key=f"unl{sid}",
                  on_click=lambda: st.session_state.__setitem__(f"unlock_ses{sid}", True))
    else:
        attendance_editor(sid, fee, d)

    st.subheader("Session summary")
    m = st.columns(4)
    m[0].metric("Selected", n)
    m[1].metric("Attended", att)
    m[2].metric("Did not attend", n - att)
    m[3].metric("Paid", paid_n)
    m = st.columns(4)
    m[0].metric("Pending payment", pend, help="Players who attended and still owe some or all of the fee")
    m[1].metric("Expected", f"£{s.expected.sum():,.2f}", help="Fee × players who attended")
    m[2].metric("Collected", f"£{s.amount_paid.sum():,.2f}")
    m[3].metric("Outstanding", f"£{s.outstanding.sum():,.2f}",
                help="Owed by players who attended. Players who did not attend owe nothing.")
    st.subheader("Players by payment status")
    by = (s.groupby("status").player.agg(lambda x: ", ".join(sorted(x))).rename("players").to_frame()
          .assign(count=cnt).reindex([x for x in STATUS_ORDER if x in cnt.index]).reset_index())
    st.dataframe(by[["status", "count", "players"]], hide_index=True, use_container_width=True,
                 column_config={"status": "Status", "count": "Players", "players": "Names"})

    st.subheader("Export")
    fname = "Nets_{}_{}.xlsx".format(to_date(r["session_date"]).isoformat(),
                                     re.sub(r"[^A-Za-z0-9]+", "-", clean(r["venue"])).strip("-") or "session")
    data = session_xlsx(r, s)
    a, b = st.columns(2)
    a.download_button("⬇️ Download .xlsx", data, fname, XLSX, use_container_width=True)
    ready = all(secret(k) for k in DRIVE_KEYS)
    if b.button("☁️ Export to Google Drive", disabled=not ready, use_container_width=True,
                help=None if ready else "Google Drive isn't set up yet. See docs/google-drive-setup.md."):
        try:
            with st.spinner("Saving to Google Drive…"):
                link = drive_upload(fname, data)
            st.success(f"Saved **{fname}** to Google Drive. [Open it]({link})")
        except requests.RequestException:
            st.error("Couldn't save to Google Drive. Check the Google settings in the app's Secrets.")


# ---------------- Nets: dashboards ----------------
def dash_data(key):
    """Shared filters + per-player stats. Returns (df, g, ses) or None.
    Attendance is measured against ALL sessions the team held (up to today), not just the ones a player polled for."""
    df = all_rows()
    if df.empty:
        st.info("No data yet.")
        return None
    today = date.today()
    c1, c2, c3 = st.columns(3)
    rng = c1.date_input("Date range", (df.session_date.min().date(), df.session_date.max().date()), key=f"{key}_rng")
    tm = c2.multiselect("Team", sorted(df.team.unique()), key=f"{key}_tm")
    pl = c3.multiselect("Player", sorted(df.player.unique()), key=f"{key}_pl")
    ses = q("select s.id as session_id, t.name as team, s.session_date, s.venue "
            "from sessions s join teams t on t.id = s.team_id")
    ses["session_date"] = pd.to_datetime(ses.session_date)

    def keep(x):
        x = x[x.session_date.dt.date <= today]  # upcoming sessions are excluded
        if len(rng) == 2:
            x = x[x.session_date.dt.date.between(rng[0], rng[1])]
        return x[x.team.isin(tm)] if tm else x

    df, ses = keep(df), keep(ses)
    if pl:
        df = df[df.player.isin(pl)]
    if ses.empty:
        st.warning("No sessions match the filters.")
        return None

    agg = df.groupby("player_id").agg(
        polled_yes=("id", "count"), attended=("attended", "sum"), expected=("expected", "sum"),
        paid=("amount_paid", "sum"), outstanding=("outstanding", "sum")).reset_index()
    base = q("select p.id as player_id, p.name as player, t.name as team, p.active "
             "from players p join teams t on t.id = p.team_id")
    if tm:
        base = base[base.team.isin(tm)]
    if pl:
        base = base[base.player.isin(pl)]
    base = base[base.active.astype(bool) | base.player_id.isin(agg.player_id)]
    g = base.drop(columns="active").merge(agg, on="player_id", how="left")
    nums = ["polled_yes", "attended", "expected", "paid", "outstanding"]
    g[nums] = g[nums].fillna(0)
    g[["polled_yes", "attended"]] = g[["polled_yes", "attended"]].astype(int)
    if g.empty:
        st.warning("No players match the filters.")
        return None
    g["total_sessions"] = g.team.map(ses.groupby("team").size()).fillna(0).astype(int)
    g["total_sessions"] = g[["total_sessions", "polled_yes"]].max(axis=1)
    g["no_show"] = g.polled_yes - g.attended
    g["attendance_%"] = (100 * g.attended / g.total_sessions.where(g.total_sessions > 0)).fillna(0).round(1)
    g["showup_%"] = (100 * g.attended / g.polled_yes.where(g.polled_yes > 0)).fillna(0).round(1)
    g["payment_%"] = (100 * (1 - g.outstanding / g.expected.where(g.expected > 0))).fillna(100).clip(0, 100).round(1)
    g["label"] = g.player if g.team.nunique() == 1 else g.player + " (" + g.team + ")"
    return df, g, ses


def page_dashboard():
    header("Nets Dashboard", "nets")
    r = dash_data("dash")
    if r is None:
        return
    df, g, ses = r
    m = st.columns(4)
    m[0].metric("Sessions held", len(ses))
    m[1].metric("Total attendances", int(df.attended.sum()))
    m[2].metric("Collected", f"£{df.amount_paid.sum():,.2f}")
    m[3].metric("Outstanding", f"£{df.outstanding.sum():,.2f}")
    st.caption("Attendance % = sessions attended ÷ all sessions the team held, whether or not the player "
               "voted yes. Upcoming sessions are excluded. Fees are only due from players who attended, "
               "so missed sessions never count as outstanding.")

    st.subheader("Attendance by player (out of total sessions)")
    mx = int(g.total_sessions.max())
    order = g.sort_values(["attendance_%", "attended"], ascending=False).label.tolist()
    g["text"] = (g.attended.astype(str) + "/" + g.total_sessions.astype(str)
                 + "  (" + g["attendance_%"].astype(str) + "%)")
    sc = alt.Scale(domain=[0, mx * 1.35])
    y = alt.Y("label:N", sort=order, title=None)
    ticks = list(range(0, mx + 1, max(1, mx // 10)))
    track = alt.Chart(g).mark_bar(color="#D9E3DC").encode(
        x=alt.X("total_sessions:Q", scale=sc, title="Sessions (full bar = all sessions held)",
                axis=alt.Axis(values=ticks)), y=y)
    done = alt.Chart(g).mark_bar(color=GREEN).encode(
        x=alt.X("attended:Q", scale=sc, title=None, axis=None), y=y,
        tooltip=[alt.Tooltip("label:N", title="Player"), alt.Tooltip("attended:Q", title="Attended"),
                 alt.Tooltip("total_sessions:Q", title="Total sessions"),
                 alt.Tooltip("attendance_%:Q", title="Attendance %")])
    txt = alt.Chart(g).mark_text(align="left", dx=5, color="#1F2A24").encode(
        x=alt.X("total_sessions:Q", scale=sc, title=None, axis=None), y=y, text="text:N")
    st.altair_chart((track + done + txt).properties(height=max(220, 34 * len(g))).configure_view(stroke=None)
                    .configure(background="transparent"), use_container_width=True)

    st.subheader("Player-wise statistics")
    cols = ["team", "player", "total_sessions", "polled_yes", "attended", "no_show", "attendance_%",
            "showup_%", "expected", "paid", "outstanding", "payment_%"]
    st.dataframe(g[cols].sort_values("attendance_%", ascending=False), hide_index=True, use_container_width=True)

    st.subheader("Pending payments")
    st.caption("Players who attended in the selected dates and still owe money.")
    owe = df[df.outstanding > 0]
    if owe.empty:
        st.success("Nobody owes anything for the selected dates.")
    else:
        p = (owe.groupby(["player", "team"]).agg(sessions_owed=("id", "count"), owed=("outstanding", "sum"),
                                                  oldest_unpaid=("session_date", "min"))
             .reset_index().sort_values(["owed", "oldest_unpaid"], ascending=[False, True]))
        p["oldest_unpaid"] = p.oldest_unpaid.dt.date
        p = pd.concat([p, pd.DataFrame([{"player": "Total", "team": "", "sessions_owed": int(p.sessions_owed.sum()),
                                          "owed": p.owed.sum(), "oldest_unpaid": None}])], ignore_index=True)
        st.dataframe(p, hide_index=True, use_container_width=True, column_config={
            "player": "Player", "team": "Team", "sessions_owed": "Sessions owed",
            "owed": st.column_config.NumberColumn("Owed", format="£%.2f"),
            "oldest_unpaid": st.column_config.DateColumn("Oldest unpaid")})

    st.subheader("Needs attention")
    thr = st.slider("Flag players with attendance below (%)", 0, 100, 60)
    flag = g[(g["attendance_%"] < thr) | (g.outstanding > 0)].copy()
    if flag.empty:
        st.success("Nobody needs attention for the selected dates.")
    else:
        low, owes = flag["attendance_%"] < thr, flag.outstanding > 0
        flag["reason"] = np.select([low & owes, low, owes],
                                   ["Low attendance · Payment pending", "Low attendance", "Payment pending"], "")
        flag["attended_of"] = flag.attended.astype(str) + " / " + flag.total_sessions.astype(str)
        flag = flag.sort_values(["outstanding", "attendance_%"], ascending=[False, True])
        st.dataframe(flag[["player", "team", "attended_of", "attendance_%", "outstanding", "reason"]],
                     hide_index=True, use_container_width=True, column_config={
                         "player": "Player", "team": "Team", "attended_of": "Attended",
                         "attendance_%": st.column_config.ProgressColumn("Attendance", format="%.0f%%",
                                                                         min_value=0, max_value=100),
                         "outstanding": st.column_config.NumberColumn("Owed", format="£%.2f"),
                         "reason": "Reason"})

    t = df.groupby("session_date").agg(attended=("attended", "sum"), collected=("amount_paid", "sum"))
    a, b = st.columns(2)
    a.caption("Attendees per session")
    a.line_chart(t.attended, color=GREEN)
    b.caption("Collected per session (£)")
    b.bar_chart(t.collected, color=GREEN)

    out = df.drop(columns=["id", "session_id", "team_id", "player_id"])
    out["session_date"] = out.session_date.dt.date
    d1, d2 = st.columns(2)
    d1.download_button("⬇️ CSV", out.to_csv(index=False).encode(), "nets_report.csv", "text/csv",
                       use_container_width=True)
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as w:
        out.to_excel(w, index=False, sheet_name="Detail")
        g[cols].to_excel(w, index=False, sheet_name="Players")
    d2.download_button("⬇️ Excel", buf.getvalue(), "nets_report.xlsx", XLSX, use_container_width=True)


def page_poll():
    header("Poll vs Attendance", "nets")
    r = dash_data("poll")
    if r is None:
        return
    df, g, ses = r
    polled, att = len(df), int(df.attended.sum())
    m = st.columns(4)
    m[0].metric("Polled yes", polled)
    m[1].metric("Attended", att)
    m[2].metric("Did not attend", polled - att)
    m[3].metric("Show-up rate", f"{(100 * att / polled if polled else 0):.1f}%")
    st.caption("Counts only players who voted yes (were selected). Upcoming sessions are excluded.")
    domain = alt.Scale(domain=["Attended", "Did not attend"], range=[GREEN, RED])
    legend = alt.Legend(orient="bottom", title=None)

    st.subheader("By player: polled yes, attended vs did not attend")
    gp = g[g.polled_yes > 0]
    if gp.empty:
        st.info("No polled players in this selection.")
    else:
        order = gp.sort_values(["polled_yes", "attended"], ascending=False).label.tolist()
        lp = gp.melt(id_vars=["label"], value_vars=["attended", "no_show"], var_name="status", value_name="sessions")
        lp["status"] = lp.status.map({"attended": "Attended", "no_show": "Did not attend"})
        st.altair_chart(alt.Chart(lp).mark_bar().encode(
            x=alt.X("sessions:Q", title="Sessions polled yes", axis=alt.Axis(tickMinStep=1)),
            y=alt.Y("label:N", sort=order, title=None),
            color=alt.Color("status:N", scale=domain, legend=legend),
            tooltip=[alt.Tooltip("label:N", title="Player"), alt.Tooltip("status:N", title="Status"),
                     alt.Tooltip("sessions:Q", title="Sessions")],
        ).properties(height=max(220, 34 * len(gp))).configure(background="transparent"), use_container_width=True)
        st.dataframe(gp[["team", "player", "polled_yes", "attended", "no_show", "showup_%"]]
                     .sort_values("no_show", ascending=False), hide_index=True, use_container_width=True)

    st.subheader("By session")
    ps = (df.groupby(["session_id", "session_date", "venue"])
          .agg(polled=("id", "count"), attended=("attended", "sum")).reset_index().sort_values("session_date"))
    ps["no_show"] = ps.polled - ps.attended
    ps["label"] = ps.session_date.dt.strftime("%d %b %Y") + ps.venue.apply(lambda v: f" {v}" if v else "")
    ls = ps.melt(id_vars=["label"], value_vars=["attended", "no_show"], var_name="status", value_name="players")
    ls["status"] = ls.status.map({"attended": "Attended", "no_show": "Did not attend"})
    st.altair_chart(alt.Chart(ls).mark_bar().encode(
        x=alt.X("label:N", sort=ps.label.tolist(), title=None, axis=alt.Axis(labelAngle=-45)),
        y=alt.Y("players:Q", title="Players polled yes", axis=alt.Axis(tickMinStep=1)),
        color=alt.Color("status:N", scale=domain, legend=legend),
        tooltip=[alt.Tooltip("label:N", title="Session"), alt.Tooltip("status:N", title="Status"),
                 alt.Tooltip("players:Q", title="Players")],
    ).properties(height=320).configure(background="transparent"), use_container_width=True)


def page_profile():
    header("Player Profile", "nets")
    tid = pick_team("pr_team")
    pl = q("select id, name from players where team_id=:t order by name", t=tid)
    if pl.empty:
        st.info("No players in this team.")
        return
    name = st.selectbox("Player", pl.name)
    pid = int(pl.loc[pl.name == name, "id"].iloc[0])
    h = all_rows()
    h = h[h.player_id == pid].sort_values("session_date", ascending=False)
    if h.empty:
        st.info("This player has not been selected for any session yet.")
        return
    att = int(h.attended.sum())
    m = st.columns(5)
    m[0].metric("Selected", len(h))
    m[1].metric("Attended", att)
    m[2].metric("Missed", len(h) - att)
    m[3].metric("Paid", f"£{h.amount_paid.sum():,.2f}")
    m[4].metric("Outstanding", f"£{h.outstanding.sum():,.2f}")
    v = h[["session_date", "venue", "fee", "attended", "status", "paid", "amount_paid", "paid_date",
           "outstanding"]].copy()
    v["session_date"] = v.session_date.dt.date
    v["paid_date"] = [to_date(x) for x in v.paid_date]
    st.dataframe(v, hide_index=True, use_container_width=True)


# ---------------- Team (captains) ----------------
def pick_tournament(key):
    t = q("select id, name, season from tournaments where active = :a order by name", a=True)
    if t.empty:
        st.info("No tournaments yet. An admin can add them in Admin › Tournaments.")
        st.stop()
    lab = {int(i): n + (f" ({s})" if clean(s) else "") for i, n, s in zip(t.id, t.name, t.season)}
    if st.session_state.get(key) not in lab:
        st.session_state.pop(key, None)
    return st.selectbox("Tournament", list(lab), format_func=lab.get, key=key)


def team_matches(tour, tid):
    m = q("""select m.id, m.match_date, m.opponent, m.venue, m.home_away, count(x.id) as picked
             from matches m left join match_players x on x.match_id = m.id
             where m.tournament_id = :tr and m.team_id = :t
             group by m.id, m.match_date, m.opponent, m.venue, m.home_away
             order by m.match_date desc""", tr=tour, t=tid)
    m["match_date"] = pd.to_datetime(m.match_date).dt.date
    return m


def page_matchdays():
    header("Match days", caption="Create a match day for a tournament, then pick the XI for it.")
    c1, c2 = st.columns(2)
    with c1:
        tour = pick_tournament("md_tour")
    with c2:
        tid = pick_team("md_team")
    with st.form("new_match", clear_on_submit=True):
        st.markdown("**New match day**")
        a, b = st.columns(2)
        d = a.date_input("Match date", date.today())
        ha = b.radio("Home or away", ["Home", "Away"], horizontal=True)
        opp = st.text_input("Opponent")
        venue = st.text_input("Venue (optional)")
        if st.form_submit_button("Create and pick XI", type="primary"):
            if not opp.strip():
                st.error("Enter the opponent's name.")
            else:
                try:
                    with tx() as c:
                        mid = c.execute(matches.insert().values(
                            tournament_id=tour, team_id=tid, match_date=d, opponent=opp.strip(),
                            venue=venue.strip(), home_away=ha)).inserted_primary_key[0]
                except sa.exc.IntegrityError:
                    st.error("That match day already exists.")
                else:
                    st.session_state.update(xi_tour=tour, xi_team=st.session_state["md_team"], xi_match=int(mid))
                    flash("Match day created")
                    st.switch_page(PAGES["xi"])
    m = team_matches(tour, tid)
    st.subheader("Match days in this tournament")
    if m.empty:
        st.info("No match days yet.")
        return
    m["picked"] = m.picked.astype(str) + " / 11"
    st.dataframe(m.drop(columns="id"), hide_index=True, use_container_width=True, column_config={
        "match_date": "Date", "opponent": "Opponent", "venue": "Venue", "home_away": "Home/Away",
        "picked": "XI picked"})
    with st.expander("Delete a match day"):
        lab = {int(i): f"{d:%d %b %Y} vs {o}" for i, d, o in zip(m.id, m.match_date, m.opponent)}
        mid = st.selectbox("Match day", list(lab), format_func=lab.get, key="md_del")
        if st.checkbox("Yes, delete this match day and its XI", key="md_del_ok") and st.button("Delete"):
            with tx() as c:
                c.execute(mp.delete().where(mp.c.match_id == mid))
                c.execute(matches.delete().where(matches.c.id == mid))
            flash("Match day deleted")
            st.rerun()


def appearances(tour, tid, upto=None, exclude=None):
    """Matches each player has played in a tournament for a team (optionally up to a date / excluding a match)."""
    x = q("""select x.player_id, m.id as match_id, m.match_date from match_players x
             join matches m on m.id = x.match_id where m.tournament_id = :tr and m.team_id = :t""", tr=tour, t=tid)
    x["match_date"] = pd.to_datetime(x.match_date).dt.date
    if upto:
        x = x[x.match_date <= upto]
    if exclude is not None:
        x = x[x.match_id != exclude]
    return x.groupby("player_id").agg(played=("match_id", "count"), last_played=("match_date", "max"))


def page_pickxi():
    header("Pick XI", caption="Tick the players for this match. Players with the fewest matches are listed "
                              "first, so it's easy to share game time fairly.")
    c1, c2 = st.columns(2)
    with c1:
        tour = pick_tournament("xi_tour")
    with c2:
        tid = pick_team("xi_team")
    m = team_matches(tour, tid)
    if m.empty:
        st.info("No match days yet. Create one in Team › Match days.")
        return
    lab = {int(i): f"{d:%a %d %b %Y} vs {o} ({h})" for i, d, o, h in zip(m.id, m.match_date, m.opponent, m.home_away)}
    if st.session_state.get("xi_match") not in lab:
        st.session_state.pop("xi_match", None)
    mid = st.selectbox("Match day", list(lab), format_func=lab.get, key="xi_match")
    picked = set(q("select player_id from match_players where match_id=:m", m=mid).player_id.astype(int))
    pl = q("select id, name, role, active from players where team_id=:t order by name", t=tid)
    pl = pl[pl.active.astype(bool) | pl.id.isin(picked)]
    if pl.empty:
        st.info("No players in this team yet.")
        return
    ap = appearances(tour, tid, exclude=mid)
    df = pd.DataFrame({"id": pl.id.astype(int), "pick": pl.id.isin(picked), "player": pl.name,
                       "role": pl.role.fillna("").map(ROLES).fillna("")})
    df["played"] = df.id.map(ap.played).fillna(0).astype(int)
    df["last_played"] = df.id.map(ap.last_played)
    df = df.sort_values(["played", "player"]).reset_index(drop=True)
    key = f"xi{mid}"
    ed = st.data_editor(df, hide_index=True, use_container_width=True, key=key, height=35 * len(df) + 40,
                        column_order=["pick", "player", "played", "role", "last_played"],
                        disabled=["player", "role", "played", "last_played"], column_config={
                            "id": None, "pick": st.column_config.CheckboxColumn("Pick"), "player": "Player",
                            "role": "Role", "played": st.column_config.NumberColumn(
                                "Played", help="Other matches played in this tournament, not counting this one"),
                            "last_played": st.column_config.DateColumn("Last played")})
    n = int(ed.pick.sum())
    st.progress(min(n, 11) / 11, text=f"**{n} / 11 selected**")
    if n > 11:
        st.warning(f"{n} players picked. Keep any extras as reserves or untick {n - 11}.")
    if st.button("Save XI", type="primary", use_container_width=True):
        new = set(ed.loc[ed.pick, "id"].astype(int))
        add, drop = new - picked, picked - new
        with tx() as c:
            if add:
                c.execute(mp.insert(), [{"match_id": mid, "player_id": p} for p in add])
            if drop:
                c.execute(mp.delete().where(mp.c.match_id == mid, mp.c.player_id.in_(drop)))
        st.session_state.pop(key, None)
        flash(f"XI saved · {n} players")
        st.rerun()


def page_appearances():
    header("Player Appearances", caption="How many matches each player has played in a tournament. "
                                         "Use it to share game time fairly when picking the next XI.")
    c1, c2 = st.columns(2)
    with c1:
        tour = pick_tournament("ap_tour")
    with c2:
        tid = pick_team("ap_team")
    today = date.today()
    m = team_matches(tour, tid)
    held = m[m.match_date <= today]
    ap = appearances(tour, tid, upto=today)
    pl = q("select id, name, role, active from players where team_id=:t order by name", t=tid)
    pl = pl[pl.active.astype(bool) | pl.id.isin(ap.index)]
    df = pd.DataFrame({"player": pl.name, "role": pl.role.fillna("").map(ROLES).fillna("")})
    df["played"] = pl.id.map(ap.played).fillna(0).astype(int).values
    df["so_far"] = len(held)
    df["pct"] = (100 * df.played / len(held)).round(0) if len(held) else 0.0
    df["last_played"] = pl.id.map(ap.last_played).values
    df["status"] = np.where(df.pct < 50, "Due a game", "")
    k = st.columns(3)
    k[0].metric("Matches played", len(held))
    k[1].metric("Players used", int((df.played > 0).sum()))
    k[2].metric("Not played yet", int((df.played == 0).sum()))
    if held.empty:
        st.info("No matches played in this tournament yet.")
    st.dataframe(df.sort_values(["played", "player"]), hide_index=True, use_container_width=True, column_config={
        "player": "Player", "role": "Role", "played": "Matches played", "so_far": "Matches so far",
        "pct": st.column_config.ProgressColumn("% played", format="%.0f%%", min_value=0, max_value=100),
        "last_played": st.column_config.DateColumn("Last played"), "status": "Note"})


# ---------------- Admin ----------------
def admin_teams():
    with st.form("new_team", clear_on_submit=True):
        n = st.text_input("New team name (for example 1st XI, 2nd XI)")
        if st.form_submit_button("Add team") and n.strip():
            try:
                run(teams.insert().values(name=n.strip()))
                flash("Team added")
                st.rerun()
            except sa.exc.IntegrityError:
                st.error("That team already exists.")
    t = q("select id, name from teams order by name")
    if t.empty:
        return
    tid = pick_team("adm_team", "Rename a team")
    cur = t.loc[t.id == tid, "name"].iloc[0]
    c1, c2 = st.columns([3, 1], vertical_alignment="bottom")
    new_name = c1.text_input("New name", cur, key=f"rn{tid}")
    if c2.button("Rename", use_container_width=True) and new_name.strip() != cur:
        try:
            run(teams.update().where(teams.c.id == tid).values(name=new_name.strip()))
            flash("Team renamed")
            st.rerun()
        except sa.exc.IntegrityError:
            st.error("That name is taken.")


def admin_players():
    tid = pick_team("adm_pl_team")
    with st.form("new_player", clear_on_submit=True):
        st.markdown("**Add player**")
        a, b = st.columns(2)
        nm = a.text_input("Full name")
        ct = b.text_input("Contact (optional)")
        role = st.segmented_control("Plays as", list(ROLES), format_func=ROLES.get, default="both")
        if st.form_submit_button("Add player", type="primary") and nm.strip():
            try:
                run(players.insert().values(team_id=tid, name=nm.strip(), contact=ct.strip(), active=True,
                                            role=role or ""))
                flash(f"Added {nm.strip()}")
                st.rerun()
            except sa.exc.IntegrityError:
                st.error("A player with that name is already in this team.")

    st.markdown("**Players**")
    st.caption("Edit in the table and Save. Deleting a row removes a player with no history; "
               "players with sessions or matches are retired (untick Active) so their records are kept.")
    df = q("select id, name, role, contact, active from players where team_id=:t order by name", t=tid)
    df["active"] = df.active.astype(bool)
    df["role"] = df.role.fillna("").map(ROLES)
    key = f"pl{tid}"
    ed = st.data_editor(df, num_rows="dynamic", hide_index=True, use_container_width=True, key=key,
                        column_config={"id": None, "name": "Name",
                                       "role": st.column_config.SelectboxColumn("Plays as", options=list(ROLES.values())),
                                       "contact": "Contact (optional)",
                                       "active": st.column_config.CheckboxColumn("Active", default=True)})
    if st.button("Save players", type="primary"):
        orig = df.set_index("id")
        keep, upd, ins = set(), [], []
        for _, r in ed.iterrows():
            nm = clean(r["name"])
            if not nm:
                continue
            act = True if pd.isna(r["active"]) else bool(r["active"])
            row = dict(nm=nm, ct=clean(r["contact"]), act=act, ro=ROLE_FROM_LABEL.get(clean(r["role"]), ""))
            if pd.notna(r["id"]):
                pid = int(r["id"])
                keep.add(pid)
                o = orig.loc[pid]
                if (nm, row["ct"], act, row["ro"]) != (clean(o["name"]), clean(o["contact"]), bool(o["active"]),
                                                        ROLE_FROM_LABEL.get(clean(o["role"]), "")):
                    upd.append(dict(row, pid=pid))  # only rows that changed
            else:
                ins.append(dict(team_id=tid, name=nm, contact=row["ct"], active=act, role=row["ro"]))
        gone = set(int(x) for x in df.id) - keep
        try:
            with tx() as c:  # batched: a few statements however many players there are
                if upd:
                    c.execute(players.update().where(players.c.id == sa.bindparam("pid")).values(
                        name=sa.bindparam("nm"), contact=sa.bindparam("ct"), active=sa.bindparam("act"),
                        role=sa.bindparam("ro")), upd)
                if ins:
                    c.execute(players.insert(), ins)
                if gone:  # delete players with no history, retire the rest
                    used = set(c.execute(sa.select(sp.c.player_id).where(sp.c.player_id.in_(gone))).scalars()) | \
                        set(c.execute(sa.select(mp.c.player_id).where(mp.c.player_id.in_(gone))).scalars())
                    if gone - used:
                        c.execute(players.delete().where(players.c.id.in_(gone - used)))
                    if used:
                        c.execute(players.update().where(players.c.id.in_(used)).values(active=False))
        except sa.exc.IntegrityError:
            st.error("Duplicate player name in this team.")
        else:
            st.session_state.pop(key, None)
            flash("Players saved")
            st.rerun()


def admin_tournaments():
    st.caption("Add rows at the bottom. Untick Active to hide a finished tournament from captains. "
               "Deleting a row removes a tournament with no match days; others are made inactive.")
    df = q("select id, name, season, active from tournaments order by name")
    df["active"] = df.active.astype(bool)
    ed = st.data_editor(df, num_rows="dynamic", hide_index=True, use_container_width=True, key="tour_ed",
                        column_config={"id": None, "name": "Tournament", "season": "Season (e.g. 2026)",
                                       "active": st.column_config.CheckboxColumn("Active", default=True)})
    if st.button("Save tournaments", type="primary"):
        orig = df.set_index("id")
        keep, upd, ins = set(), [], []
        for _, r in ed.iterrows():
            nm = clean(r["name"])
            if not nm:
                continue
            row = dict(nm=nm, se=clean(r["season"]), act=True if pd.isna(r["active"]) else bool(r["active"]))
            if pd.notna(r["id"]):
                tid = int(r["id"])
                keep.add(tid)
                o = orig.loc[tid]
                if (nm, row["se"], row["act"]) != (clean(o["name"]), clean(o["season"]), bool(o["active"])):
                    upd.append(dict(row, tid=tid))
            else:
                ins.append(dict(name=nm, season=row["se"], active=row["act"]))
        gone = set(int(x) for x in df.id) - keep
        try:
            with tx() as c:
                if upd:
                    c.execute(tournaments.update().where(tournaments.c.id == sa.bindparam("tid")).values(
                        name=sa.bindparam("nm"), season=sa.bindparam("se"), active=sa.bindparam("act")), upd)
                if ins:
                    c.execute(tournaments.insert(), ins)
                if gone:
                    used = set(c.execute(sa.select(matches.c.tournament_id)
                                         .where(matches.c.tournament_id.in_(gone))).scalars())
                    if gone - used:
                        c.execute(tournaments.delete().where(tournaments.c.id.in_(gone - used)))
                    if used:
                        c.execute(tournaments.update().where(tournaments.c.id.in_(used)).values(active=False))
        except sa.exc.IntegrityError:
            st.error("Two tournaments can't have the same name.")
        else:
            st.session_state.pop("tour_ed", None)
            flash("Tournaments saved")
            st.rerun()


def password_form(key, title, area, ask_current=False):
    with st.form(key, clear_on_submit=True):
        st.markdown(f"**{title}**")
        cur = st.text_input("Current admin password", type="password") if ask_current else None
        new = st.text_input("New password", type="password")
        again = st.text_input("Repeat new password", type="password")
        if st.form_submit_button("Change password", type="primary"):
            if ask_current and not (check_pw(cur, settings().get("admin_pw", "")) or
                                    (recovery_pw() and hmac.compare_digest(str(cur).encode(),
                                                                           str(recovery_pw()).encode()))):
                st.error("The current admin password is wrong.")
            elif len(new) < 6:
                st.error("Use at least 6 characters.")
            elif new != again:
                st.error("The two new passwords don't match.")
            else:
                with tx() as c:
                    set_setting(c, f"{area}_pw", hash_pw(new))
                flash("Password changed")
                st.rerun()


def lock_toggle(area, label):
    cfg = settings()
    on = cfg.get(f"{area}_lock") == "1"
    has_pw = bool(cfg.get(f"{area}_pw"))
    v = st.toggle(label, value=on and has_pw, key=f"tg_{area}", disabled=not has_pw,
                  help=None if has_pw else "Set a password first.")
    if has_pw and v != on:
        with tx() as c:
            set_setting(c, f"{area}_lock", "1" if v else "0")
        if v:
            st.session_state[f"ok_{area}"] = time.time()  # don't lock out the admin who just turned it on
        flash(f"{label}: {'on' if v else 'off'}")
        st.rerun()


def admin_access():
    st.caption("Passwords are stored scrambled (hashed), never as plain text. The ADMIN_PASSWORD secret in the "
               "app's settings always unlocks Admin, so the club can't get locked out.")
    with st.container(border=True, key="card_acc_nets"):
        st.markdown("#### Nets (committee)")
        lock_toggle("nets", "Require the Nets password")
        password_form("pw_nets", "Change the Nets password", "nets")
    with st.container(border=True, key="card_acc_admin"):
        st.markdown("#### Admin")
        password_form("pw_admin", "Change the Admin password", "admin", ask_current=True)
    with st.container(border=True, key="card_acc_app"):
        st.markdown("#### Whole app (optional)")
        st.caption("When on, everyone needs this password to open the app, including captains.")
        lock_toggle("app", "Require a password to open the app")
        password_form("pw_app", "Change the app password", "app")


def page_admin():
    header("Admin", "admin")
    t1, t2, t3, t4 = st.tabs(["Teams", "Players", "Tournaments", "Access"])
    with t1:
        admin_teams()
    with t2:
        admin_players()
    with t3:
        admin_tournaments()
    with t4:
        admin_access()


# ---------------- navigation ----------------
PAGES = {
    "sessions": st.Page(page_sessions, title="Sessions", icon=":material/event:", url_path="sessions"),
    "attendance": st.Page(page_attendance, title="Attendance & Payments", icon=":material/fact_check:",
                          url_path="attendance"),
    "dashboard": st.Page(page_dashboard, title="Nets Dashboard", icon=":material/monitoring:", default=True),
    "poll": st.Page(page_poll, title="Poll vs Attendance", icon=":material/compare_arrows:", url_path="poll"),
    "profile": st.Page(page_profile, title="Player Profile", icon=":material/person:", url_path="profile"),
    "matchdays": st.Page(page_matchdays, title="Match days", icon=":material/sports_cricket:", url_path="match-days"),
    "xi": st.Page(page_pickxi, title="Pick XI", icon=":material/checklist:", url_path="pick-xi"),
    "appearances": st.Page(page_appearances, title="Player Appearances", icon=":material/leaderboard:",
                           url_path="appearances"),
    "admin": st.Page(page_admin, title="Admin", icon=":material/admin_panel_settings:", url_path="admin"),
}
nav = st.navigation({
    "Nets": [PAGES[k] for k in ("sessions", "attendance", "dashboard", "poll", "profile")],
    "Team": [PAGES[k] for k in ("matchdays", "xi", "appearances")],
    "Admin": [PAGES["admin"]],
}, position="top")
if msg := st.session_state.pop("_flash", None):
    st.toast(msg, icon="✅")
if goto := st.session_state.pop("_goto", None):
    st.switch_page(PAGES[goto])
nav.run()
