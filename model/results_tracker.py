"""Compare immutable model predictions with recorded final match results."""
from __future__ import annotations
import json
import math
import pandas as pd
from prediction_store import upsert_actual_result


def save_result(prediction_id, home_goals=None, away_goals=None, home_corners=None,
                away_corners=None, home_cards=None, away_cards=None,
                home_red_cards=None, away_red_cards=None, status='Final',
                source='manual', allow_overwrite=False):
    return upsert_actual_result(
        int(prediction_id), allow_overwrite=allow_overwrite,
        home_goals=home_goals, away_goals=away_goals,
        home_corners=home_corners, away_corners=away_corners,
        home_cards=home_cards, away_cards=away_cards,
        home_red_cards=home_red_cards, away_red_cards=away_red_cards,
        status=status, source=source)


def _prediction(row):
    try:
        value = row.get('prediction_json') or '{}'
        return json.loads(value) if isinstance(value, str) else (value or {})
    except Exception:
        return {}


def _number(value):
    try:
        number = float(value)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def _predicted_outcome(pred):
    values = {
        'Home': _number(pred.get('prob_home')),
        'Draw': _number(pred.get('prob_draw')),
        'Away': _number(pred.get('prob_away')),
    }
    valid = {k: v for k, v in values.items() if v is not None}
    return max(valid, key=valid.get) if valid else None


def _actual_outcome(home_goals, away_goals):
    if home_goals is None or away_goals is None or pd.isna(home_goals) or pd.isna(away_goals):
        return None
    return 'Home' if home_goals > away_goals else 'Away' if home_goals < away_goals else 'Draw'


def _is_settled(row):
    if row.get('home_goals') is None or row.get('away_goals') is None:
        return False
    if pd.isna(row.get('home_goals')) or pd.isna(row.get('away_goals')):
        return False
    status = str(row.get('result_status') or 'Final').casefold()
    return status in {'final', 'completed', 'ft', 'finished'}


def performance_frame(rows):
    """One row per settled prediction, showing probability and score errors."""
    output = []
    for row in rows:
        if not _is_settled(row):
            continue
        pred = _prediction(row)
        actual_h, actual_a = float(row['home_goals']), float(row['away_goals'])
        pred_h = _number(pred.get('lambda_home'))
        pred_a = _number(pred.get('lambda_away'))
        predicted_outcome = _predicted_outcome(pred)
        actual_outcome = _actual_outcome(actual_h, actual_a)
        corners = (pred.get('corners') or {}).get('market_probs') or pred.get('corners') or {}
        cards = pred.get('cards') or {}
        exp_hc = _number(corners.get('exp_home_corners'))
        exp_ac = _number(corners.get('exp_away_corners'))
        exp_hy = _number(cards.get('exp_home_yellows'))
        exp_ay = _number(cards.get('exp_away_yellows'))
        act_hc, act_ac = _number(row.get('home_corners')), _number(row.get('away_corners'))
        act_hy, act_ay = _number(row.get('home_cards')), _number(row.get('away_cards'))
        output.append({
            'Prediction ID': row.get('prediction_id'),
            'League': row.get('league'),
            'Date': row.get('kickoff'),
            'Match': f"{row.get('home')} vs {row.get('away')}",
            'Predicted Home Win %': (_number(pred.get('prob_home')) * 100) if _number(pred.get('prob_home')) is not None else None,
            'Predicted Draw %': (_number(pred.get('prob_draw')) * 100) if _number(pred.get('prob_draw')) is not None else None,
            'Predicted Away Win %': (_number(pred.get('prob_away')) * 100) if _number(pred.get('prob_away')) is not None else None,
            'Expected Home Goals': pred_h,
            'Actual Home Goals': actual_h,
            'Home Goals Error': abs(pred_h - actual_h) if pred_h is not None else None,
            'Expected Away Goals': pred_a,
            'Actual Away Goals': actual_a,
            'Away Goals Error': abs(pred_a - actual_a) if pred_a is not None else None,
            'Expected Total Goals': _number(pred.get('exp_goals')),
            'Actual Total Goals': actual_h + actual_a,
            'Expected Home Corners': exp_hc,
            'Actual Home Corners': act_hc,
            'Expected Away Corners': exp_ac,
            'Actual Away Corners': act_ac,
            'Expected Home Yellow Cards': exp_hy,
            'Actual Home Yellow Cards': act_hy,
            'Expected Away Yellow Cards': exp_ay,
            'Actual Away Yellow Cards': act_ay,
            'Predicted Outcome': predicted_outcome,
            'Actual Outcome': actual_outcome,
            'Outcome Correct': predicted_outcome == actual_outcome if predicted_outcome else None,
            'Result Source': row.get('result_source'),
        })
    return pd.DataFrame(output)


