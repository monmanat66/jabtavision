import json
from contextlib import contextmanager
from datetime import datetime,timezone,timedelta
from decimal import Decimal
import occupancy_diagnostics as diagnostic
from occupancy import OccupancySettings


def test_collector_keeps_private_replayable_events_and_configuration_without_stream_credentials(monkeypatch,tmp_path):
    monkeypatch.setattr(diagnostic,'ROOT',tmp_path/'logs')
    now=datetime(2026,11,21,17,0,5,tzinfo=timezone.utc)
    since=now.replace(second=0)
    settings=OccupancySettings(baseline_count=0,baseline_at=since,camera_ids=['1'],reset_daily=True)
    monkeypatch.setattr(diagnostic,'read_settings',lambda:settings)
    monkeypatch.setattr(diagnostic,'calculate',lambda *a:{'settings':json.loads(settings.model_dump_json()),'cameras':[{'id':'1','name':'Entrance','enabled':True}],'netCount':1,'byCategory':{'cars':{'netCount':1},'motorcycles':{'netCount':0}}})
    class Cursor:
        def __enter__(self):return self
        def __exit__(self,*_):pass
        def execute(self,sql,values):self.sql=sql
        def fetchall(self):
            if 'vehicle_count_events' in self.sql:
                return [{'id':7,'camera_id':1,'camera_name':'Entrance','track_id':80,'vehicle_type':'Sedan','direction':'IN','confidence':Decimal('.7'),'counted_at':now}]
            return [{'camera_id':1,'config':json.dumps({'confidence':.45,'in_direction':'LEFT_TO_RIGHT','rtsp_url':'rtsp://private-secret@camera/live'})}]
    class Connection:
        def cursor(self):return Cursor()
    @contextmanager
    def connection():yield Connection()
    monkeypatch.setattr(diagnostic,'connection',connection)
    state=diagnostic.collect(since,{},now)
    diagnostic.collect(since,state,now+timedelta(seconds=30))
    path=diagnostic.ROOT/'2026-11-22.jsonl'
    content=path.read_text();rows=[json.loads(line) for line in content.splitlines()]
    assert len([r for r in rows if r['kind']=='vehicle_event'])==1
    assert len([r for r in rows if r['kind']=='balance_snapshot'])==2
    assert len([r for r in rows if r['kind']=='configuration'])==1
    assert 'private-secret' not in content
    assert rows[0]['event']['category']=='cars' and rows[0]['event']['confidence']==.7
    assert path.stat().st_mode & 0o777==0o600
    assert diagnostic.ROOT.stat().st_mode & 0o777==0o700
    assert json.loads((diagnostic.ROOT/'state.json').read_text())['last_id']==7
