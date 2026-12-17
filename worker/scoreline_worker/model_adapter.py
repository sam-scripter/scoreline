"""
model_adapter.py: the ONLY file in Scoreline that knows how the model owner's code works.

Everything else in the worker calls this file and gets plain Python data back
(dicts, lists, floats, strings), ready to be stored as JSON or in database rows.
If the owner renames a function or changes what it returns, this file is the
one place to update.

His code lives in model/ (synced by scripts/sync-model.sh). We import his
modules exactly as his Streamlit app does, so the site gives the same numbers
as his app for the same fixture.
"""
from __future__ import annotations

import logging
import os
import sys
import threading
from datetime import datetime, timezone
from pathlib import Path

import joblib

# Where his folder is. In the Docker image it is /app/model; set MODEL_DIR to
# run the adapter elsewhere (for example on your laptop without Docker).
MODEL_DIR = Path(os.environ.get("MODEL_DIR", "/app/model")).resolve()
# Where downloaded fixture files are cached. Must be writable by the worker user.
CACHE_DIR = Path(os.environ.get("CACHE_DIR", str(MODEL_DIR / "cache")))

# His modules import each other by bare name ("from models import ..."),
# so his folder must be on Python's import path BEFORE we import them.
if str(MODEL_DIR) not in sys.path:
    sys.path.insert(0, str(MODEL_DIR))

import fixtures as owner_fixtures                     # noqa: E402  (his fixtures.py)
import football_data_import as owner_results          # noqa: E402  (his results downloader)
from cards import predict_cards                       # noqa: E402
from corners import predict_corners                   # noqa: E402
from models import predict_multiple_fixtures          # noqa: E402

from .markets import family_of                        # noqa: E402

log = logging.getLogger(__name__)


class UnknownTeamError(ValueError):
    """A team name could not be matched to a team the model knows."""


def _f(value) -> float | None:
    """Convert numpy numbers (np.float64 etc.) to plain floats; JSON can't store numpy."""
    return None if value is None else float(value)


def _bookmaker_odds(odds: dict | None) -> dict[str, float]:
    """Map the fixture file's odds onto the model's market names.

    His fixtures module returns {"Home": 1.95, "Draw": 3.6, "Away": 3.6,
    "OverUnder": {"Over2.5": 1.67, ...}, "AsianHandicap": {"Home": 1.98, ...}}.
    We do this mapping ourselves instead of using his calculate_value(), which
    currently pairs the Asian handicap prices with the Home/Away win markets
    (reported to the model owner).
    """
    if not odds:
        return {}
    out = {k: float(odds[k]) for k in ("Home", "Draw", "Away")
           if isinstance(odds.get(k), (int, float))}
    over_under = odds.get("OverUnder") or {}
    for key, market in (("Over2.5", "Over 2.5"), ("Under2.5", "Under 2.5")):
        if isinstance(over_under.get(key), (int, float)):
            out[market] = float(over_under[key])
    # Asian handicap prices are left out on purpose: they only make sense with
    # the handicap line (for example -0.5), which his parser does not keep.
    return out


