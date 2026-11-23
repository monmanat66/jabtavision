import json
from datetime import datetime,timezone
from events import as_utc,iso

STALE_SECONDS=90

def service_status(row,now):
    if not row:return 'unknown'
    if row['stopped_at']:return 'stopped'
    age=(now-as_utc(row['heartbeat_at'])).total_seconds()
    return 'running' if -30 <= age <= STALE_SECONDS else 'stale'

def summarize_worker(row,cameras,now=None):
    now=now or datetime.now(timezone.utc)
    status=service_status(row,now)
    threads={str(t['camera_id']):t for t in json.loads(row['camera_threads'])} if row else {}
    output=[]
    for c in cameras:
        cid=str(c['id']);thread=threads.get(cid)
        frame=as_utc(c['last_frame_at']) if c['last_frame_at'] else None
        fresh_frame=bool(frame and row and frame>=as_utc(row['started_at']) and -30 <= (now-frame).total_seconds() <= STALE_SECONDS)
        if not c['enabled'] or not c['task_enabled']:state='disabled'
        elif status!='running':state='unknown'
        elif not thread:state='not_started'
        elif not thread['alive']:state='stopped'
        elif thread['stopping']:state='stopping'
        elif c['failure_count'] and c['last_failed_at'] and as_utc(c['last_failed_at'])>=as_utc(row['started_at']):state='reconnecting'
        elif fresh_frame:state='running'
        else:state='no_frames'
        output.append({'cameraId':cid,'cameraName':c['camera_name'],'state':state,
                       'failureCount':int(c['failure_count'] or 0),'lastFrameAt':iso(frame) if frame else None,
                       'lastFailedAt':iso(c['last_failed_at']) if c['last_failed_at'] else None})
    return {'worker':{'name':'vehicle-ai','state':status,'heartbeatAt':iso(row['heartbeat_at']) if row else None,
                       'startedAt':iso(row['started_at']) if row else None,'stoppedAt':iso(row['stopped_at']) if row and row['stopped_at'] else None},
            'cameras':output,'staleAfterSeconds':STALE_SECONDS,'updatedAt':iso(now)}
