"""Persistent SQLite storage for immutable football prediction batches."""
from __future__ import annotations
import json, sqlite3, uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / 'data' / 'prediction_history.db'

def _connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute('PRAGMA journal_mode=WAL')
    con.execute('PRAGMA foreign_keys=ON')
    return con

def initialise_db():
    with _connect() as con:
        con.executescript('''
        CREATE TABLE IF NOT EXISTS batches (
          batch_id TEXT PRIMARY KEY, created_at TEXT NOT NULL,
          model_version TEXT, fixture_count INTEGER NOT NULL,
          source TEXT, bankroll REAL
        );
        CREATE TABLE IF NOT EXISTS predictions (
          prediction_id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_id TEXT NOT NULL REFERENCES batches(batch_id) ON DELETE CASCADE,
          fixture_key TEXT NOT NULL, league TEXT, country TEXT,
          kickoff TEXT, home TEXT, away TEXT, odds_json TEXT,
          prediction_json TEXT NOT NULL,
          UNIQUE(batch_id, fixture_key)
        );
        CREATE TABLE IF NOT EXISTS actual_results (
          prediction_id INTEGER PRIMARY KEY REFERENCES predictions(prediction_id) ON DELETE CASCADE,
          home_goals REAL, away_goals REAL, home_corners REAL, away_corners REAL,
          home_cards REAL, away_cards REAL, home_red_cards REAL, away_red_cards REAL,
          source TEXT DEFAULT 'manual', status TEXT DEFAULT 'Final', updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_predictions_batch ON predictions(batch_id);
        ''')
        columns = {r['name'] for r in con.execute("PRAGMA table_info(actual_results)")}
        for name, declaration in (('home_red_cards', 'REAL'), ('away_red_cards', 'REAL'), ('source', "TEXT DEFAULT 'manual'")):
            if name not in columns:
                con.execute(f'ALTER TABLE actual_results ADD COLUMN {name} {declaration}')

def _json(value):
    return json.dumps(value, default=str, ensure_ascii=False, allow_nan=False)

def save_batch(results: list[dict], fixtures: list[dict] | None = None, model_version='XGBoost + Dixon-Coles', source='app', bankroll=None):
    """Save a new immutable batch. Returns existing ID only if caller supplies it via session."""
    initialise_db()
    batch_id = str(uuid.uuid4())
    fixture_lookup = {}
    for f in fixtures or []:
        h, a = str(f.get('home','')).strip().casefold(), str(f.get('away','')).strip().casefold()
        fixture_lookup[(h,a)] = f
    now = datetime.now(timezone.utc).isoformat(timespec='seconds')
    with _connect() as con:
        con.execute('INSERT INTO batches VALUES (?,?,?,?,?,?)', (batch_id, now, model_version, len(results), source, bankroll))
        for r in results:
            h, a = str(r.get('home','')), str(r.get('away',''))
            f = fixture_lookup.get((h.strip().casefold(), a.strip().casefold()), {})
            key = '|'.join([str(r.get('league','')), h, a, str(f.get('date', f.get('kickoff','')))])
            odds = f.get('odds', r.get('odds', {}))
            con.execute('''INSERT INTO predictions
              (batch_id,fixture_key,league,country,kickoff,home,away,odds_json,prediction_json)
              VALUES (?,?,?,?,?,?,?,?,?)''', (batch_id,key,r.get('league'),f.get('country'),str(f.get('date',f.get('kickoff',''))),h,a,_json(odds),_json(r)))
    return batch_id

def list_batches():
    initialise_db()
    with _connect() as con:
        return [dict(x) for x in con.execute('SELECT * FROM batches ORDER BY created_at DESC')]

def get_batch(batch_id):
    initialise_db()
    with _connect() as con:
        batch = con.execute('SELECT * FROM batches WHERE batch_id=?',(batch_id,)).fetchone()
        if not batch: return None, []
        rows = con.execute('''SELECT p.*, a.home_goals,a.away_goals,a.home_corners,a.away_corners,
          a.home_cards,a.away_cards,a.home_red_cards,a.away_red_cards,a.source AS result_source,a.status AS result_status,a.updated_at AS result_updated_at
          FROM predictions p LEFT JOIN actual_results a USING(prediction_id)
          WHERE p.batch_id=? ORDER BY p.prediction_id''',(batch_id,)).fetchall()
        return dict(batch), [dict(r) for r in rows]


def get_actual_result(prediction_id):
    initialise_db()
    with _connect() as con:
        row = con.execute('SELECT * FROM actual_results WHERE prediction_id=?', (int(prediction_id),)).fetchone()
        return dict(row) if row else None


def upsert_actual_result(prediction_id, allow_overwrite=False, **values):
    """Save result data without silently replacing an existing verified result."""
    allowed = {'home_goals','away_goals','home_corners','away_corners','home_cards',
               'away_cards','home_red_cards','away_red_cards','status','source'}
    payload = {k:v for k,v in values.items() if k in allowed}
    current = get_actual_result(prediction_id)
    if current:
        differences = {k:(current.get(k),v) for k,v in payload.items()
                       if k not in {'source','status'} and v is not None
                       and current.get(k) is not None and current.get(k) != v}
        if differences and not allow_overwrite:
            return {'saved':False,'conflict':current,'differences':differences}
        if allow_overwrite:
            # None means "not supplied", never "clear this value".
            payload = {k:v for k,v in payload.items()
                       if k in {'source','status'} or v is not None}
        else:
            # Merge only genuinely missing statistics. If the incoming row
            # adds nothing, preserve both the original values and provenance.
            additions = {k:v for k,v in payload.items()
                         if k not in {'source','status'} and v is not None
                         and current.get(k) is None}
            if not additions:
                return {'saved':False,'duplicate':True,'conflict':current}
            payload = additions
            old_source = current.get('source') or 'unknown'
            new_source = values.get('source') or 'unknown'
            if new_source not in old_source:
                payload['source'] = f"{old_source}; {new_source}"
            payload['status'] = values.get('status') or current.get('status') or 'Final'
    payload.setdefault('source','manual')
    payload['updated_at'] = datetime.now(timezone.utc).isoformat(timespec='seconds')
    cols=','.join(payload); marks=','.join('?' for _ in payload)
    updates=','.join(f'{c}=excluded.{c}' for c in payload if c!='updated_at')
    sql = f"INSERT INTO actual_results(prediction_id,{cols}) VALUES (?,{marks}) ON CONFLICT(prediction_id) DO UPDATE SET {updates}, updated_at=excluded.updated_at"
    with _connect() as con:
        con.execute(sql, [int(prediction_id),*payload.values()])
    return {'saved':True,'conflict':None}