def performance_summary(rows, bankroll=None):
    """Calculate outcome accuracy, multiclass Brier score and goal MAE."""
    settled = [(r, _prediction(r)) for r in rows if _is_settled(r)]
    n = len(settled)
    if not n:
        return {'completed': 0, 'outcome_accuracy': None, 'brier_score': None,
                'home_goals_mae': None, 'away_goals_mae': None, 'total_goals_mae': None}

    correct = 0
    brier_values, home_errors, away_errors, total_errors = [], [], [], []
    corner_errors, card_errors = [], []
    bets_settled = bets_won = bets_lost = 0
    total_stakes = profit_loss = 0.0
    for row, pred in settled:
        actual_h, actual_a = float(row['home_goals']), float(row['away_goals'])
        actual = _actual_outcome(actual_h, actual_a)
        predicted = _predicted_outcome(pred)
        if predicted is not None:
            correct += int(predicted == actual)
        probs = [_number(pred.get(k)) for k in ('prob_home', 'prob_draw', 'prob_away')]
        if all(p is not None for p in probs):
            target = [1.0 if actual == label else 0.0 for label in ('Home', 'Draw', 'Away')]
            brier_values.append(sum((p - y) ** 2 for p, y in zip(probs, target)))
        exp_h, exp_a = _number(pred.get('lambda_home')), _number(pred.get('lambda_away'))
        exp_total = _number(pred.get('exp_goals'))
        if exp_h is not None: home_errors.append(abs(exp_h - actual_h))
        if exp_a is not None: away_errors.append(abs(exp_a - actual_a))
        if exp_total is not None: total_errors.append(abs(exp_total - (actual_h + actual_a)))
        corners = (pred.get('corners') or {}).get('market_probs') or pred.get('corners') or {}
        for key, actual_key in (('exp_home_corners', 'home_corners'), ('exp_away_corners', 'away_corners')):
            expected, actual_value = _number(corners.get(key)), _number(row.get(actual_key))
            if expected is not None and actual_value is not None:
                corner_errors.append(abs(expected - actual_value))
        cards = pred.get('cards') or {}
        for key, actual_key in (('exp_home_yellows', 'home_cards'), ('exp_away_yellows', 'away_cards')):
            expected, actual_value = _number(cards.get(key)), _number(row.get(actual_key))
            if expected is not None and actual_value is not None:
                card_errors.append(abs(expected - actual_value))

        # Settle only stored, explicitly priced value bets. Never manufacture
        # odds or infer a stake when the original snapshot lacks the fields.
        for bet in pred.get('value_bets') or []:
            odds = _number(bet.get('odds'))
            kelly_fraction = _number(bet.get('kelly_stake'))
            market = str(bet.get('market') or '').strip().casefold()
            if odds is None or odds <= 1 or bankroll is None or kelly_fraction is None:
                continue
            stake = max(0.0, float(bankroll) * kelly_fraction)
            if stake <= 0:
                continue
            won = ((market in {'home', 'home win', '1'} and actual == 'Home') or
                   (market in {'draw', 'x'} and actual == 'Draw') or
                   (market in {'away', 'away win', '2'} and actual == 'Away'))
            lost = ((market in {'home', 'home win', '1'} and actual != 'Home') or
                    (market in {'draw', 'x'} and actual != 'Draw') or
                    (market in {'away', 'away win', '2'} and actual != 'Away'))
            if won or lost:
                bets_settled += 1
                total_stakes += stake
                if won:
                    bets_won += 1
                    profit_loss += stake * (odds - 1)
                else:
                    bets_lost += 1
                    profit_loss -= stake

    mean = lambda values: sum(values) / len(values) if values else None
    result = {
        'completed': n,
        'outcome_accuracy': correct / n,
        'brier_score': mean(brier_values),
        'home_goals_mae': mean(home_errors),
        'away_goals_mae': mean(away_errors),
        'total_goals_mae': mean(total_errors),
        'corner_mae': mean(corner_errors),
        'cards_mae': mean(card_errors),
        'bets_settled': bets_settled,
        'bets_won': bets_won,
        'bets_lost': bets_lost,
        'total_stakes': total_stakes,
        'profit_loss': profit_loss,
        'roi': (profit_loss / total_stakes) if total_stakes else None,
    }
    return result
