"""Create an eight-sheet Excel analysis workbook from a stored prediction batch."""
from __future__ import annotations
import json
from io import BytesIO
import pandas as pd
import re
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter


def _load(value):
    try: return json.loads(value) if value else {}
    except Exception: return {}

def _num(x):
    try: return float(x) if x is not None else None
    except (TypeError, ValueError): return None

def _season(value):
    if value is None or pd.isna(value): return None
    raw = str(value).strip()
    if re.match(r'^\d{4}[-/]\d{1,2}[-/]\d{1,2}$', raw):
      dt = pd.to_datetime(raw, yearfirst=True, dayfirst=False, errors='coerce')
    else:
      dt = pd.to_datetime(raw, dayfirst=True, errors='coerce')
    if pd.isna(dt): return None
    start = dt.year if dt.month >= 7 else dt.year - 1
    return f"{start % 100:02d}{(start + 1) % 100:02d}"


def _outcome(p):
    probs = [('Home', p.get('prob_home')), ('Draw', p.get('prob_draw')), ('Away', p.get('prob_away'))]
    probs = [(k, float(v)) for k,v in probs if v is not None]
    return max(probs, key=lambda x:x[1])[0] if probs else None


def _actual_outcome(row):
    h,a=row.get('home_goals'),row.get('away_goals')
    if h is None or a is None: return None
    return 'Home' if h>a else 'Away' if h<a else 'Draw'


def _flatten(row):
    p = _load(row.get('prediction_json'))
    odds = _load(row.get('odds_json'))
    mp = p.get('market_probs') or {}
    c = p.get('corners') or {}
    cards = p.get('cards') or {}
    vals = p.get('value_bets') or []
    if not vals: vals = p.get('all_bets') or []
    return {
      'Prediction ID':row.get('prediction_id'),'Batch ID':row.get('batch_id'),'League':row.get('league'),'Season':_season(row.get('kickoff')),
      'Country':row.get('country'),'Kick-off':row.get('kickoff'),'Match Date':row.get('kickoff'),'Home Team':row.get('home'),'Away Team':row.get('away'),
      'Home Win Probability':p.get('prob_home'),'Draw Probability':p.get('prob_draw'),'Away Win Probability':p.get('prob_away'),
      'Home Expected Goals':p.get('lambda_home'),'Away Expected Goals':p.get('lambda_away'),'Total Expected Goals':p.get('exp_goals'),
      'Confidence':p.get('confidence'),'BTTS Yes':mp.get('BTTS Yes'),'BTTS No':mp.get('BTTS No'),
      'Expected Total Corners':(c.get('market_probs') or {}).get('exp_total_corners', c.get('exp_total_corners')),'Expected Home Corners':(c.get('market_probs') or {}).get('exp_home_corners', c.get('exp_home_corners')),'Expected Away Corners':(c.get('market_probs') or {}).get('exp_away_corners', c.get('exp_away_corners')),
      'Expected Total Yellow Cards':cards.get('exp_total_yellows'),'Expected Home Yellow Cards':cards.get('exp_home_yellows'),'Expected Away Yellow Cards':cards.get('exp_away_yellows'),
      'Odds (captured)':json.dumps(odds,ensure_ascii=False),'Value Bets':json.dumps(vals,ensure_ascii=False,default=str),
      'Actual Home Goals':row.get('home_goals'),'Actual Away Goals':row.get('away_goals'),
      'Actual Home Corners':row.get('home_corners'),'Actual Away Corners':row.get('away_corners'),'Actual Total Corners':(row.get('home_corners') + row.get('away_corners')) if row.get('home_corners') is not None and row.get('away_corners') is not None else None,
      'Actual Home Cards':row.get('home_cards'),'Actual Away Cards':row.get('away_cards'),'Actual Total Yellow Cards':(row.get('home_cards') + row.get('away_cards')) if row.get('home_cards') is not None and row.get('away_cards') is not None else None,'Actual Home Red Cards':row.get('home_red_cards'),'Actual Away Red Cards':row.get('away_red_cards'),'Result Status':row.get('result_status'),'Result Source':row.get('result_source'),'Result Updated':row.get('result_updated_at'),'Predicted Outcome':_outcome(p),'Actual Outcome':_actual_outcome(row),
      'Outcome Correct':(_outcome(p) == _actual_outcome(row)) if _actual_outcome(row) is not None and _outcome(p) is not None else None,
      'Home Goals Absolute Error':abs(float(p.get('lambda_home')) - float(row.get('home_goals'))) if p.get('lambda_home') is not None and row.get('home_goals') is not None else None,
      'Away Goals Absolute Error':abs(float(p.get('lambda_away')) - float(row.get('away_goals'))) if p.get('lambda_away') is not None and row.get('away_goals') is not None else None,
      'Total Goals Absolute Error':abs(float(p.get('exp_goals')) - float(row.get('home_goals') + row.get('away_goals'))) if p.get('exp_goals') is not None and row.get('home_goals') is not None and row.get('away_goals') is not None else None
    }

