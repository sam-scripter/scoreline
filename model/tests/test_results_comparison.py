import io
import sqlite3
import pandas as pd
import pytest

import prediction_store
from football_data_import import import_results_csv, football_season, required_league_seasons
from results_tracker import save_result, performance_frame, performance_summary
from excel_export import build_workbook
from openpyxl import load_workbook


@pytest.fixture
def isolated_batch(tmp_path, monkeypatch):
    monkeypatch.setattr(prediction_store, 'DB_PATH', tmp_path / 'history.db')
    prediction_store.initialise_db()
    batch_id = prediction_store.save_batch([
        {'league':'Premier League','home':'Chelsea','away':'Man United',
         'prob_home':0.60,'prob_draw':0.20,'prob_away':0.20,
         'lambda_home':2.0,'lambda_away':1.0,'exp_goals':3.0,
         'corners':{'market_probs':{'exp_home_corners':5.0,'exp_away_corners':3.0,'exp_total_corners':8.0}},
         'cards':{'exp_home_yellows':1.0,'exp_away_yellows':2.0,'exp_total_yellows':3.0}},
        {'league':'Premier League','home':'Arsenal','away':'Liverpool',
         'prob_home':0.25,'prob_draw':0.25,'prob_away':0.50,
         'lambda_home':1.2,'lambda_away':1.8,'exp_goals':3.0},
    ], fixtures=[
        {'home':'Chelsea','away':'Man United','date':'2026-10-01'},
        {'home':'Arsenal','away':'Liverpool','date':'2026-10-02'},
    ])
    return prediction_store.get_batch(batch_id)


def test_day_first_and_iso_season_dates():
    assert football_season('06/11/2026') == '2627'
    assert football_season('2026-11-06') == '2627'
    assert football_season('11/06/2026') == '2526'


def test_required_seasons_only_selected_batch(isolated_batch):
    _, rows = isolated_batch
    assert required_league_seasons(rows) == [('Premier League', 'E0', '2627')]


def test_import_only_matches_selected_predictions_and_not_all_csv_rows(isolated_batch):
    _, rows = isolated_batch
    csv = b'''Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC,HY,AY,HR,AR
E0,01/10/2026,Chelsea,Man United,2,1,6,4,2,3,0,1
E0,02/10/2026,Arsenal,Liverpool,0,2,3,7,1,2,0,0
E0,03/10/2026,Unrelated FC,Other FC,4,0,8,2,1,0,0,0
'''
    report = import_results_csv(csv, rows)
    assert len(report['updates']) == 2
    assert report['unmatched'] == []
    assert report['updates'][0]['home_cards'] == 2
    assert report['updates'][0]['away_cards'] == 3
    assert report['updates'][0]['away_red_cards'] == 1
    assert report['updates'][0]['home_corners'] == 6


def test_unmatched_is_counted_from_saved_batch_not_csv(isolated_batch):
    _, rows = isolated_batch
    csv = b'''Div,Date,HomeTeam,AwayTeam,FTHG,FTAG
E0,01/10/2026,Chelsea,Man United,2,1
E0,03/10/2026,Unrelated FC,Other FC,4,0
'''
    report = import_results_csv(csv, rows)
    assert len(report['updates']) == 1
    assert len(report['unmatched']) == 1
    assert 'Arsenal vs Liverpool' in report['unmatched'][0]


def test_comparison_uses_saved_probabilities_and_expected_goals(isolated_batch):
    batch, rows = isolated_batch
    save_result(rows[0]['prediction_id'], home_goals=2, away_goals=1,
                home_corners=6, away_corners=4, home_cards=2, away_cards=3)
    _, refreshed = prediction_store.get_batch(batch['batch_id'])
    frame = performance_frame(refreshed)
    assert len(frame) == 1
    record = frame.iloc[0]
    assert record['Predicted Outcome'] == 'Home'
    assert record['Actual Outcome'] == 'Home'
    assert bool(record['Outcome Correct']) is True
    assert record['Predicted Home Win %'] == pytest.approx(60.0)
    assert record['Expected Home Goals'] == pytest.approx(2.0)
    assert record['Home Goals Error'] == pytest.approx(0.0)
    summary = performance_summary(refreshed)
    assert summary['completed'] == 1
    assert summary['outcome_accuracy'] == pytest.approx(1.0)
    assert summary['home_goals_mae'] == pytest.approx(0.0)
    assert summary['away_goals_mae'] == pytest.approx(0.0)
    assert summary['total_goals_mae'] == pytest.approx(0.0)
    assert summary['brier_score'] is not None


def test_manual_result_is_not_silently_overwritten(isolated_batch):
    batch, rows = isolated_batch
    pid = rows[0]['prediction_id']
    save_result(pid, home_goals=1, away_goals=0, source='manual')
    conflict = save_result(pid, home_goals=2, away_goals=1, source='Football-Data.co.uk')
    assert conflict['saved'] is False
    assert conflict['conflict']['home_goals'] == 1
    save_result(pid, home_goals=2, away_goals=1, source='Football-Data.co.uk', allow_overwrite=True)
    _, refreshed = prediction_store.get_batch(batch['batch_id'])
    assert refreshed[0]['home_goals'] == 2


def test_workbook_has_actual_vs_predicted_fields(isolated_batch):
    batch, rows = isolated_batch
    save_result(rows[0]['prediction_id'], home_goals=2, away_goals=1)
    _, refreshed = prediction_store.get_batch(batch['batch_id'])
    wb = load_workbook(io.BytesIO(build_workbook(batch, refreshed)), read_only=True)
    assert 'Actual Results' in wb.sheetnames
    headers = list(next(wb['Actual Results'].iter_rows(values_only=True)))
    for col in ('Predicted Outcome','Actual Outcome','Outcome Correct',
                'Home Goals Absolute Error','Away Goals Absolute Error',
                'Total Goals Absolute Error','Home Expected Goals','Actual Home Goals'):
        assert col in headers


def test_legacy_database_migration_adds_result_provenance(tmp_path, monkeypatch):
    db = tmp_path / 'legacy.db'
    monkeypatch.setattr(prediction_store, 'DB_PATH', db)
    with sqlite3.connect(db) as con:
        con.executescript('''
        CREATE TABLE batches(batch_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, model_version TEXT, fixture_count INTEGER NOT NULL, source TEXT, bankroll REAL);
        CREATE TABLE predictions(prediction_id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT NOT NULL, fixture_key TEXT NOT NULL, league TEXT, country TEXT, kickoff TEXT, home TEXT, away TEXT, odds_json TEXT, prediction_json TEXT NOT NULL);
        CREATE TABLE actual_results(prediction_id INTEGER PRIMARY KEY, home_goals REAL, away_goals REAL, home_corners REAL, away_corners REAL, home_cards REAL, away_cards REAL, status TEXT DEFAULT 'Final', updated_at TEXT NOT NULL);
        ''')
    prediction_store.initialise_db()
    with sqlite3.connect(db) as con:
        cols = {r[1] for r in con.execute('PRAGMA table_info(actual_results)')}
    assert {'home_red_cards','away_red_cards','source'} <= cols
