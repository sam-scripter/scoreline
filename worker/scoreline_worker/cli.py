"""
cli.py: run the model by hand from a terminal, to test the adapter.

  python -m scoreline_worker.cli predict "Premier League" "Arsenal" "Chelsea"
  python -m scoreline_worker.cli upcoming --limit 3
  python -m scoreline_worker.cli refresh      (one refresh into the database, now)
  python -m scoreline_worker.cli settle       (record final scores and grade predictions, now)

Inside Docker:
  docker compose run --rm worker python -m scoreline_worker.cli upcoming --limit 3
"""
from __future__ import annotations

import argparse
import json
import logging
import time

from .model_adapter import Predictor


def main() -> None:
    parser = argparse.ArgumentParser(prog="scoreline_worker.cli")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("predict", help="predict one fixture and print every market as JSON")
    p.add_argument("league")
    p.add_argument("home")
    p.add_argument("away")

    u = sub.add_parser("upcoming", help="predict upcoming fixtures from football-data.co.uk")
    u.add_argument("--limit", type=int, default=5, help="how many fixtures to predict")
    sub.add_parser("refresh", help="run one refresh now and store the results in the database")
    sub.add_parser("settle", help="fetch final scores now and grade stored predictions")

    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    if args.command == "settle":
        # Settlement needs no model, so it runs before (and without) loading it.
        from .settle import run_settle
        print(run_settle())
        return

    started = time.perf_counter()
    predictor = Predictor()
    print(f"Models loaded in {time.perf_counter() - started:.1f} s")

    if args.command == "refresh":
        # Imported here so 'predict' and 'upcoming' keep working without a database.
        from .refresh import run_refresh
        print(run_refresh(predictor))
        return

    if args.command == "predict":
        home, away = predictor.resolve(args.league, args.home, args.away)
        print(json.dumps(predictor.predict(args.league, home, away), indent=2))
        return

    ready, skipped = predictor.upcoming()
    print(f"{len(ready)} fixtures ready, {len(skipped)} skipped")
    for s in skipped[:5]:
        print(f"  skipped {s['home_raw']} v {s['away_raw']}: {s['reason']}")
    for f in ready[: args.limit]:
        result = predictor.predict(**f)
        mr = {m["market"]: m["probability"] for m in result["markets"]
              if m["family"] == "match_result"}
        print(f"{f['date']} {f['time']}  {f['league']}: {f['home']} v {f['away']}  "
              f"H {mr['Home']:.0%}  D {mr['Draw']:.0%}  A {mr['Away']:.0%}  "
              f"({len(result['markets'])} markets)")


if __name__ == "__main__":
    main()