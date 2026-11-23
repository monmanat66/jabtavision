from datetime import datetime,timedelta
from unittest.mock import Mock
from rtsp_monitor import RtspMonitor,THRESHOLD

class MemoryMonitor(RtspMonitor):
    def __init__(self, saved=None):
        self.saved=saved
        super().__init__(4,None,Mock())
    def load(self):
        if not self.loaded:
            if self.saved:self.state.update(self.saved)
            self.loaded=True
    def save(self):
        self.saved=dict(self.state)
        self.dirty=False

def test_threshold_recovery_and_new_streak():
    m=MemoryMonitor();now=datetime(2026,11,22)
    for i in range(10):m.failed('open_failed',now+timedelta(seconds=i))
    assert m.state['failure_count']==10 and m.state['alerted_at'] is None
    m.failed('read_failed',now+timedelta(seconds=10))
    assert m.state['failure_count']==THRESHOLD and m.state['alerted_at']
    m.failed('open_failed',now+timedelta(seconds=11))
    assert m.logger.error.call_count==1
    m.frame_ok(now+timedelta(seconds=12))
    assert m.state['failure_count']==0 and m.state['recovered_at']
    m.failed('read_failed',now+timedelta(seconds=13))
    assert m.state['failure_count']==1 and m.state['alerted_at'] is None

def test_restart_keeps_failure_streak_until_real_frame():
    m=MemoryMonitor()
    for _ in range(10):m.failed('open_failed')
    restarted=MemoryMonitor(m.saved)
    restarted.failed('read_failed')
    assert restarted.state['failure_count']==11 and restarted.state['alerted_at']
    restarted.frame_ok()
    assert restarted.saved['failure_count']==0

def test_db_failure_does_not_break_capture_and_retries_save():
    m=MemoryMonitor();m.save=Mock(side_effect=RuntimeError('database down'))
    for _ in range(11):m.failed('read_failed')
    assert m.state['failure_count']==11 and m.dirty
    m.save=Mock();m.frame_ok()
    assert m.state['failure_count']==0 and m.save.called
