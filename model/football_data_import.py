"""Import Football-Data.co.uk results from local cache or user-supplied CSVs.

This module processes local files only and does not scrape or download data.
"""
from __future__ import annotations
import io
import re
import unicodedata
import pandas as pd
from config import LEAGUE_CONFIG

DIV_TO_LEAGUE = {str(v.get('code', '')).upper(): k for k, v in LEAGUE_CONFIG.items()}
LEAGUE_TO_DIV = {k: str(v.get('code', '')).upper() for k, v in LEAGUE_CONFIG.items()}


def _normalise_team(value: object) -> str:
    text = unicodedata.normalize('NFKD', str(value or '')).encode('ascii', 'ignore').decode('ascii')
    text = text.casefold().replace('&', 'and')
    return re.sub(r'[^a-z0-9]+', '', text)


def _parse_match_date(value):
    """Parse ISO dates year-first and Football-Data dates day-first."""
    if value is None or pd.isna(value):
        return pd.NaT
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return pd.NaT
        if re.match(r'^\d{4}[-/]\d{1,2}[-/]\d{1,2}$', value):
            return pd.to_datetime(value, yearfirst=True, dayfirst=False, errors='coerce')
        return pd.to_datetime(value, dayfirst=True, errors='coerce')
    return pd.to_datetime(value, errors='coerce')


def _date_series(series: pd.Series) -> pd.Series:
    return series.map(_parse_match_date).dt.date


def football_season(value):
    """Return Football-Data season token, e.g. 2627, for a match date."""
    dt = _parse_match_date(value)
    if pd.isna(dt):
        return None
    start_year = dt.year if dt.month >= 7 else dt.year - 1
    return f'{start_year % 100:02d}{(start_year + 1) % 100:02d}'


def required_league_seasons(stored_rows):
    """List the league/season pairs represented in a saved batch."""
    required = set()
    for row in stored_rows:
        league = str(row.get('league') or '').strip()
        code = LEAGUE_TO_DIV.get(league)
        season = football_season(row.get('kickoff'))
        if code and season:
            required.add((league, code, season))
    return sorted(required)


def _read_csv(upload) -> pd.DataFrame:
    if isinstance(upload, pd.DataFrame):
        return upload.copy()
    raw = upload.getvalue() if hasattr(upload, 'getvalue') else upload
    if isinstance(raw, str):
        raw = raw.encode('utf-8-sig')
    last_error = None
    for encoding in ('utf-8-sig', 'cp1252', 'latin1'):
        try:
            return pd.read_csv(io.BytesIO(raw), encoding=encoding)
        except Exception as exc:
            last_error = exc
    raise ValueError(f'Could not read CSV: {last_error}')


def _first_present(row, names):
    for name in names:
        value = row.get(name)
        if value is not None and pd.notna(value):
            return value
    return None