class Predictor:
    """Loads the trained model files once and answers prediction requests.

    Loading takes a few seconds and a few hundred MB of memory, so the worker
    creates ONE Predictor at start-up and reuses it for every prediction.
    """

    def __init__(self) -> None:
        def load(name: str):
            return joblib.load(MODEL_DIR / name)

        # The same files, loaded the same way, as his app.py load_all_models().
        self.final_model = load("final_model.pkl")        # calibrated XGBoost
        self.dc_models = load("dc_models.pkl")            # Dixon-Coles, one per league
        self.feature_cols = load("feature_cols.pkl")      # the 67 feature names
        self.df = load("processed_data.pkl")              # match history the features come from
        self.team_mapping = load("team_mapping.pkl")
        self.all_teams = load("all_teams.pkl")
        self.corner_models = load("corner_model.pkl")["models"]
        self.card_models = load("card_model.pkl")["models"]

        # Current-season team lists, corrected for promotions and relegations
        # exactly as his app does before resolving fixture names.
        current = load("current_teams.pkl") or {}
        self.current_teams_by_league, _ = owner_fixtures.apply_season_overrides(
            current.get("current_teams_by_league", {})
        )

        # Which of his commits these files came from (written by sync-model.sh).
        # Every stored prediction is tagged with it.
        version_file = MODEL_DIR / "UPSTREAM_COMMIT"
        self.model_version = (
            version_file.read_text().strip()[:12] if version_file.exists() else "unknown"
        )
        log.info("Model loaded: version %s, %d leagues", self.model_version, len(self.dc_models))
        
        # The refresh job and the custom-prediction runner work in different
        # threads but share this one Predictor. His code wasn't written to run
        # twice at the same time, so predict() lets only one call in at a time.
        # A custom request waits at most one prediction (~2 s) for the refresh.
        self._lock = threading.Lock()

    # ------------------------------------------------------------------
    # Team names
    # ------------------------------------------------------------------
    def resolve(self, league: str, home_raw: str, away_raw: str, candidates=None) -> tuple[str, str]:
        """Turn names as typed or as spelled in the fixture file into the model's names.

        Uses his strict resolver, which refuses to swap one team for another.
        Raises UnknownTeamError instead of guessing.
        """
        res = owner_fixtures.resolve_fixture(
            league, home_raw, away_raw, self.current_teams_by_league, self.all_teams,
            fixture_candidates=candidates,
        )
        if res["status"] != "valid":
            raise UnknownTeamError(
                f"Could not match: {res['home']['message']} / {res['away']['message']}"
            )
        return res["home"]["resolved"], res["away"]["resolved"]

    # ------------------------------------------------------------------
    # One fixture
    # ------------------------------------------------------------------
    def predict(self, league: str, home: str, away: str,
                date: str | None = None, time: str | None = None,
                odds: dict | None = None) -> dict:
        """Run every model on one fixture and return plain, JSON-ready data.

        home/away must already be resolved names (see resolve()).
        date is his format, "dd/mm/yyyy"; odds is the dict his fixtures module
        extracts from the fixture file, or None.
        """
        with self._lock:
            return self._predict(league, home, away, date, time, odds)

    def _predict(self, league, home, away, date, time, odds) -> dict:
        """The actual work of predict(); always called with the lock held."""
        # Odds are NOT passed to his code (see _bookmaker_odds); we attach them below.
        fixture = {"league": league, "home": home, "away": away}
        if date:
            fixture["date"] = date

        # Same call his app makes: the Dixon-Coles + XGBoost ensemble and the goal markets.
        results, errors, warnings = predict_multiple_fixtures(
            [fixture], self.final_model, self.dc_models, self.feature_cols,
            self.df, self.team_mapping, self.all_teams,
        )
        if errors:
            raise RuntimeError(errors[0]["error"])
        r = results[0]

        # Bookmaker odds per market, where the fixture file had them.
        odds_by_market = _bookmaker_odds(odds)

        markets = []
        for name, prob in r["market_probs"].items():
            family = family_of(name)
            if family:
                markets.append({"family": family, "market": name,
                                "probability": _f(prob), "odds": odds_by_market.get(name)})

        expected = {
            "home_goals": _f(r["lambda_home"]),
            "away_goals": _f(r["lambda_away"]),
            "total_goals": _f(r["exp_goals"]),
        }

        # Corners and cards are separate models. As in his app, a failure here
        # must never lose the main prediction: record a warning and carry on.
        try:
            c = predict_corners(league, home, away, self.corner_models, df=self.df, fixture_date=date)
            for name, prob in c["market_probs"].items():
                if family_of(name) == "corners":
                    markets.append({"family": "corners", "market": name,
                                    "probability": _f(prob), "odds": None})
            expected.update({
                "home_corners": _f(c["market_probs"].get("exp_home_corners")),
                "away_corners": _f(c["market_probs"].get("exp_away_corners")),
                "total_corners": _f(c["market_probs"].get("exp_total_corners")),
            })
        except Exception as exc:  # noqa: BLE001 (any failure in an optional model)
            warnings.append(f"Corner prediction unavailable: {exc}")

        try:
            k = predict_cards(league, home, away, self.card_models, self.df,
                              referee=r.get("referee"), fixture_date=date)
            expected.update({
                "home_yellows": _f(k.get("exp_home_yellows")),
                "away_yellows": _f(k.get("exp_away_yellows")),
                "total_yellows": _f(k.get("exp_total_yellows")),
            })
        except Exception as exc:  # noqa: BLE001
            warnings.append(f"Card prediction unavailable: {exc}")

        return {
            "league": league, "home": home, "away": away,
            "date": date, "time": time,
            "model_version": self.model_version,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "confidence": _f(r.get("confidence")),
            "used_fallback": bool(r.get("used_fallback")),
            "expected": expected,
            "markets": markets,
            "warnings": [str(w) for w in warnings],
        }

    # ------------------------------------------------------------------
    # Upcoming fixtures
    # ------------------------------------------------------------------
    def upcoming(self, reference_date: datetime | None = None) -> tuple[list[dict], list[dict]]:
        """Download (or reuse, if under 6 hours old) the fixture file and resolve every fixture.

        Returns (ready, skipped): ready fixtures have model team names and can be
        passed to predict(); skipped ones carry the reason they were left out.
        """
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache, status = owner_fixtures.refresh_fixture_cache(
            CACHE_DIR / "latest_fixtures.pkl", max_age_hours=6
        )
        if status.get("error"):
            log.warning("Fixture download failed (%s); using last good copy: %s",
                        status["error"], bool(cache))
        if not cache:
            return [], []

        supported, _excluded, _total = owner_fixtures.extract_supported_fixtures(
            cache["raw_df"], reference_date=reference_date
        )
        # Names from the live file help resolve newly promoted teams (his app does the same).
        candidates: dict[str, set] = {}
        for f in supported:
            candidates.setdefault(f["league"], set()).update([f["home_raw"], f["away_raw"]])
        candidates = {k: sorted(v) for k, v in candidates.items()}

        ready, skipped = [], []
        for f in supported:
            try:
                home, away = self.resolve(f["league"], f["home_raw"], f["away_raw"], candidates)
            except UnknownTeamError as exc:
                skipped.append({**f, "reason": str(exc)})
                continue
            ready.append({"league": f["league"], "home": home, "away": away,
                          "date": f["date"], "time": f["time"], "odds": f["odds"]})
        return ready, skipped



