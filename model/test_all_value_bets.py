from betting import rank_top_value_bets, value_bet_category


def _result(home, away, ev, market='Home Win'):
    return {
        'home': home,
        'away': away,
        'league': 'Test League',
        'exp_goals': 2.5,
        'confidence': 0.7,
        'value_bets': [{
            'market': market,
            'prob': 0.6,
            'odds': 2.0,
            'edge': 0.1,
            'ev': ev,
            'kelly_stake': 0.01,
        }],
    }


def test_rank_returns_all_value_bets_by_default():
    results = [_result(f'Team {i}', 'Opponent', ev) for i, ev in enumerate(
        [0.04, 0.09, 0.02, 0.07, 0.03, 0.08, 0.01, 0.06, 0.05], 1
    )]
    bets = rank_top_value_bets(results)
    assert len(bets) == 9
    assert [bet['ev'] for bet in bets] == sorted(
        [0.04, 0.09, 0.02, 0.07, 0.03, 0.08, 0.01, 0.06, 0.05],
        reverse=True,
    )


def test_explicit_limit_remains_available_for_compatibility():
    bets = rank_top_value_bets([_result(str(i), 'Opponent', i / 100) for i in range(1, 10)], n=7)
    assert len(bets) == 7


def test_market_categories_support_filters():
    assert value_bet_category('Home Win') == '1X2 / Match Result'
    assert value_bet_category('Over 2.5 Goals') == 'Goals'
    assert value_bet_category('BTTS Yes') == 'Both Teams to Score'
    assert value_bet_category('Total Corners Over 9.5') == 'Corners'
    assert value_bet_category('Total Yellow Cards') == 'Cards'
    assert value_bet_category('AH Home -1.5') == 'Asian / Corner Handicap'
