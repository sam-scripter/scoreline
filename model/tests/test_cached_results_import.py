import json

from football_data_import import import_cached_results


def test_import_cached_results_matches_only_completed_prediction(tmp_path):
    csv_text = chr(10).join([
        "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,HC,AC,HY,AY,HR,AR",
        "E0,06/11/2026,Everton,Coventry,2,1,5,4,2,1,0,0",
        "E0,07/11/2026,Arsenal,Chelsea,,,,,,,,",
    ])
    (tmp_path / "E0_2627.csv").write_text(csv_text, encoding="utf-8")
    (tmp_path / "E0_2627.json").write_text(
        json.dumps({"fetched_at": "2026-11-18T10:00:00Z"}),
        encoding="utf-8",
    )
    rows = [{
        "prediction_id": 10,
        "league": "Premier League",
        "kickoff": "06/11/2026",
        "home": "Everton",
        "away": "Coventry",
        "home_goals": None,
        "away_goals": None,
    }]

    report = import_cached_results(rows, tmp_path)

    assert len(report["updates"]) == 1
    assert report["updates"][0]["prediction_id"] == 10
    assert report["updates"][0]["home_goals"] == 2
    assert report["updates"][0]["away_goals"] == 1
    assert report["updates"][0]["home_corners"] == 5
    assert report["updates"][0]["home_red_cards"] == 0
    assert report["missing_files"] == []
    assert report["missing_predictions"] == []
    assert report["cache_last_updated"] == "2026-11-18T10:00:00Z"


def test_import_cached_results_reports_missing_cache_file(tmp_path):
    rows = [{
        "prediction_id": 11,
        "league": "Premier League",
        "kickoff": "06/11/2026",
        "home": "Everton",
        "away": "Coventry",
        "home_goals": None,
        "away_goals": None,
    }]

    report = import_cached_results(rows, tmp_path)

    assert report["updates"] == []
    assert report["missing_files"] == ["Premier League (E0_2627.csv)"]
    assert len(report["missing_predictions"]) == 1
