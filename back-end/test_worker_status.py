import json
from datetime import datetime,timedelta,timezone
from worker_status import summarize_worker

def test_live_manager_is_separate_from_rtsp_and_thread_health():
    now=datetime(2026,11,22,15,0,tzinfo=timezone.utc)
    row={'started_at':now-timedelta(minutes=1),'heartbeat_at':now,'stopped_at':None,'camera_threads':json.dumps([{'camera_id':str(i),'alive':i!=4,'stopping':False} for i in range(1,5)])}
    cameras=[{'id':i,'camera_name':str(i),'enabled':True,'task_enabled':True,'failure_count':11 if i==2 else 0,'last_frame_at':now if i==1 else None,'last_failed_at':now if i==2 else None} for i in range(1,6)]
    result=summarize_worker(row,cameras,now)
    assert result['worker']['state']=='running'
    assert [c['state'] for c in result['cameras']]==['running','reconnecting','no_frames','stopped','not_started']
    cameras[0]['enabled']=False
    assert summarize_worker(row,cameras,now)['cameras'][0]['state']=='disabled'
    row['heartbeat_at']=now-timedelta(seconds=91)
    result=summarize_worker(row,cameras,now)
    assert result['worker']['state']=='stale' and result['cameras'][1]['state']=='unknown'
    row['stopped_at']=now
    assert summarize_worker(row,cameras,now)['worker']['state']=='stopped'
    assert summarize_worker(None,cameras,now)['worker']['state']=='unknown'

def test_pre_restart_frame_does_not_claim_new_worker_is_reading():
    now=datetime(2026,11,22,15,0,tzinfo=timezone.utc)
    row={'started_at':now,'heartbeat_at':now,'stopped_at':None,'camera_threads':'[{"camera_id":"1","alive":true,"stopping":false}]'}
    cam={'id':1,'camera_name':'Entrance','enabled':True,'task_enabled':True,'failure_count':0,'last_frame_at':now-timedelta(seconds=1),'last_failed_at':None}
    assert summarize_worker(row,[cam],now)['cameras'][0]['state']=='no_frames'
