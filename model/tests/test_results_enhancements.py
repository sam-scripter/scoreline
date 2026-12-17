import io
import json
import sqlite3
import pandas as pd
import pytest

import prediction_store
from football_data_import import import_results_csv, football_season, required_league_seasons, download_batch_results
from results_tracker import save_result, performance_summary
from excel_export import build_workbook
from openpyxl import load_workbook


@pytest.fixture
def isolated_db(tmp_path, monkeypatch):
    monkeypatch.setattr(prediction_store, "DB_PATH", tmp_path / "history.db")
    prediction_store.initialise_db()
    batch_id = prediction_store.save_batch([
        {"league":"Premier League","home":"Chelsea","away":"Man United",
         "prob_home":0.6,"prob_draw":0.2,"prob_away":0.2,"lambda_home":2.0,
         "lambda_away":1.0,"exp_goals":3.0,"corners":{"market_probs":{
             "exp_home_corners":5.0,"exp_away_corners":3.0,"exp_total_corners":8.0}},
         "cards":{"exp_home_yellows":1.0,"exp_away_yellows":2.0,"exp_total_yellows":3.0},
         "value_bets":[{"market":"Home","odds":2.0,"kelly_stake":0.02}]}],
        fixtures=[{"home":"Chelsea","away":"Man United","date":"2026-10-01","odds":{"Home":2.0}}])
    batch, rows = prediction_store.get_batch(batch_id)
    return batch, rows


def test_season_mapping_and_batch_scope(isolated_db):
    batch, rows = isolated_db
    assert football_season("2026-10-01") == "2627"
    assert football_season("2027-03-01") == "2627"
    assert required_league_seasons(rows) == [("Premier League","E0","2627")]


def test_exact_match_import_and_missing_stats_stay_missing(isolated_db):
    batch, rows = isolated_db
    csv = b"Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC,HY,AY,HR,AR\nE0,01/10/2026,Chelsea,Man United,2,1,6,,2,3,,1\n"
    report = import_results_csv(csv, rows)
    assert len(report["updates"]) == 1
    update = report["updates"][0]
    assert update["home_goals"] == 2 and update["away_goals"] == 1
    assert update["home_corners"] == 6
    assert "away_corners" not in update
    assert update["home_cards"] == 2 and update["away_cards"] == 3
    assert "home_red_cards" not in update
    assert update["away_red_cards"] == 1


def test_conflict_is_not_silently_overwritten(isolated_db):
    batch, rows = isolated_db
    pid = rows[0]["prediction_id"]
    first = save_result(pid, home_goals=1, away_goals=0, source="manual")
    assert first["saved"]
    conflict = save_result(pid, home_goals=2, away_goals=0, source="Football-Data.co.uk")
    assert not conflict["saved"] and conflict["conflict"]["home_goals"] == 1
    confirmed = save_result(pid, home_goals=2, away_goals=0, source="Football-Data.co.uk", allow_overwrite=True)
    assert confirmed["saved"]
    _, refreshed = prediction_store.get_batch(batch["batch_id"])
    assert refreshed[0]["home_goals"] == 2


def test_performance_metrics_and_saved_bet_roi(isolated_db):
    batch, rows = isolated_db
    pid=rows[0]["prediction_id"]
    save_result(pid, home_goals=2, away_goals=1)
    _, refreshed=prediction_store.get_batch(batch["batch_id"])
    summary=performance_summary(refreshed, bankroll=1000)
    assert summary["completed"] == 1
    assert summary["outcome_accuracy"] == 1
    assert summary["home_goals_mae"] == 0
    assert summary["bets_settled"] == 1
    assert summary["profit_loss"] == pytest.approx(20)
    assert summary["roi"] == pytest.approx(1.0)


def test_workbook_retains_eight_sheets_and_expanded_actual_results(isolated_db):
    batch, rows = isolated_db
    output=build_workbook(batch, rows)
    wb=load_workbook(io.BytesIO(output), read_only=True)
    assert wb.sheetnames == ["All Predictions","Value Bets","Goals Analysis","Corners Analysis",
                             "Cards Analysis","League Summary","Actual Results","Batch History"]
    headers=list(next(wb["Actual Results"].iter_rows(values_only=True)))
    assert "Season" in headers
    assert "Match Date" in headers
    assert "Actual Total Corners" in headers
    assert "Result Source" in headers
    assert "Expected Home Corners" in headers


def test_manual_score_correction_preserves_unsubmitted_stats(isolated_db):
    batch, rows = isolated_db
    pid=rows[0]["prediction_id"]
    save_result(pid, home_goals=1, away_goals=0, home_corners=7, away_corners=4)
    save_result(pid, home_goals=2, away_goals=0, allow_overwrite=True)
    _, refreshed=prediction_store.get_batch(batch["batch_id"])
    assert refreshed[0]["home_goals"] == 2
    assert refreshed[0]["home_corners"] == 7
    assert refreshed[0]["away_corners"] == 4


def test_legacy_database_gets_additive_result_migration(tmp_path, monkeypatch):
    db=tmp_path / "legacy.db"
    monkeypatch.setattr(prediction_store, "DB_PATH", db)
    with sqlite3.connect(db) as con:
        con.executescript("""
          CREATE TABLE batches(batch_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, model_version TEXT, fixture_count INTEGER NOT NULL, source TEXT, bankroll REAL);
          CREATE TABLE predictions(prediction_id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT NOT NULL, fixture_key TEXT NOT NULL, league TEXT, country TEXT, kickoff TEXT, home TEXT, away TEXT, odds_json TEXT, prediction_json TEXT NOT NULL);
          CREATE TABLE actual_results(prediction_id INTEGER PRIMARY KEY, home_goals REAL, away_goals REAL, home_corners REAL, away_corners REAL, home_cards REAL, away_cards REAL, status TEXT DEFAULT 'Final', updated_at TEXT NOT NULL);
        """)
    prediction_store.initialise_db()
    with sqlite3.connect(db) as con:
        cols={r[1] for r in con.execute("PRAGMA table_info(actual_results)")}
    assert {"home_red_cards","away_red_cards","source"} <= cols


def test_download_uses_batch_scope_and_cache(isolated_db, tmp_path):
    batch, rows = isolated_db
    class Response:
        content=b"Div,Date,HomeTeam,AwayTeam,FTHG,FTAG\\nE0,01/10/2026,Chelsea,Man United,2,1\\n"
        def raise_for_status(self): pass
    class Session:
        def __init__(self): self.calls=[]; self.headers={}
        def get(self,url,timeout): self.calls.append(url); return Response()
    session=Session()
    from datetime import datetime, timezone
    now=datetime(2026,11,18,tzinfo=timezone.utc)
    first=download_batch_results(rows,cache_dir=tmp_path,session=session,now=now)
    assert len(session.calls)==1
    assert "2627/E0.csv" in session.calls[0]
    assert first["downloaded"] == ["Premier League 2627"]
    second=download_batch_results(rows,cache_dir=tmp_path,session=session,now=now)
    assert len(session.calls)==1
    assert second["cached"] == ["Premier League 2627"]


def test_identical_import_does_not_replace_manual_provenance(isolated_db):
    batch, rows = isolated_db
    pid=rows[0]["prediction_id"]
    save_result(pid, home_goals=2, away_goals=1, source="manual")
    duplicate=save_result(pid, home_goals=2, away_goals=1, source="Football-Data.co.uk")
    assert duplicate["duplicate"]
    saved=prediction_store.get_actual_result(pid)
    assert saved["source"] == "manual"
