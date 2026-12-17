"""Reusable data helpers for the Prediction Analysis page."""
import json
import pandas as pd
from prediction_store import list_batches, get_batch
from excel_export import build_workbook

def batch_table(batch_id):
    batch, rows = get_batch(batch_id)
    if not batch:
        return None, pd.DataFrame()
    output=[]
    for row in rows:
        try: p=json.loads(row.get('prediction_json') or '{}')
        except Exception: p={}
        corners=p.get('corners') or {}; cards=p.get('cards') or {}
        output.append({'League':row.get('league'),'Kick-off':row.get('kickoff'),'Home':row.get('home'),'Away':row.get('away'),
          'Home Win':p.get('prob_home'),'Draw':p.get('prob_draw'),'Away Win':p.get('prob_away'),
          'Expected Goals':p.get('exp_goals'),'Confidence':p.get('confidence'),
          'Expected Corners':corners.get('exp_total_corners'),'Expected Cards':cards.get('exp_total_yellows')})
    return batch, pd.DataFrame(output)
