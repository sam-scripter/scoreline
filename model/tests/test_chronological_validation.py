import pandas as pd
import pytest

from train import sort_matches_chronologically, chronological_date_splits


def test_sort_matches_chronologically_orders_all_leagues_together():
    frame = pd.DataFrame({
        'Date': ['2022-02-01', '2020-01-01', '2021-05-01', '2020-01-01'],
        'League': ['A', 'B', 'A', 'A'],
        'HomeTeam': ['a', 'b', 'c', 'd'],
    })
    ordered = sort_matches_chronologically(frame)
    assert ordered['Date'].is_monotonic_increasing
    # Stable ordering preserves original order for same-day matches.
    same_day = ordered[ordered['Date'] == pd.Timestamp('2020-01-01')]
    assert same_day['HomeTeam'].tolist() == ['b', 'd']


def test_sort_matches_chronologically_rejects_missing_dates():
    frame = pd.DataFrame({'Date': ['2020-01-01', None]})
    with pytest.raises(ValueError, match='missing/invalid dates'):
        sort_matches_chronologically(frame)


def test_chronological_splits_never_separate_same_day_fixtures():
    dates = pd.date_range('2020-01-01', periods=12, freq='D')
    frame = pd.DataFrame({
        'Date': [d for d in dates for _ in range(2)],
        'League': ['A', 'B'] * len(dates),
        'Outcome': [0, 1] * len(dates),
    })
    for train_idx, test_idx in chronological_date_splits(frame, n_splits=3):
        train_dates = set(pd.to_datetime(frame.iloc[train_idx]['Date']))
        test_dates = set(pd.to_datetime(frame.iloc[test_idx]['Date']))
        assert train_dates.isdisjoint(test_dates)
        assert max(train_dates) < min(test_dates)
