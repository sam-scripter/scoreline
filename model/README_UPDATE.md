# Football Predictor — coordinated update

This bundle contains complete replacement files for the existing Football Predictor project.
It is an overlay update, not a rebuilt application.

## Files

- `app.py` — fixes tab 5 / tab 6 content, adds Refresh Actual Results, preserves manual CSV import, corrects dynamic manual-result labels, displays corner breakdowns and performance metrics.
- `football_data_import.py` — exact league/season/date/home/away matching, targeted Football-Data downloads, local caching and download throttling.
- `prediction_store.py` — additive SQLite schema migration and conflict-safe result storage.
- `results_tracker.py` — result evaluation, goals/corners/yellow-card error metrics and settlement of supported saved value bets.
- `excel_export.py` — preserves all eight worksheets and expands Actual Results.
- `tests/test_results_enhancements.py` — tests for matching, caching, migrations, conflicts, performance and workbook output.

## Apply safely

1. Make a backup of your existing database before starting:
   `copy data\prediction_history.db data\prediction_history.db.backup`
   (PowerShell / Windows)
2. Copy the files in this bundle into the matching locations in your existing `football_predictor` folder, allowing replacement of the five Python modules and adding the new test file.
3. **Do not replace** `.env`, any trained `.pkl` model/artifact, `data/prediction_history.db`, or your existing `requirements.txt`.
4. Open a terminal in the project folder and activate your existing virtual environment.
5. Run:
   `python -m pytest -q`
6. Start the app:
   `streamlit run app.py`

The database upgrade is additive: it adds `home_red_cards`, `away_red_cards`, and `source` to `actual_results` if they are missing. It does not delete prediction batches or replace prediction JSON/odds.

## Git commands

Review changes first:

```bash
git status
git diff -- app.py football_data_import.py prediction_store.py results_tracker.py excel_export.py
```

Then commit and push:

```bash
git add app.py football_data_import.py prediction_store.py results_tracker.py excel_export.py tests/test_results_enhancements.py
git commit -m "Add safe actual results retrieval and analysis"
git push
```

## Important data-use condition

The automatic downloader only requests the league/season CSVs represented by the selected batch. It caches each CSV and enforces a minimum 3.5-day interval between requests for that CSV. The official Football-Data.co.uk fair-use guidance describes the free data as intended for private individuals and academic interest/research, with light automated downloads limited to twice weekly. Commercial or data-training use should not proceed without appropriate permission or a licensed alternative.

Official pages:
- https://www.football-data.co.uk/data.php
- https://www.football-data.co.uk/contact.php

## Known limitation: exact-score accuracy

The existing prediction snapshots save 1X2 probabilities and expected goals, but do not save a selected exact score or score-probability matrix. The update therefore does not invent an exact-score prediction for old batches. The exact-score metric displays as unavailable until the model's future prediction snapshots explicitly store that output.

## Test scope

The existing test suite plus the new enhancement tests pass in the supplied project environment. The downloader is tested with a mocked CSV response and cache; no live bulk download was run. The Streamlit UI should still be opened locally to verify the controls and navigation in the user's own environment.


## Chronological validation correction

`train.py` now globally orders engineered rows by match date before splitting.
`chronological_date_splits()` splits unique calendar dates, keeping simultaneous
fixtures together. Walk-forward calibration uses a later date block separate from
the model-fit dates; folds without enough separate calibration data are skipped
rather than calibrated on their own training observations. The feature cache
version was incremented so older league-ordered cached features are invalidated.

## Results refresh

The Prediction Analysis refresh button now downloads only the league/season CSVs
needed by the selected batch. Each CSV is cached and requests are limited to one
refresh per 3.5 days. Check Football-Data.co.uk's current usage terms before use.

## Security

The distributable project intentionally excludes `.env`. Create it locally from
`.env.example`, set a new password, and never commit it. Any password that was
previously included in a shared archive or repository must be rotated.
