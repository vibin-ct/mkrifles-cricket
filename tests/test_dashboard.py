"""Tests for dash_data (commit 5add6e9): attendance is measured against every session the
team held up to today, not just the sessions a player polled yes for."""
from datetime import date, timedelta
from pathlib import Path

import pytest
import sqlalchemy as sa
import streamlit as st
from streamlit.testing.v1 import AppTest

APP = str(Path(__file__).resolve().parents[1] / "app.py")


def d(days):
    return (date.today() + timedelta(days=days)).isoformat()


@pytest.fixture
def app(tmp_path, monkeypatch):
    monkeypatch.delenv("APP_PASSWORD", raising=False)
    st.cache_resource.clear()  # get_engine is cached across AppTest runs
    st.cache_data.clear()  # and so are the app's read queries
    url = f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    at = AppTest.from_file(APP, default_timeout=30)
    # Setting secrets replaces .streamlit/secrets.toml entirely, so the real DB is never touched.
    at.secrets["DATABASE_URL"] = url
    at.run()  # creates the tables
    assert not at.exception
    assert "No data yet." in [i.value for i in at.info]

    eng = sa.create_engine(url)
    with eng.begin() as c:
        x = lambda sql, **p: c.execute(sa.text(sql), p)
        x("insert into teams (id, name) values (1, 'A'), (2, 'B')")
        x("insert into players (id, team_id, name, contact, active) values "
          "(1, 1, 'Alice', '', 1), (2, 1, 'Bob', '', 1), (3, 1, 'Dan', '', 1), "
          "(4, 1, 'Cara', '', 0), (5, 2, 'Eve', '', 1)")
        # Team A: 4 past sessions + 1 upcoming. Team B: 1 past session.
        for sid, team, days in [(1, 1, -28), (2, 1, -21), (3, 1, -14), (4, 1, -7), (5, 1, 7), (6, 2, -3)]:
            x("insert into sessions (id, team_id, session_date, venue, fee, notes) "
              "values (:i, :t, :d, '', 5, '')", i=sid, t=team, d=d(days))
        # (session, player, attended)
        for s, p, a in [(1, 1, 1), (2, 1, 1), (3, 1, 0),  # Alice: polled 3, attended 2
                        (5, 1, 0),                         # Alice: upcoming, must be ignored
                        (2, 2, 1),                         # Bob: polled 1, attended 1
                        (6, 5, 1)]:                        # Eve (team B): 1 of 1
            x("insert into session_players (session_id, player_id, attended, paid, amount_paid) "
              "values (:s, :p, :a, 0, 0)", s=s, p=p, a=a)
    eng.dispose()
    st.cache_data.clear()  # rows were written behind the app's back, so drop its cached reads
    at.run()
    assert not at.exception
    return at


def stats(at):
    return at.dataframe[0].value.set_index("player")  # "Player-wise statistics"


def test_attendance_is_out_of_all_sessions_held(app):
    assert app.metric[0].label == "Sessions held"
    assert app.metric[0].value == "5"  # 4 past for A + 1 for B; the upcoming one is excluded

    g = stats(app)
    assert "Cara" not in g.index  # inactive with no records
    exp = {  # total_sessions, polled_yes, attended, no_show, attendance_%, showup_%
        "Alice": (4, 3, 2, 1, 50.0, 66.7),
        "Bob": (4, 1, 1, 0, 25.0, 100.0),
        "Dan": (4, 0, 0, 0, 0.0, 0.0),  # active, never polled: still listed out of all sessions
        "Eve": (1, 1, 1, 0, 100.0, 100.0),
    }
    cols = ["total_sessions", "polled_yes", "attended", "no_show", "attendance_%", "showup_%"]
    assert set(g.index) == set(exp)
    for player, row in exp.items():
        assert tuple(g.loc[player, cols]) == pytest.approx(row), player


def test_players_who_did_not_attend_owe_nothing(app):
    # Past rows: Alice attended s1, s2 and missed s3; Bob and Eve attended one each. Fee £5, nothing paid.
    # Only the 4 attendances are owed, so Alice's missed session must not count as outstanding.
    assert app.metric[3].label == "Outstanding"
    assert app.metric[3].value == "£20.00"
    g = stats(app)
    exp = {"Alice": (10.0, 10.0), "Bob": (5.0, 5.0), "Dan": (0.0, 0.0), "Eve": (5.0, 5.0)}
    for player, row in exp.items():
        assert tuple(g.loc[player, ["expected", "outstanding"]]) == pytest.approx(row), player


def test_team_filter_limits_sessions_and_players(app):
    app.multiselect(key="dash_tm").set_value(["B"]).run()
    assert not app.exception
    assert app.metric[0].value == "1"
    g = stats(app)
    assert list(g.index) == ["Eve"]
    assert g.loc["Eve", "attendance_%"] == 100.0


def test_date_range_including_future_still_excludes_upcoming(app):
    app.date_input(key="dash_rng").set_value((date.today() - timedelta(days=60),
                                              date.today() + timedelta(days=60))).run()
    assert not app.exception
    assert app.metric[0].value == "5"
    assert stats(app).loc["Alice", "polled_yes"] == 3
