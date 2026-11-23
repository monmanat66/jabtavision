"""Manager heartbeat persisted independently of camera stream availability."""
import json
import os
import uuid
from datetime import datetime, timezone

def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)

class WorkerHeartbeat:
    def __init__(self, connect, logger):
        self.connect,self.logger = connect,logger
        self.instance_id = str(uuid.uuid4())
        self.started_at = utcnow()

    def publish(self, cameras, workers, stopped=False):
        threads = [{'camera_id':str(config['camera_id']),
                    'alive':bool(workers.get(name) and workers[name]['thread'].is_alive()),
                    'stopping':bool(workers.get(name) and workers[name]['stop_event'].is_set())}
                   for name,config in cameras.items()]
        conn = None
        try:
            conn = self.connect()
            with conn.cursor() as q:
                q.execute('INSERT INTO worker_heartbeat(worker_id,instance_id,pid,started_at,heartbeat_at,stopped_at,camera_threads) VALUES (%s,%s,%s,%s,%s,%s,%s) ON DUPLICATE KEY UPDATE instance_id=VALUES(instance_id),pid=VALUES(pid),started_at=VALUES(started_at),heartbeat_at=VALUES(heartbeat_at),stopped_at=VALUES(stopped_at),camera_threads=VALUES(camera_threads)',
                          ('vehicle-ai',self.instance_id,os.getpid(),self.started_at,utcnow(),utcnow() if stopped else None,json.dumps(threads)))
            conn.commit()
        except Exception:
            self.logger.warning('WORKER_HEARTBEAT_STORE_UNAVAILABLE')
        finally:
            if conn is not None:conn.close()
