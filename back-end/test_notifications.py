from test_auth_api import secured,create,login
from test_api import client

def test_notifications_scope_and_permissions(secured):
    c,conn,first,second=secured
    conn.execute('CREATE TABLE camera_rtsp_health(camera_id INTEGER PRIMARY KEY,failure_count INTEGER,first_failed_at TEXT,last_failed_at TEXT,alerted_at TEXT,recovered_at TEXT,last_frame_at TEXT,updated_at TEXT)')
    for cid in (first,second):
        conn.execute("INSERT INTO camera_rtsp_health VALUES (?,11,'2026-11-22 07:00:00','2026-11-22 07:02:00','2026-11-22 07:02:00',NULL,NULL,'2026-11-22 07:02:00')",(cid,))
    conn.commit()
    response=c.get('/api/notifications')
    assert response.status_code==200 and response.json()['activeCount']==2
    create(c,'master-noti','master_admin',[first])
    master=login('master-noti')
    data=master.get('/api/notifications').json()
    assert data['activeCount']==1 and data['notifications'][0]['cameraId']==first
    conn.execute("UPDATE camera_rtsp_health SET failure_count=0,recovered_at='2026-11-22 07:03:00' WHERE camera_id=?",(first,));conn.commit()
    data=master.get('/api/notifications').json()
    assert data['activeCount']==0 and data['notifications'][0]['active'] is False
    create(c,'viewer-noti','user',[first])
    assert login('viewer-noti').get('/api/notifications').status_code==403
    conn.execute('UPDATE cameras SET enabled=0 WHERE id=?',(first,));conn.commit()
    assert master.get('/api/notifications').json()['notifications']==[]

def test_worker_endpoint_is_scoped_to_camera_administrators(secured):
    import json
    from datetime import datetime
    c,conn,first,second=secured
    conn.execute('CREATE TABLE camera_rtsp_health(camera_id INTEGER PRIMARY KEY,failure_count INTEGER,last_failed_at TEXT,last_frame_at TEXT)')
    conn.execute('CREATE TABLE worker_heartbeat(worker_id TEXT,started_at TEXT,heartbeat_at TEXT,stopped_at TEXT,camera_threads TEXT)')
    now=datetime.utcnow().isoformat()
    conn.execute('INSERT INTO worker_heartbeat VALUES (?,?,?,?,?)',('vehicle-ai',now,now,None,json.dumps([{'camera_id':first,'alive':True,'stopping':False},{'camera_id':second,'alive':True,'stopping':False}])))
    conn.commit()
    assert c.get('/api/workers').json()['worker']['state']=='running'
    create(c,'worker-master','master_admin',[first])
    master=login('worker-master')
    data=master.get('/api/workers').json()
    assert [r['cameraId'] for r in data['cameras']]==[first]
    create(c,'worker-viewer','user',[first])
    assert login('worker-viewer').get('/api/workers').status_code==403