def import_results_csv(upload, stored_rows: list[dict], league_override: str | None = None) -> dict:
    """Match completed CSV rows to this batch; unrelated CSV rows are ignored.

    Match key: canonical league + football season + calendar date + home team
    + away team. Only unmatched saved predictions are returned as unmatched.
    """
    df = _read_csv(upload)
    df.columns = [str(c).strip() for c in df.columns]
    # Football-Data historically uses FTHG/FTAG; some exports use HG/AG.
    required = {'HomeTeam', 'AwayTeam', 'Date'}
    missing = required - set(df.columns)
    if missing:
        raise ValueError('CSV is missing required columns: ' + ', '.join(sorted(missing)))
    home_goals_col = 'FTHG' if 'FTHG' in df.columns else ('HG' if 'HG' in df.columns else None)
    away_goals_col = 'FTAG' if 'FTAG' in df.columns else ('AG' if 'AG' in df.columns else None)
    if not home_goals_col or not away_goals_col:
        raise ValueError('CSV must contain FTHG/FTAG (or HG/AG) full-time score columns.')

    df['_match_date'] = _date_series(df['Date'])
    if 'Div' in df.columns:
        df['_league'] = df['Div'].astype(str).str.strip().str.upper().map(DIV_TO_LEAGUE)
        if league_override:
            df['_league'] = df['_league'].fillna(league_override)
    elif league_override:
        df['_league'] = league_override
    else:
        raise ValueError('This CSV has no Div column. Select the league before importing it.')

    lookup: dict[tuple, list[dict]] = {}
    valid_targets = []
    for row in stored_rows:
        dt = _parse_match_date(row.get('kickoff'))
        if pd.isna(dt):
            continue
        league = str(row.get('league') or '').strip()
        key = (league.casefold(), football_season(dt), dt.date(),
               _normalise_team(row.get('home')), _normalise_team(row.get('away')))
        lookup.setdefault(key, []).append(row)
        valid_targets.append((key, row))

    updates, ambiguous, duplicates = [], [], 0
    matched_ids = set()
    seen_source_keys = set()
    for _, source in df.iterrows():
        match_date = source['_match_date']
        hg = source.get(home_goals_col)
        ag = source.get(away_goals_col)
        if pd.isna(match_date) or pd.isna(hg) or pd.isna(ag):
            continue  # Not a completed result.
        league = source.get('_league')
        if not isinstance(league, str) or not league.strip():
            continue
        season = football_season(match_date)
        key = (league.casefold(), season, match_date,
               _normalise_team(source.get('HomeTeam')),
               _normalise_team(source.get('AwayTeam')))
        candidates = lookup.get(key, [])
        if len(candidates) > 1:
            ambiguous.append(f"{league} {season}: {source.get('HomeTeam')} vs {source.get('AwayTeam')} ({match_date}) — multiple saved predictions match")
            continue
        if not candidates:
            continue  # Full-season CSVs contain many fixtures outside this batch.
        target = candidates[0]
        pid = int(target['prediction_id'])
        if pid in seen_source_keys:
            duplicates += 1
            continue
        seen_source_keys.add(pid)
        matched_ids.add(pid)
        values = {
            'prediction_id': pid,
            'home_goals': int(float(hg)),
            'away_goals': int(float(ag)),
            'status': 'Final',
            'source': 'Football-Data.co.uk',
        }
        # Preserve source meanings: yellow cards and red cards are separate.
        for col, dest in (
            ('HC', 'home_corners'), ('AC', 'away_corners'),
            ('HY', 'home_cards'), ('AY', 'away_cards'),
            ('HR', 'home_red_cards'), ('AR', 'away_red_cards'),
        ):
            value = source.get(col)
            if col in df.columns and value is not None and pd.notna(value):
                values[dest] = int(float(value))
        updates.append(values)

    unmatched = []
    for key, row in valid_targets:
        if int(row['prediction_id']) not in matched_ids:
            unmatched.append(
                f"{row.get('league')} {key[1]}: {row.get('home')} vs {row.get('away')} "
                f"({key[2]}) — no exact league/season/date/team match in uploaded CSV"
            )
    return {
        'updates': updates,
        'unmatched': unmatched,
        'ambiguous': ambiguous,
        'duplicates': duplicates,
        'rows_read': len(df),
        'source_columns': list(df.columns),
    }


def import_cached_results(stored_rows: list[dict], cache_dir) -> dict:
    """Match a saved prediction batch against the local actual-results cache.

    Reads only the league/season CSV files required by these predictions.
    No network request is made. Missing cache files are reported to the UI.
    """
    from pathlib import Path
    import json

    cache_dir = Path(cache_dir)
    required = required_league_seasons(stored_rows)
    combined_updates = []
    missing_files = []
    cache_timestamps = []
    rows_read = 0
    duplicates = 0
    ambiguous = []
    available_files = []

    for league, code, season in required:
        csv_path = cache_dir / f"{code}_{season}.csv"
        meta_path = cache_dir / f"{code}_{season}.json"
        if not csv_path.exists():
            missing_files.append(f"{league} ({code}_{season}.csv)")
            continue

        try:
            report = import_results_csv(csv_path.read_bytes(), stored_rows)
        except Exception as exc:
            missing_files.append(f"{league} ({code}_{season}.csv): {exc}")
            continue

        available_files.append(csv_path.name)
        combined_updates.extend(report.get("updates", []))
        rows_read += int(report.get("rows_read", 0))
        duplicates += int(report.get("duplicates", 0))
        ambiguous.extend(report.get("ambiguous", []))

        if meta_path.exists():
            try:
                metadata = json.loads(meta_path.read_text(encoding="utf-8"))
                fetched_at = metadata.get("fetched_at") or metadata.get("attempted_at")
                if fetched_at:
                    cache_timestamps.append(str(fetched_at))
            except Exception:
                pass

    # A prediction must never receive two updates from separate cache files.
    unique_updates = {}
    for item in combined_updates:
        pid = int(item["prediction_id"])
        if pid in unique_updates:
            duplicates += 1
            continue
        unique_updates[pid] = item

    matched_ids = set(unique_updates)
    missing_predictions = [
        f"{r.get('league')}: {r.get('home')} vs {r.get('away')} ({r.get('kickoff')})"
        for r in stored_rows
        if int(r.get("prediction_id") or 0) not in matched_ids
        and not (r.get("home_goals") is not None and r.get("away_goals") is not None)
    ]

    return {
        "updates": list(unique_updates.values()),
        "required_files": [f"{code}_{season}.csv" for _, code, season in required],
        "available_files": available_files,
        "missing_files": missing_files,
        "missing_predictions": missing_predictions,
        "ambiguous": ambiguous,
        "duplicates": duplicates,
        "rows_read": rows_read,
        "cache_last_updated": max(cache_timestamps) if cache_timestamps else None,
    }


