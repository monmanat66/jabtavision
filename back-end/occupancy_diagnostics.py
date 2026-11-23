"""Private, read-only vehicle-count evidence collector; independent of the web UI."""
import argparse
import json
import os
import time
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
import tempfile
from db import connection
from events import TZ,as_utc,iso
from occupancy import calculate,read_settings
from parking_capacity import vehicle_category

ROOT=Path(__file__).with_name('data')/'occupancy-diagnostics'


def encode(value):
    if isinstance(value,datetime):return iso(value)
    if isinstance(value,Decimal):return float(value)
    raise TypeError(type(value).__name__)


def append(record,now=None):
    now=now or datetime.now(timezone.utc)
    ROOT.mkdir(parents=True,exist_ok=True);os.chmod(ROOT,0o700)
    path=ROOT/(now.astimezone(TZ).strftime('%Y-%m-%d')+'.jsonl')
    fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_APPEND,0o600)
    with os.fdopen(fd,'a') as handle:
        handle.write(json.dumps({'captured_at':iso(now),'captured_at_thai':now.astimezone(TZ).isoformat(),**record},ensure_ascii=False,default=encode)+'\n')
        handle.flush();os.fsync(handle.fileno())


def save_state(state):
    with tempfile.NamedTemporaryFile(mode='w',dir=ROOT,delete=False) as handle:
        os.chmod(handle.name,0o600);json.dump(state,handle);handle.flush();os.fsync(handle.fileno());name=handle.name
    os.replace(name,ROOT/'state.json')


def collect(since,state,now=None):
    now=now or datetime.now(timezone.utc)
    settings=read_settings()
    if settings is None:raise RuntimeError('OccupancyNotConfigured')
    with connection() as conn:
        snapshot=calculate(conn,settings,now)
        with conn.cursor() as q:
            # Replay a bounded overlap so concurrently committed IDs are not skipped.
            q.execute('SELECT e.id,e.camera_id,c.camera_name,e.track_id,e.vehicle_type,e.direction,e.confidence,e.counted_at FROM vehicle_count_events e JOIN cameras c ON c.id=e.camera_id WHERE e.counted_at >= %s AND e.counted_at <= %s AND e.id > %s ORDER BY e.id LIMIT 5000',
                      (since.replace(tzinfo=None),now.replace(tzinfo=None),max(0,int(state.get('last_id',0))-1000)))
            rows=q.fetchall()
            q.execute('SELECT camera_id,config FROM camera_tasks WHERE task_type=%s',('vehicle_count',))
            configs=[]
            for row in q.fetchall():
                value=json.loads(row['config'] or '{}')
                configs.append({'camera_id':str(row['camera_id']),'counting_config':{key:value[key] for key in ('line_percent','line_orientation','in_direction','line_start','line_end','roi_polygon','count_anchor','line_hysteresis_percent','crossing_cooldown_seconds','track_max_gap_seconds','confidence','imgsz','process_every') if key in value}})
    seen=state.get('seen',{})
    for row in rows:
        event_id=str(row['id']);payload={**row,'category':vehicle_category(row['vehicle_type'])}
        fingerprint=json.dumps(payload,sort_keys=True,default=encode,ensure_ascii=False)
        if seen.get(event_id)!=fingerprint:
            append({'kind':'vehicle_event','event':payload},now)
        seen[event_id]=fingerprint
    maximum=max([int(state.get('last_id',0)),*[int(r['id']) for r in rows]])
    config={'settings':snapshot['settings'],'cameras':snapshot['cameras'],'counting_configs':configs}
    signature=json.dumps(config,sort_keys=True,default=encode,ensure_ascii=False)
    if state.get('config')!=signature:append({'kind':'configuration','config':config},now)
    append({'kind':'balance_snapshot','since':iso(since),'source_last_id':maximum,'balance':snapshot},now)
    result={'since':iso(since),'last_id':maximum,'seen':{k:v for k,v in seen.items() if int(k)>maximum-1000},'config':signature,'last_success_at':iso(now)}
    save_state(result)
    return result


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--since',required=True);parser.add_argument('--interval',type=int,default=30);args=parser.parse_args()
    since=as_utc(args.since)
    if args.interval<5:parser.error('interval must be at least 5 seconds')
    ROOT.mkdir(parents=True,exist_ok=True);os.chmod(ROOT,0o700)
    path=ROOT/'state.json'
    state=json.loads(path.read_text()) if path.exists() else {}
    if state.get('since')!=iso(since):state={}
    append({'kind':'collector_started','since':iso(since),'interval_seconds':args.interval})
    while True:
        now=datetime.now(timezone.utc)
        if now>=since:
            try:state=collect(since,state,now)
            except Exception as error:
                append({'kind':'collection_error','error_type':type(error).__name__,'database_code':error.args[0] if error.args and isinstance(error.args[0],int) else None})
        time.sleep(min(args.interval,max(1,(since-datetime.now(timezone.utc)).total_seconds())) if datetime.now(timezone.utc)<since else args.interval)

if __name__=='__main__':main()