# ----------------------------------------------------------------------
# Final results (used by settle.py)
# ----------------------------------------------------------------------
def fetch_results(matches: list[dict]) -> dict[int, dict]:
    """Get final scores for finished matches from football-data.co.uk.

    matches: [{"id", "league", "home", "away", "match_date"}, ...]
    Returns {id: {"home_goals", "away_goals", "home_corners", ...}} for every
    match whose result is published. Matches still missing are left out.

    Uses his downloader, which fetches only the league/season files needed and
    re-downloads each file at most every 3.5 days (polite to the free site).
    So a result can take up to 3.5 days to appear.
    """
    rows = [{"prediction_id": m["id"], "league": m["league"], "home": m["home"],
             "away": m["away"], "kickoff": m["match_date"].isoformat()} for m in matches]
    report = owner_results.download_batch_results(rows, cache_dir=CACHE_DIR / "actual_results")
    for failure in report.get("download_failures", []):
        log.warning("Results download failed: %s", failure)

    def num(update, key):
        value = update.get(key)
        return None if value is None else int(value)

    # His field names -> ours (he calls yellow cards "cards").
    return {
        int(u["prediction_id"]): {
            "home_goals": int(u["home_goals"]), "away_goals": int(u["away_goals"]),
            "home_corners": num(u, "home_corners"), "away_corners": num(u, "away_corners"),
            "home_yellows": num(u, "home_cards"), "away_yellows": num(u, "away_cards"),
            "home_reds": num(u, "home_red_cards"), "away_reds": num(u, "away_red_cards"),
        }
        for u in report.get("updates", [])
    }