def build_workbook(batch, rows):
    records=[_flatten(r) for r in rows]
    all_df=pd.DataFrame(records)
    value_records=[]
    for row, flat in zip(rows,records):
        pred=_load(row.get('prediction_json')); bets=pred.get('value_bets') or pred.get('all_bets') or []
        for b in bets:
            value_records.append({'Batch ID':row.get('batch_id'),'League':row.get('league'),'Kick-off':row.get('kickoff'),
              'Match':f"{row.get('home')} vs {row.get('away')}",'Market':b.get('market'),'Selection':b.get('selection'),
              'Probability':b.get('prob'),'Odds':b.get('odds'),'Expected Value':b.get('ev'),'Edge':b.get('edge'),
              'Confidence':b.get('confidence'),'Kelly Stake':b.get('kelly_stake')})
    value_df=pd.DataFrame(value_records, columns=['Batch ID','League','Kick-off','Match','Market','Selection','Probability','Odds','Expected Value','Edge','Confidence','Kelly Stake'])
    goal_cols=['Batch ID','League','Kick-off','Home Team','Away Team','Home Expected Goals','Away Expected Goals','Total Expected Goals','BTTS Yes','BTTS No']
    corner_cols=['Batch ID','League','Kick-off','Home Team','Away Team','Expected Home Corners','Expected Away Corners','Expected Total Corners']
    card_cols=['Batch ID','League','Kick-off','Home Team','Away Team','Expected Home Yellow Cards','Expected Away Yellow Cards','Expected Total Cards']
    goals=all_df.reindex(columns=goal_cols); corners=all_df.reindex(columns=corner_cols); cards=all_df.reindex(columns=card_cols)
    if all_df.empty: league=pd.DataFrame(columns=['League','Fixtures','Average Home Win Probability','Average Draw Probability','Average Away Win Probability','Average Expected Goals'])
    else:
      league=all_df.groupby('League',dropna=False).agg(Fixtures=('Home Team','count'),**{'Average Home Win Probability':('Home Win Probability','mean'),'Average Draw Probability':('Draw Probability','mean'),'Average Away Win Probability':('Away Win Probability','mean'),'Average Expected Goals':('Total Expected Goals','mean')}).reset_index()
    actual_cols=['Batch ID','League','Season','Match Date','Home Team','Away Team',
      'Home Win Probability','Draw Probability','Away Win Probability','Home Expected Goals','Away Expected Goals','Total Expected Goals','Actual Home Goals','Actual Away Goals',
      'Home Goals Absolute Error','Away Goals Absolute Error','Total Goals Absolute Error','Predicted Outcome','Actual Outcome','Outcome Correct','Expected Home Corners','Expected Away Corners',
      'Actual Home Corners','Actual Away Corners','Actual Total Corners','Expected Home Yellow Cards','Expected Away Yellow Cards',
      'Actual Home Cards','Actual Away Cards','Actual Total Yellow Cards','Actual Home Red Cards','Actual Away Red Cards',
      'Result Status','Result Source','Result Updated']
    actual=all_df.reindex(columns=actual_cols)
    batch_df=pd.DataFrame([{'Batch ID':batch.get('batch_id'),'Generated (UTC)':batch.get('created_at'),'Model Version':batch.get('model_version'),'Fixture Count':batch.get('fixture_count'),'Source':batch.get('source'),'Bankroll':batch.get('bankroll')}])
    sheets={'All Predictions':all_df,'Value Bets':value_df,'Goals Analysis':goals,'Corners Analysis':corners,'Cards Analysis':cards,'League Summary':league,'Actual Results':actual,'Batch History':batch_df}
    output=BytesIO()
    with pd.ExcelWriter(output,engine='openpyxl') as writer:
      for name,df in sheets.items():
        df.to_excel(writer,sheet_name=name,index=False)
        ws=writer.sheets[name]; ws.freeze_panes='A2'; ws.auto_filter.ref=ws.dimensions
        for cell in ws[1]:
          cell.font=Font(bold=True,color='FFFFFF'); cell.fill=PatternFill('solid',fgColor='17365D'); cell.alignment=Alignment(wrap_text=True,vertical='center')
        ws.row_dimensions[1].height=30
        for col in ws.columns:
          width=min(max(max((len(str(c.value or '')) for c in list(col)[:100]),default=10)+2,12),42)
          ws.column_dimensions[get_column_letter(col[0].column)].width=width
    output.seek(0); return output.getvalue()
