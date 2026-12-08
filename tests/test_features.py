"""Tests for the Dec 2026 changes: Nets/Admin passwords (hashed, lockable), the pending-payments and
needs-attention tables on the Nets dashboard."""
from datetime import date, timedelta
from pathlib import Path

import pytest
import sqlalchemy as sa
import streamlit as st
from streamlit.testing.v1 import AppTest

APP = str(Path(__file__).resolve().parents[1] / "app.py")


def d(days):
    return (date.today() + timedelta(days=days)).isoformat()


def make_app(tmp_path, monkeypatch, **secrets):
    for k in ("APP_PASSWORD", "NETS_PASSWORD", "ADMIN_PASSWORD"):
        monkeypatch.delenv(k, raising=False)
    st.cache_resource.clear()
    st.cache_data.clear()
    url = f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    at = AppTest.from_file(APP, default_timeout=30)
    at.secrets["DATABASE_URL"] = url
    for k, v in secrets.items():
        at.secrets[k] = v
    at.run()
    assert not at.exception
    return at, url


def seed(url):
    eng = sa.create_engine(url)
    with eng.begin() as c:
        x = lambda sql, **p: c.execute(sa.text(sql), p)
        x("insert into teams (id, name) values (1, 'A')")
        x("insert into players (id, team_id, name, contact, active) values (1, 1, 'Alice', '', 1), "
          "(2, 1, 'Bob', '', 1), (3, 1, 'Cara', '', 1)")
        for sid, days in [(1, -14), (2, -7)]:
            x("insert into sessions (id, team_id, session_date, venue, fee, notes) values (:i, 1, :d, '', 6, '')",
              i=sid, d=d(days))
        # Alice attended both, paid one. Bob attended one, paid it. Cara attended one, paid £2 of £6.
        for s, p, a, paid, amt in [(1, 1, 1, 1, 6), (2, 1, 1, 0, 0), (1, 2, 1, 1, 6), (2, 2, 0, 0, 0),
                                   (2, 3, 1, 0, 2)]:
            x("insert into session_players (session_id, player_id, attended, paid, amount_paid) "
              "values (:s, :p, :a, :pd, :amt)", s=s, p=p, a=a, pd=paid, amt=amt)
    eng.dispose()
    st.cache_data.clear()


def test_nets_is_locked_until_the_right_password(tmp_path, monkeypatch):
    at, url = make_app(tmp_path, monkeypatch, NETS_PASSWORD="nets-pass", ADMIN_PASSWORD="admin-pass")
    assert any("Nets is locked" in h.value for h in at.subheader)
    assert not at.metric  # nothing from the dashboard shows while locked

    at.text_input[0].set_value("wrong")
    at.button[0].click().run()
    assert "Wrong password." in [e.value for e in at.error]

    at.text_input[0].set_value("nets-pass")
    at.button[0].click().run()
    assert not at.exception
    assert "No data yet." in [i.value for i in at.info]

    # Stored hashed, never as plain text
    eng = sa.create_engine(url)
    with eng.connect() as c:
        rows = dict(c.execute(sa.text("select name, value from settings")).all())
    eng.dispose()
    assert rows["nets_pw"].startswith("scrypt$") and "nets-pass" not in rows["nets_pw"]
    assert rows["admin_pw"].startswith("scrypt$") and "admin-pass" not in rows["admin_pw"]
    assert rows["nets_lock"] == "1"


def test_no_passwords_configured_means_open(tmp_path, monkeypatch):
    at, _ = make_app(tmp_path, monkeypatch)
    assert not any("locked" in h.value for h in at.subheader)
    assert "No data yet." in [i.value for i in at.info]


def test_pending_payments_and_needs_attention_tables(tmp_path, monkeypatch):
    at, url = make_app(tmp_path, monkeypatch)
    seed(url)
    at.run()
    assert not at.exception
    pend = at.dataframe[1].value.set_index("player")  # after "Player-wise statistics"
    assert set(pend.index) == {"Alice", "Cara", "Total"}
    assert pend.loc["Alice", "owed"] == pytest.approx(6.0)
    assert pend.loc["Cara", "owed"] == pytest.approx(4.0)  # part paid: £6 - £2
    assert pend.loc["Total", "owed"] == pytest.approx(10.0)
    assert pend.loc["Total", "sessions_owed"] == 2

    need = at.dataframe[2].value.set_index("player")
    assert need.loc["Alice", "reason"] == "Payment pending"  # attended 2 of 2
    assert need.loc["Bob", "reason"] == "Low attendance"  # attended 1 of 2 = 50% < 60%
    assert need.loc["Cara", "reason"] == "Low attendance · Payment pending"
    assert need.loc["Bob", "attended_of"] == "1 / 2"
