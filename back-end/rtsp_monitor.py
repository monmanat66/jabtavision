"""Worker-side RTSP failure streaks; no stream URLs or credentials are persisted."""
from datetime import datetime, timezone

THRESHOLD = 11  # More than ten consecutive failures.
FIELDS = ('failure_count','first_failed_at','last_failed_at','alerted_at','recovered_at','last_frame_at','reason')


class RtspMonitor:
    def __init__(self, camera_id, connect, logger):
        self.camera_id, self.connect, self.logger = camera_id, connect, logger
        self.state = dict(failure_count=0,first_failed_at=None,last_failed_at=None,alerted_at=None,recovered_at=None,last_frame_at=None,reason=None)
        self.loaded = False
        self.dirty = False
        self.first_frame = True

    def load(self):
        if self.loaded:
            return
        conn = self.connect()
        try:
            with conn.cursor() as q:
                q.execute('SELECT '+','.join(FIELDS)+' FROM camera_rtsp_health WHERE camera_id=%s',(self.camera_id,))
                row = q.fetchone()
            if row:
                self.state.update({key:row[key] for key in FIELDS})
            self.loaded = True
        finally:
            conn.close()

    def save(self):
        conn = self.connect()
        try:
            with conn.cursor() as q:
                keys = ('camera_id',)+FIELDS
                q.execute('INSERT INTO camera_rtsp_health ('+','.join(keys)+') VALUES ('+','.join(['%s']*len(keys))+') ON DUPLICATE KEY UPDATE '+','.join(k+'=VALUES('+k+')' for k in FIELDS),
                          (self.camera_id,)+tuple(self.state[k] for k in FIELDS))
            conn.commit()
            self.dirty = False
        finally:
            conn.close()

    def failed(self, reason, now=None):
        now = now or datetime.now(timezone.utc).replace(tzinfo=None)
        try:
            self.load()
        except Exception:
            self.logger.warning('RTSP_HEALTH_STORE_UNAVAILABLE operation=load')
            # Keep tracking in memory even when the DB is temporarily unavailable.
            self.loaded = True
        s = self.state
        if not s['failure_count']:
            s.update(first_failed_at=now,alerted_at=None,recovered_at=None)
        s.update(failure_count=s['failure_count']+1,last_failed_at=now,reason=reason)
        if s['failure_count'] >= THRESHOLD and not s['alerted_at']:
            s['alerted_at'] = now
            self.logger.error('RTSP_ALERT failures=%d reason=%s',s['failure_count'],reason)
        self.logger.warning('RTSP_RETRY failures=%d reason=%s',s['failure_count'],reason)
        self.dirty = True
        self.persist()

    def frame_ok(self, now=None):
        now = now or datetime.now(timezone.utc).replace(tzinfo=None)
        if not self.loaded:
            try:
                self.load()
            except Exception:
                return  # Retry loading on the next frame.
        s = self.state
        if s['failure_count']:
            self.logger.info('RTSP_RECOVERED failures=%d',s['failure_count'])
            s.update(failure_count=0,recovered_at=now,last_frame_at=now)
            self.dirty = True
        elif self.first_frame or not s['last_frame_at'] or (now-s['last_frame_at']).total_seconds() >= 60:
            s['last_frame_at'] = now
            self.dirty = True
        self.first_frame = False
        if self.dirty:
            self.persist()

    def persist(self):
        try:
            self.save()
        except Exception:
            self.logger.warning('RTSP_HEALTH_STORE_UNAVAILABLE operation=save')