def download_batch_results(stored_rows: list[dict], cache_dir='cache/actual_results',
                           session=None, now=None, min_interval_days=3.5) -> dict:
    """Refresh only the Football-Data league/season CSVs needed by a batch.

    Downloads are rate-limited per CSV and cached with fetch metadata. This is
    intentionally conservative: it does not loop over every league/season.
    """
    from pathlib import Path
    from datetime import datetime, timezone, timedelta
    import json
    import requests

    cache_dir = Path(cache_dir)
    cache_dir.mkdir(parents=True, exist_ok=True)
    session = session or requests.Session()
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    downloaded, cached, deferred, failures = [], [], [], []
    for league, code, season in required_league_seasons(stored_rows):
        csv_path = cache_dir / f'{code}_{season}.csv'
        meta_path = cache_dir / f'{code}_{season}.json'
        metadata = {}
        if meta_path.exists():
            try:
                metadata = json.loads(meta_path.read_text(encoding='utf-8'))
            except Exception:
                metadata = {}
        stamp = metadata.get('fetched_at') or metadata.get('attempted_at')
        last_fetch = None
        if stamp:
            try:
                last_fetch = datetime.fromisoformat(str(stamp).replace('Z', '+00:00'))
                if last_fetch.tzinfo is None:
                    last_fetch = last_fetch.replace(tzinfo=timezone.utc)
            except ValueError:
                last_fetch = None

        if csv_path.exists() and last_fetch and now - last_fetch < timedelta(days=min_interval_days):
            cached.append(f'{league} {season}')
            continue
        if last_fetch and now - last_fetch < timedelta(days=min_interval_days):
            deferred.append(f'{league} {season}')
            continue

        url = f'https://www.football-data.co.uk/mmz4281/{season}/{code}.csv'
        try:
            response = session.get(url, timeout=(10, 30))
            response.raise_for_status()
            if not response.content:
                raise ValueError('empty CSV response')
            # Validate the file before replacing a known-good cache.
            parsed = _read_csv(response.content)
            required = {'Date', 'HomeTeam', 'AwayTeam'}
            if not required.issubset(parsed.columns):
                raise ValueError('downloaded CSV is missing match columns')
            temp_path = csv_path.with_suffix('.csv.tmp')
            temp_path.write_bytes(response.content)
            temp_path.replace(csv_path)
            metadata = {'league': league, 'code': code, 'season': season,
                        'fetched_at': now.isoformat(), 'url': url,
                        'rows': int(len(parsed))}
            meta_path.write_text(json.dumps(metadata, indent=2), encoding='utf-8')
            downloaded.append(f'{league} {season}')
        except Exception as exc:
            failures.append(f'{league} {season}: {exc}')
            # Record failed attempts to avoid repeatedly hitting an unavailable URL.
            metadata.update({'league': league, 'code': code, 'season': season,
                             'attempted_at': now.isoformat(), 'error': str(exc)})
            meta_path.write_text(json.dumps(metadata, indent=2), encoding='utf-8')

    report = import_cached_results(stored_rows, cache_dir)
    report.update({'downloaded': downloaded, 'cached': cached,
                   'deferred': deferred, 'download_failures': failures})
    return report
