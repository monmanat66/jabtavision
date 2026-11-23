"""HTTP behavior tests with an isolated SQLite adapter; no production writes."""
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
import main
import task_models
from events import TZ, bounds


class Cursor:
    def __init__(self, conn):
        self.cursor = conn.cursor()
        self.special = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.cursor.close()

    def execute(self, sql, values=()):
        self.special = None
        if sql == 'SHOW TABLES':
            self.special = [{'table': r[0]} for r in self.cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
            return
        if sql.startswith('SHOW COLUMNS FROM'):
            self.special = [{'Field': r[1], 'Null': 'NO' if r[3] else 'YES', 'Default': r[4]} for r in self.cursor.execute('PRAGMA table_info(' + sql.split('`')[1] + ')')]
            return
        sql = sql.replace('%s', '?').replace(' FOR UPDATE', '')
        sql = sql.replace('ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), config=VALUES(config)', 'ON CONFLICT(camera_id,task_type) DO UPDATE SET enabled=excluded.enabled,config=excluded.config')
        self.cursor.execute(sql, values)

    @property
    def lastrowid(self):
        return self.cursor.lastrowid

    def fetchone(self):
        row = self.cursor.fetchone()
        return dict(row) if row else None

    def fetchall(self):
        return self.special if self.special is not None else [dict(r) for r in self.cursor.fetchall()]


class Connection:
    def __init__(self, conn):
        self.conn = conn

    def cursor(self):
        return Cursor(self.conn)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('AUTH_ENABLED', '0')
    conn = sqlite3.connect(':memory:', check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys=ON')
    conn.execute("CREATE TABLE cameras(id INTEGER PRIMARY KEY AUTOINCREMENT,camera_name TEXT UNIQUE NOT NULL,branch_name TEXT,enabled INTEGER,rtsp_url TEXT NOT NULL,line_x_percent INTEGER DEFAULT 55,process_every INTEGER DEFAULT 5,confidence REAL DEFAULT 0.45,line_position_percent INTEGER DEFAULT 55,imgsz INTEGER DEFAULT 416,description TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP)")
    conn.execute('CREATE TABLE camera_tasks(id INTEGER PRIMARY KEY AUTOINCREMENT,camera_id INTEGER REFERENCES cameras(id) ON DELETE CASCADE,task_type TEXT,enabled INTEGER,config TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(camera_id,task_type))')
    conn.execute('CREATE TABLE vehicle_count_events(id INTEGER PRIMARY KEY,camera_id INTEGER REFERENCES cameras(id),track_id INTEGER,direction TEXT,confidence REAL,vehicle_type TEXT NOT NULL,counted_at TEXT NOT NULL)')
    conn.execute('CREATE TABLE people_detection_events(id INTEGER PRIMARY KEY,camera_id INTEGER REFERENCES cameras(id),track_id INTEGER,direction TEXT,person_confidence REAL NOT NULL,gender TEXT,gender_confidence REAL,detected_at TEXT NOT NULL)')
    conn.execute('CREATE TABLE license_plate_events(id INTEGER PRIMARY KEY,camera_id INTEGER REFERENCES cameras(id),track_id INTEGER,detection_confidence REAL NOT NULL,plate_text TEXT,plate_province TEXT,plate_count INTEGER DEFAULT 1,ocr_confidence REAL,image_path TEXT,detected_at TEXT NOT NULL)')

    conn.execute('CREATE TABLE model_registry(id INTEGER PRIMARY KEY,model_name TEXT,model_version TEXT,task_type TEXT,enabled INTEGER,is_default INTEGER,framework TEXT,device TEXT,imgsz INTEGER,confidence REAL)')
    conn.execute('CREATE TABLE camera_task_models(id INTEGER PRIMARY KEY AUTOINCREMENT,camera_task_id INTEGER REFERENCES camera_tasks(id) ON DELETE CASCADE,model_id INTEGER REFERENCES model_registry(id),enabled INTEGER,priority INTEGER,config TEXT,assigned_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,UNIQUE(camera_task_id,model_id))')

    @contextmanager
    def connect():
        try:
            yield Connection(conn)
            conn.commit()
        except Exception:
            conn.rollback()
            raise

    monkeypatch.setattr(main, 'connection', connect)
    monkeypatch.setattr(task_models, 'connection', connect)
    monkeypatch.setenv('DATA_API_KEY', 'test-key')
    with TestClient(main.app, headers={'X-API-Key': 'test-key'}) as c:
        yield c, conn
    conn.close()


def add_camera(c):
    r = c.post('/api/admin/cameras', json={'name': 'ประตูเข้า', 'rtsp_url': 'rtsp://user:secret@camera/live'})
    assert r.status_code == 201, r.text
    return r.json()['camera']['id']


def test_auth_and_validation(client, monkeypatch):
    c, _ = client
    assert c.get('/api/cameras', headers={'X-API-Key': 'bad'}).status_code == 401
    monkeypatch.delenv('DATA_API_KEY')
    assert c.get('/api/cameras').status_code == 503
    monkeypatch.setenv('DATA_API_KEY', 'test-key')
    r = c.post('/api/admin/cameras', json={'name': 'x', 'rtsp_url': 'http://secret-password@host'})
    assert r.status_code == 422 and 'secret-password' not in r.text
    assert c.post('/api/events', json={'camera_id': '1', 'type': 'fake'}).status_code == 422
    assert c.get('/api/summary?type=fake').status_code == 422
    assert c.get('/api/summary?tfrom=22:00&tto=02:00').status_code == 422
    assert c.get('/api/summary?from=2026-11-18&to=2026-11-16').status_code == 422


def test_camera_tasks_roundtrip_and_private_fields(client):
    c, conn = client
    camera_id = add_camera(c)
    for path in ['/api/cameras', '/api/admin/cameras']:
        assert 'secret' not in c.get(path).text
    assert 'rtsp_url' not in c.get('/api/cameras?id='+camera_id).text
    assert c.get('/api/admin/cameras?id='+camera_id).json()['camera']['rtsp_url'].startswith('rtsp:')
    r = c.patch('/api/admin/cameras', json={'id': camera_id, 'patch': {'name': 'ประตูใหม่', 'enabled': False}})
    assert r.json()['camera']['enabled'] is False
    assert c.get('/api/admin/cameras?id='+camera_id).json()['camera']['rtsp_url'].endswith('/live')
    for enabled in [True, False]:
        assert c.post('/api/admin/tasks', json={'camera_id': camera_id, 'task_type': 'vehicle_count', 'enabled': enabled, 'config': {'line': [1, 2]}}).status_code == 200
    tasks = c.get('/api/admin/tasks?camera_id='+camera_id).json()['tasks']
    assert len(tasks) == 1 and tasks[0]['enabled'] is False
    assert tasks[0]['config'] == {'line': [1, 2]}
    assert c.delete('/api/admin/cameras?id='+camera_id).status_code == 200
    assert conn.execute('SELECT COUNT(*) FROM camera_tasks').fetchone()[0] == 0
    assert c.get('/api/admin/cameras?id='+camera_id).status_code == 404


def test_event_summary_export_and_history(client):
    c, conn = client
    camera_id = add_camera(c)
    for stamp, direction, kind in [
        ('2026-11-16T16:59:00Z', 'in', 'vehicle_count'),
        ('2026-11-16T17:00:00Z', 'in', 'vehicle_count'),
        ('2026-11-17T05:00:00Z', 'out', 'vehicle_count'),
        ('2026-11-17T05:30:00Z', None, 'people_count'),
        ('2026-11-17T17:00:00Z', 'in', 'vehicle_count'),
    ]:
        r = c.post('/api/events', json={'camera_id': camera_id, 'type': kind, 'counted_at': stamp, 'direction': direction, 'confidence': 0.9, **({'vehicle_type': 'car'} if kind == 'vehicle_count' else {'gender': 'female'})})
        assert r.status_code == 201, r.text
    query = '/api/summary?from=2026-11-17&to=2026-11-17'
    result = c.get(query+'&recent=1').json()
    assert (result['total'], result['inCount'], result['outCount'], result['neutral']) == (3, 1, 1, 1)
    assert len(result['recent']) == 1 and len(result['series']) == 24
    assert sum(s['total'] for s in result['series']) == 3
    assert len(c.get(query+'&recent=100000').json()['recent']) == 3
    assert c.get(query+'&type=people_count').json()['byType'][0]['type'] == 'female'
    assert c.get(query+'&tfrom=12:00&tto=12:00').json()['total'] == 1
    assert c.get(query+'&dir=in').json()['total'] == 1
    assert c.get(query+'&cameras=missing').json()['total'] == 0
    assert len(c.get('/api/events?from=2026-11-17&limit=2').json()['events']) == 2
    assert c.delete('/api/admin/cameras?id='+camera_id).status_code == 409
    assert conn.execute('SELECT COUNT(*) FROM cameras').fetchone()[0] == 1


def test_subuser_password_is_hashed(client):
    c, conn = client
    assert c.get('/api/admin/subusers').status_code == 409
    conn.execute('CREATE TABLE subusers(id INTEGER PRIMARY KEY,username TEXT UNIQUE,name TEXT,password_hash TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP)')
    r = c.post('/api/admin/subusers', json={'username': 'operator', 'password': 'private-password', 'name': 'เจ้าหน้าที่'})
    assert r.status_code == 201 and 'private-password' not in r.text
    stored = conn.execute('SELECT password_hash FROM subusers').fetchone()[0]
    assert stored.startswith('pbkdf2_sha256$') and 'private-password' not in stored
    assert 'password' not in c.get('/api/admin/subusers').text


@pytest.mark.parametrize('period,days', [('day', 1), ('7d', 7), ('14d', 14), ('1m', 30), ('3m', 90)])
def test_ui_periods(period, days):
    start, end = bounds({'range': period}, datetime(2026, 11, 17, 12, tzinfo=TZ))
    assert end - start == timedelta(days=days)
    assert end == datetime(2026, 11, 17, 17, tzinfo=timezone.utc)


def test_hour_range():
    now = datetime(2026, 11, 17, 0, 30, tzinfo=TZ)
    start, end = bounds({'range': 'hour'}, now)
    assert end - start == timedelta(hours=1)


def test_actual_schema_capabilities_and_no_fake_zero(client):
    c, _ = client
    caps = c.get('/api/capabilities').json()
    assert caps['eventTypes'] == ['vehicle_count', 'people_count', 'license_plate']
    assert caps['directionTypes'] == ['vehicle_count', 'people_count']
    assert 'vehicle_model' in caps['taskTypes'] and caps['subusers'] is False
    assert c.get('/api/summary?type=vehicle_model').status_code == 409
    assert c.get('/api/summary?types=vehicle_count,vehicle_color').status_code == 409
    assert c.get('/api/summary?type=all').status_code == 200
    camera_id = add_camera(c)
    assert c.post('/api/events', json={'camera_id': camera_id, 'type': 'vehicle_color'}).status_code == 409
    assert c.post('/api/admin/tasks', json={'camera_id': camera_id, 'task_type': 'vehicle_model', 'config': {}}).status_code == 200


def test_existing_uppercase_directions_and_plate_without_direction(client):
    c, conn = client
    camera_id = add_camera(c)
    for direction in ('IN', 'OUT'):
        conn.execute("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,?)", (camera_id, 'car', direction, '2026-11-17 05:00:00'))
    conn.commit()
    result = c.get('/api/summary?type=vehicle_count&from=2026-11-17&dir=in').json()
    assert result['total'] == result['inCount'] == 1
    r = c.post('/api/events', json={'type': 'license_plate', 'camera_id': camera_id, 'plate_text': 'AB 1234', 'confidence': 0.9, 'counted_at': '2026-11-17T05:00:00Z'})
    assert r.status_code == 201, r.text
    result = c.get('/api/summary?type=all&from=2026-11-17').json()
    assert (result['total'], result['inCount'], result['outCount'], result['neutral']) == (3, 1, 1, 1)
    assert c.get('/api/summary?type=license_plate&from=2026-11-17&dir=in').json()['total'] == 0


def test_required_confidence_and_camera_defaults_preserved(client):
    c, conn = client
    camera_id = add_camera(c)
    assert c.post('/api/events', json={'camera_id': camera_id, 'type': 'people_count'}).status_code == 422
    assert c.patch('/api/admin/cameras', json={'id': camera_id, 'patch': {'location': 'สาขา A'}}).status_code == 200
    row = conn.execute('SELECT * FROM cameras WHERE id=?', (camera_id,)).fetchone()
    assert row['branch_name'] == 'สาขา A'
    assert (row['line_x_percent'], row['process_every'], row['confidence']) == (55, 5, 0.45)
    assert c.get('/api/cameras').json()['cameras'][0]['status'] == 'unknown'


def test_missing_core_table_is_an_error(client):
    c, conn = client
    conn.execute('DROP TABLE people_detection_events')
    assert c.get('/api/summary?type=all').status_code == 503
    assert c.get('/api/capabilities').status_code == 503


def test_all_period_includes_old_vehicle_events_and_reports_source_dates(client):
    c, conn = client
    camera_id = add_camera(c)
    for stamp in ('2026-07-21 03:19:43.695000', '2026-09-11 07:17:04.883000'):
        conn.execute('INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,?)', (camera_id, 'car', 'IN', stamp))
    conn.commit()
    result = c.get('/api/summary?type=vehicle_count&range=all').json()
    assert result['total'] == result['inCount'] == 2
    assert result['dataRange']['from'].startswith('2026-07-21')
    assert result['dataRange']['to'].startswith('2026-09-11')
    assert len(result['series']) == 53
    assert len(c.get('/api/events?type=vehicle_count&range=all').json()['events']) == 2
    empty = c.get('/api/summary?type=vehicle_count&from=2026-11-17').json()
    assert empty['total'] == 0 and empty['dataRange']['to'].startswith('2026-09-11')
    assert c.get('/api/summary?type=vehicle_count&range=all&cameras=absent').json()['total'] == 0


def test_custom_interval_includes_last_day(client):
    c, conn = client
    camera_id = add_camera(c)
    conn.execute('INSERT INTO vehicle_count_events(camera_id,vehicle_type,counted_at) VALUES (?,?,?)', (camera_id, 'car', '2026-09-11 16:59:59.999000'))
    conn.commit()
    assert c.get('/api/summary?type=vehicle_count&from=2026-07-21&to=2026-09-11').json()['total'] == 1
    assert c.get('/api/summary?type=vehicle_count&from=2026-07-21&to=2026-09-10').json()['total'] == 0


def test_full_camera_settings_roundtrip_and_validation(client):
    c, conn = client
    r = c.post('/api/admin/cameras', json={'name': 'Configured', 'location': 'Branch', 'rtsp_url': 'rtsp://user:password@camera/live', 'description': 'Entry gate', 'line_x_percent': 31, 'line_position_percent': 67, 'process_every': 8, 'confidence': 0.7312, 'imgsz': 640})
    assert r.status_code == 201, r.text
    camera_id = r.json()['camera']['id']
    row = c.get('/api/cameras').json()['cameras'][0]
    assert (row['line_x_percent'],row['line_position_percent'],row['process_every'],row['confidence'],row['imgsz'],row['description']) == (31,67,8,0.7312,640,'Entry gate')
    assert 'password' not in c.get('/api/cameras').text
    assert c.patch('/api/admin/cameras', json={'id':camera_id,'patch':{'confidence':0.8}}).status_code == 200
    row = conn.execute('SELECT * FROM cameras WHERE id=?',(camera_id,)).fetchone()
    assert (row['line_x_percent'],row['line_position_percent'],row['process_every'],row['imgsz']) == (31,67,8,640)
    for patch in [{'confidence':2},{'process_every':0},{'imgsz':0},{'line_x_percent':101},{'line_position_percent':None},{'id':'99'}]:
        assert c.patch('/api/admin/cameras', json={'id':camera_id,'patch':patch}).status_code == 422


def test_task_model_assignment_lifecycle_and_scope(client):
    c, conn = client
    camera_id = add_camera(c)
    task = c.post('/api/admin/tasks',json={'camera_id':camera_id,'task_type':'vehicle_count','config':{'confidence':0.7,'custom':{'keep':True}}}).json()['task']
    assert task['id'] and task['config']['custom'] == {'keep':True}
    task_id = task['id']
    conn.executemany('INSERT INTO model_registry VALUES (?,?,?,?,?,?,?,?,?,?)',[(1,'vehicle','v1','vehicle_count',1,1,'ultralytics','cpu',640,0.45),(2,'person','v1','people_count',1,1,'ultralytics','cpu',640,0.45),(3,'vehicle-disabled','v2','vehicle_count',0,0,'ultralytics','cpu',640,0.45)])
    conn.commit()
    assert c.post('/api/admin/task-models',json={'camera_task_id':task_id,'model_id':'2'}).status_code == 422
    assert c.post('/api/admin/task-models',json={'camera_task_id':task_id,'model_id':'999'}).status_code == 404
    assert c.post('/api/admin/task-models',json={'camera_task_id':'999','model_id':'1'}).status_code == 404
    r = c.post('/api/admin/task-models',json={'camera_task_id':task_id,'model_id':'1','priority':40,'config':{'confidence_override':0.6,'imgsz_override':640,'extra':{'keep':1}}})
    assert r.status_code == 201, r.text
    assignment_id = r.json()['id']
    assert c.patch('/api/admin/task-models',json={'id':assignment_id,'patch':{'enabled':False,'priority':10,'config':{'confidence_override':0.8,'extra':{'keep':1}}}}).status_code == 200
    data = c.get('/api/admin/task-models?camera_task_id='+task_id).json()
    assert {m['id'] for m in data['models']} == {'1','3'}
    assignment = data['assignments'][0]
    assert assignment['priority'] == 10 and assignment['enabled'] is False and assignment['config']['extra'] == {'keep':1}
    assert c.delete('/api/admin/task-models?id='+assignment_id).status_code == 200
    assert not c.get('/api/admin/task-models?camera_task_id='+task_id).json()['assignments']
    assert conn.execute('SELECT COUNT(*) FROM model_registry').fetchone()[0] == 3
    assert conn.execute('SELECT COUNT(*) FROM camera_tasks').fetchone()[0] == 1
    for config in [{'confidence_override':2},{'imgsz_override':0}]:
        assert c.post('/api/admin/task-models',json={'camera_task_id':task_id,'model_id':'1','config':config}).status_code == 422
    assert c.post('/api/admin/task-models',json={'camera_task_id':task_id,'model_id':'1','priority':-1}).status_code == 422
    assert c.patch('/api/admin/task-models',json={'id':'999','patch':{'priority':1}}).status_code == 404
    assert c.get('/api/admin/task-models?camera_task_id='+task_id,headers={'X-API-Key':'bad'}).status_code == 401


def test_task_config_preserves_unknown_keys_and_null_read(client):
    c, conn = client
    camera_id = add_camera(c)
    for config in [{'confidence':-1},{'imgsz':0},{'detect_gender':'yes'},{'process_every':1.2}]:
        assert c.post('/api/admin/tasks',json={'camera_id':camera_id,'task_type':'vehicle_count','config':config}).status_code == 422
    task = c.post('/api/admin/tasks',json={'camera_id':camera_id,'task_type':'vehicle_count','enabled':False,'config':{'new_worker_key':{'nested':[1,2]}}}).json()['task']
    assert task['id']
    assert c.get('/api/admin/tasks?camera_id='+camera_id).json()['tasks'][0]['config']['new_worker_key'] == {'nested':[1,2]}
    conn.execute('UPDATE camera_tasks SET config=NULL WHERE id=?',(task['id'],));conn.commit()
    assert c.get('/api/admin/tasks?camera_id='+camera_id).json()['tasks'][0]['config'] == {}


def test_camera_counting_line_is_atomic_and_preserves_existing_task_models(client):
    c, conn = client
    camera_id = add_camera(c)
    task = c.post('/api/admin/tasks',json={'camera_id':camera_id,'task_type':'vehicle_count','enabled':False,'config':{'confidence':0.7,'custom':{'keep':True}}}).json()['task']
    conn.execute("INSERT INTO model_registry VALUES (1,'vehicle','v1','vehicle_count',1,1,'ultralytics','cpu',640,0.45)")
    conn.execute("INSERT INTO camera_task_models(camera_task_id,model_id,enabled,priority,config) VALUES (?,1,1,100,'{}')",(task['id'],));conn.commit()
    r = c.patch('/api/admin/cameras',json={'id':camera_id,'patch':{'name':'Updated'},'counting_line':{'percent':63,'in_direction':'RIGHT_TO_LEFT'}})
    assert r.status_code == 200, r.text
    row = conn.execute('SELECT * FROM cameras WHERE id=?',(camera_id,)).fetchone()
    assert row['line_x_percent'] == row['line_position_percent'] == 63
    tasks = c.get('/api/admin/tasks?camera_id='+camera_id).json()['tasks']
    assert tasks[0]['id'] == task['id'] and tasks[0]['enabled'] is False
    assert tasks[0]['config'] == {'confidence':0.7,'custom':{'keep':True},'line_percent':63,'line_orientation':'vertical','in_direction':'RIGHT_TO_LEFT'}
    assert conn.execute('SELECT COUNT(*) FROM camera_task_models').fetchone()[0] == 1
    assert c.patch('/api/admin/cameras',json={'id':camera_id,'patch':{},'counting_line':{'percent':28,'in_direction':'BOTTOM_TO_TOP','enabled':True}}).status_code == 200
    row = conn.execute('SELECT * FROM cameras WHERE id=?',(camera_id,)).fetchone()
    assert row['line_x_percent'] == 63 and row['line_position_percent'] == 28
    config = c.get('/api/admin/tasks?camera_id='+camera_id).json()['tasks'][0]['config']
    assert config['line_orientation'] == 'horizontal' and config['in_direction'] == 'BOTTOM_TO_TOP'
    # A legacy non-object config must roll back the camera edit too.
    conn.execute("UPDATE camera_tasks SET config='[]' WHERE id=?",(task['id'],));conn.commit()
    assert c.patch('/api/admin/cameras',json={'id':camera_id,'patch':{'name':'Must roll back'},'counting_line':{'percent':50,'in_direction':'LEFT_TO_RIGHT'}}).status_code == 409
    assert conn.execute('SELECT camera_name FROM cameras WHERE id=?',(camera_id,)).fetchone()[0] == 'Updated'


def test_new_camera_counting_line_creates_task_and_validates_input(client):
    c, _ = client
    r = c.post('/api/admin/cameras',json={'name':'New','rtsp_url':'rtsp://camera/live','counting_line':{'percent':42,'in_direction':'TOP_TO_BOTTOM','enabled':True}})
    assert r.status_code == 201, r.text
    task = c.get('/api/admin/tasks?camera_id='+r.json()['camera']['id']).json()['tasks'][0]
    assert task['enabled'] is True and task['config']['line_orientation'] == 'horizontal'
    for line in [{'percent':101,'in_direction':'LEFT_TO_RIGHT'},{'percent':12.5,'in_direction':'RIGHT_TO_LEFT'},{'percent':20,'in_direction':'DIAGONAL'}]:
        assert c.post('/api/admin/cameras',json={'name':'Invalid','rtsp_url':'rtsp://camera/live','counting_line':line}).status_code == 422


def test_occupancy_boundary_cameras_reversal_and_cross_midnight(client):
    import occupancy
    c, conn = client
    ids=[add_camera(c)]
    for i in range(2):
        ids.append(c.post('/api/admin/cameras',json={'name':f'Camera {i}','rtsp_url':'rtsp://camera/live'}).json()['camera']['id'])
    conn.execute('UPDATE cameras SET enabled=0 WHERE id=?',(ids[1],))
    rows=[(ids[0],'IN','2026-11-17 18:00:00'),(ids[0],'IN','2026-11-18 01:00:00'),(ids[0],'OUT','2026-11-18 02:00:00'),(ids[1],'IN','2026-11-18 03:00:00'),(ids[1],'OUT','2026-11-18 03:00:01'),(ids[1],'OUT','2026-11-18 03:00:02'),(ids[0],None,'2026-11-18 04:00:00'),(ids[2],'IN','2026-11-18 05:00:00'),(ids[0],'IN','2026-11-17 16:00:00'),(ids[0],'OUT','2026-11-17 17:00:00'),(ids[0],'IN','2026-11-19 17:00:00')]
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car',?,?)",rows);conn.commit()
    settings=occupancy.OccupancySettings(baseline_count=10,baseline_at='2026-11-17T17:00:00Z',camera_ids=ids[:2],reversed_camera_ids=[ids[1]],confirmed=True)
    result=occupancy.calculate(Connection(conn),settings,datetime(2026,11,18,8,tzinfo=timezone.utc))
    assert (result['estimatedCount'],result['inCount'],result['outCount'],result['unknownCount'])==(12,4,2,1)
    assert result['needsReview'] is True
    assert result['cameras'][1]['enabled'] is False


def test_occupancy_settings_and_api_independent_of_report_filters(client,monkeypatch,tmp_path):
    import occupancy
    c, conn = client
    monkeypatch.setattr(occupancy,'SETTINGS_FILE',tmp_path/'data'/'occupancy.json')
    @contextmanager
    def connect():
        yield Connection(conn)
    monkeypatch.setattr(occupancy,'connection',connect)
    assert c.get('/api/occupancy').json()['configured'] is False
    camera_id=add_camera(c)
    payload={'baseline_count':20,'baseline_at':'2026-01-01T00:00:00Z','camera_ids':[camera_id],'reversed_camera_ids':[],'confirmed':True}
    assert c.post('/api/occupancy',json=payload).status_code==200
    assert occupancy.SETTINGS_FILE.exists()
    conn.execute("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car','OUT','2026-02-01 00:00:00')",(camera_id,));conn.commit()
    a=c.get('/api/occupancy').json()
    b=c.get('/api/occupancy?type=people_count&range=hour&dir=in&cameras=missing').json()
    assert a['estimatedCount']==b['estimatedCount']==19
    assert c.get('/api/occupancy',headers={'X-API-Key':'bad'}).status_code==401
    assert c.post('/api/occupancy',json={**payload,'camera_ids':['999']}).status_code==422
    assert c.post('/api/occupancy',json={**payload,'reversed_camera_ids':['999']}).status_code==422
    assert c.post('/api/occupancy',json={**payload,'baseline_count':-1}).status_code==422
    assert c.post('/api/occupancy',json={**payload,'baseline_at':(datetime.now(timezone.utc)+timedelta(days=1)).isoformat()}).status_code==422
    assert c.get('/api/occupancy').json()['estimatedCount']==19
    occupancy.SETTINGS_FILE.write_text('{broken')
    assert c.get('/api/occupancy').status_code==503


def test_occupancy_negative_balance_requires_review(client):
    import occupancy
    c, conn=client
    camera_id=add_camera(c)
    conn.execute("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car','OUT','2026-02-01 00:00:00')",(camera_id,));conn.commit()
    settings=occupancy.OccupancySettings(baseline_count=0,baseline_at='2026-01-01T00:00:00Z',camera_ids=[camera_id])
    result=occupancy.calculate(Connection(conn),settings,datetime(2026,11,18,tzinfo=timezone.utc))
    assert result['netCount']==-1 and result['needsReview'] is True


def test_daily_occupancy_uses_bangkok_midnight_and_includes_boundary(client):
    import occupancy
    c, conn = client
    camera_id = add_camera(c)
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car',?,?)", [
        (camera_id, 'IN', '2026-11-19 16:59:59'),
        (camera_id, 'IN', '2026-11-19 17:00:00'),
        (camera_id, 'IN', '2026-11-19 18:00:00'),
        (camera_id, 'OUT', '2026-11-19 19:00:00'),
    ])
    conn.commit()
    settings = occupancy.OccupancySettings(baseline_count=999, baseline_at='2026-11-01T00:00:00Z', camera_ids=[camera_id], reset_daily=True)
    result = occupancy.calculate(Connection(conn), settings, datetime(2026,11,20,3,tzinfo=timezone.utc))
    assert (result['baselineUsed'],result['inCount'],result['outCount'],result['estimatedCount']) == (0,2,1,1)
    assert result['periodStart'] == '2026-11-19T17:00:00Z'
    assert result['nextResetAt'] == '2026-11-20T17:00:00Z'
    assert result['resetDaily'] is True
    after = occupancy.calculate(Connection(conn), settings, datetime(2026,11,20,17,tzinfo=timezone.utc))
    assert after['estimatedCount'] == 0 and after['inCount'] == 0
    assert after['periodStart'] == '2026-11-20T17:00:00Z'
    assert conn.execute('SELECT COUNT(*) FROM vehicle_count_events').fetchone()[0] == 4


def test_daily_reset_setting_roundtrips_without_changing_boundary_cameras(client,monkeypatch,tmp_path):
    import occupancy
    c, conn = client
    monkeypatch.setattr(occupancy,'SETTINGS_FILE',tmp_path/'occupancy.json')
    @contextmanager
    def connect():
        yield Connection(conn)
    monkeypatch.setattr(occupancy,'connection',connect)
    camera_id = add_camera(c)
    payload = dict(baseline_count=10,baseline_at='2026-01-01T00:00:00Z',camera_ids=[camera_id],reversed_camera_ids=[camera_id],confirmed=True,reset_daily=True)
    assert c.post('/api/occupancy',json=payload).status_code == 200
    result = c.get('/api/occupancy').json()
    assert result['settings']['reset_daily'] is True
    assert result['settings']['reversed_camera_ids'] == [camera_id]
    assert result['baselineUsed'] == 0
    assert c.post('/api/occupancy',json={**payload,'reset_daily':False}).status_code == 200
    assert c.get('/api/occupancy').json()['baselineUsed'] == 10


def test_continuous_occupancy_calibration_excludes_old_deficit_and_carries_midnight(client):
    import occupancy
    c, conn = client
    camera = add_camera(c)
    rows = [(camera,'OUT','2026-11-21 14:59:59'),
            (camera,'IN','2026-11-21 15:00:00'),
            (camera,'IN','2026-11-21 15:00:01'),
            (camera,'IN','2026-11-21 16:00:00'),
            (camera,'OUT','2026-11-21 16:59:59'),
            (camera,'IN','2026-11-21 17:00:01')]
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car',?,?)",rows);conn.commit()
    settings = occupancy.OccupancySettings(baseline_count=0, baseline_at='2026-11-21T15:00:00Z',camera_ids=[camera],confirmed=False,reset_daily=False)
    before = occupancy.calculate(Connection(conn),settings,datetime(2026,11,21,16,59,59,tzinfo=timezone.utc))
    midnight = occupancy.calculate(Connection(conn),settings,datetime(2026,11,21,17,tzinfo=timezone.utc))
    after = occupancy.calculate(Connection(conn),settings,datetime(2026,11,21,17,0,2,tzinfo=timezone.utc))
    assert before['netCount'] == midnight['netCount'] == 1
    assert after['netCount'] == 2
    assert after['accountingMode'] == 'continuous' and after['nextResetAt'] is None
    assert after['periodStart'] == settings.baseline_at.isoformat().replace('+00:00','Z')
    assert after['perCamera'][0]['inCount'] == after['inCount'] == 3
    assert after['perCamera'][0]['outCount'] == after['outCount'] == 1
    assert after['deficitCount'] == 0 and after['settings']['confirmed'] is False
    assert occupancy.calculate(Connection(conn),settings,datetime(2026,11,21,17,0,2,tzinfo=timezone.utc)) == after
    assert conn.execute('SELECT COUNT(*) FROM vehicle_count_events').fetchone()[0] == len(rows)


def test_occupancy_directions_and_per_camera_audit_match_summary(client):
    import occupancy
    from events import read_events,summarize
    c,conn = client
    camera = add_camera(c)
    rows = [(camera,'INCOMING'),(camera,'outgoing'),(camera,'เข้า'),(camera,'ออก'),(camera,'IN'),(camera,'mystery')]
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'car',?,'2026-11-21 01:00:00')",rows);conn.commit()
    settings=occupancy.OccupancySettings(baseline_count=0,baseline_at='2026-11-20T17:00:00Z',camera_ids=[camera],reversed_camera_ids=[camera])
    result=occupancy.calculate(Connection(conn),settings,datetime(2026,11,21,2,tzinfo=timezone.utc))
    params={'type':'vehicle_count','range':'day'}
    start=datetime(2026,11,20,17,tzinfo=timezone.utc);end=datetime(2026,11,21,17,tzinfo=timezone.utc)
    report=summarize(read_events(Connection(conn),params,start,end),params,start,end,0)
    assert result['inCount']==report['outCount']==2
    assert result['outCount']==report['inCount']==3
    assert result['unknownCount']==report['neutral']==1
    detail=result['perCamera'][0]
    assert detail['inCount']==2 and detail['unknownCount']==1 and detail['reversed'] is True
    assert result['needsReview'] is True
    assert result['lastEventAt']==detail['lastEventAt']=='2026-11-21T01:00:00Z'


def test_occupancy_vehicle_categories_are_independent_and_capacity_bounded(client):
    import occupancy
    c,conn=client
    camera=add_camera(c)
    # No historical edit or same-track heuristic: every event is accounted for in its own category.
    rows=[(camera,'Sedan','IN')]*755+[(camera,'Suv','OUT')]*2+[(camera,'Motorcyecle','IN')]*325+[(camera,'Motorcycle','OUT')]+[(camera,'spaceship','IN')]
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,'2026-11-21 16:00:00')",rows);conn.commit()
    s=occupancy.OccupancySettings(baseline_count=0,baseline_at='2026-11-21T15:00:00Z',camera_ids=[camera])
    r=occupancy.calculate(Connection(conn),s,datetime(2026,11,21,17,tzinfo=timezone.utc))
    car=r['byCategory']['cars'];motor=r['byCategory']['motorcycles']
    assert (car['netCount'],car['estimatedCount'],car['capacity'],car['overCapacityCount'])==(753,751,751,2)
    assert (motor['netCount'],motor['estimatedCount'],motor['capacity'],motor['overCapacityCount'])==(324,321,321,3)
    assert car['availableCount'] is None and motor['availableCount'] is None
    assert r['unclassifiedCount']==1 and r['needsReview'] is True
    assert r['inCount']==1081 and r['outCount']==3
    # An exit reduces the raw excess, not a silently rewritten stored total.
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,'Sedan','OUT','2026-11-21 16:30:00')",[(camera,)]*4);conn.commit()
    r=occupancy.calculate(Connection(conn),s,datetime(2026,11,21,17,tzinfo=timezone.utc))
    assert r['byCategory']['cars']['netCount']==749 and r['byCategory']['cars']['availableCount'] is None
    assert r['byCategory']['motorcycles']['netCount']==324


def test_motorcycle_deficit_does_not_hide_valid_car_balance_and_baselines_are_separate(client):
    import occupancy
    from pydantic import ValidationError
    c,conn=client
    camera=add_camera(c)
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,'2026-11-21 16:00:00')",[(camera,'Pickup','IN'),(camera,'Truck','IN'),(camera,'Motorcyecle','OUT'),(camera,'Motorcycle','OUT')]);conn.commit()
    s=occupancy.OccupancySettings(baseline_count=5,baseline_motorcycle_count=1,baseline_at='2026-11-21T15:00:00Z',camera_ids=[camera])
    r=occupancy.calculate(Connection(conn),s,datetime(2026,11,21,17,tzinfo=timezone.utc))
    assert r['byCategory']['cars']['netCount']==7 and r['byCategory']['cars']['needsReview'] is False
    assert r['byCategory']['motorcycles']['netCount']==-1 and r['byCategory']['motorcycles']['needsReview'] is True
    assert r['byCategory']['motorcycles']['availableCount'] is None
    assert r['baselineUsed']==6 and r['netCount']==6 and r['needsReview'] is True
    for changes in [{'baseline_count':752},{'baseline_motorcycle_count':322},{'baseline_motorcycle_count':-1}]:
        with pytest.raises(ValidationError):occupancy.OccupancySettings.model_validate({**s.model_dump(),**changes})


def test_comparison_category_filter_extent_and_explicit_daily_buckets(client):
    c,conn=client
    camera=add_camera(c)
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,?)",[
        (camera,'Sedan','IN','2026-11-21 01:00:00'),
        (camera,'Truck','OUT','2026-11-21 02:00:00'),
        (camera,'Motorcyecle','IN','2026-11-21 03:00:00'),
        (camera,'Motorcycle','OUT','2026-11-20 03:00:00'),
    ]);conn.commit()
    query='/api/summary?type=vehicle_count&range=custom&from=2026-11-21&to=2026-11-21&recent=0&bucket=day'
    cars=c.get(query+'&category=cars');assert cars.status_code==200,cars.text
    data=cars.json()
    assert (data['total'],data['inCount'],data['outCount'])==(2,1,1)
    assert data['series']==[{'label':'2026-11-21','in':1,'out':1,'total':2}]
    assert data['dataRange']['from']=='2026-11-21T01:00:00Z'
    bikes=c.get(query+'&category=motorcycles').json()
    assert bikes['total']==1 and bikes['dataRange']['from']=='2026-11-20T03:00:00Z'
    assert c.get(query+'&category=invalid').status_code==422
    assert c.get(query.replace('bucket=day','bucket=oops')).status_code==422
    assert c.get(query.replace('bucket=day','bucket=hour').replace('from=2026-11-21','from=2026-11-20')).status_code==422
    assert len(c.get(query.replace('bucket=day','bucket=hour')).json()['series'])==24
    assert c.get('/api/summary?type=people_count&category=cars').status_code==422


def test_single_category_calibration_preserves_car_balance_and_expires_at_daily_reset(client):
    import occupancy
    c,conn=client
    camera=add_camera(c)
    conn.executemany("INSERT INTO vehicle_count_events(camera_id,vehicle_type,direction,counted_at) VALUES (?,?,?,'2026-11-21 17:10:00')",[(camera,'Sedan','IN'),(camera,'Motorcyecle','OUT'),(camera,'Motorcyecle','OUT')]);conn.commit()
    settings=occupancy.OccupancySettings(baseline_count=0,baseline_at='2026-11-21T17:00:00Z',camera_ids=[camera],reset_daily=True)
    now=datetime(2026,11,21,17,30,tzinfo=timezone.utc)
    before=occupancy.calculate(Connection(conn),settings,now)
    calibration=occupancy.OccupancyCalibration(category='motorcycles',at=now,adjustment=3,observed_count=1)
    updated=settings.model_copy(update={'calibrations':[calibration]})
    after=occupancy.calculate(Connection(conn),updated,now)
    assert after['byCategory']['cars']==before['byCategory']['cars']
    assert after['byCategory']['motorcycles']['netCount']==1
    assert after['byCategory']['motorcycles']['calibrationAdjustment']==3
    tomorrow=occupancy.calculate(Connection(conn),updated,datetime(2026,11,22,17,tzinfo=timezone.utc))
    assert tomorrow['byCategory']['motorcycles']['netCount']==0
    assert tomorrow['byCategory']['motorcycles']['calibrationAdjustment']==0
    assert conn.execute('SELECT COUNT(*) FROM vehicle_count_events').fetchone()[0]==3


def test_segment_counting_line_roundtrip_validation_and_legacy_switch(client):
    c,conn=client
    line={'mode':'segment','in_direction':'NEGATIVE_TO_POSITIVE','line_start':[54,51],'line_end':[99,68],'roi_polygon':[[0,45],[54,51],[99,68],[99,99],[0,99]],'enabled':True}
    response=c.post('/api/admin/cameras',json={'name':'Segment gate','rtsp_url':'rtsp://camera/live','counting_line':line})
    assert response.status_code==201,response.text
    camera=response.json()['camera']['id']
    config=c.get('/api/admin/tasks?camera_id='+camera).json()['tasks'][0]['config']
    assert config['line_orientation']=='segment' and config['line_start']==[54,51]
    assert config['count_anchor']=='bottom_center' and len(config['roi_polygon'])==5
    bad={**line,'line_end':[54,51]}
    assert c.patch('/api/admin/cameras',json={'id':camera,'patch':{},'counting_line':bad}).status_code==422
    assert c.post('/api/admin/tasks',json={'camera_id':camera,'task_type':'vehicle_count','config':{'line_orientation':'segment','line_start':[10,10],'line_end':[20,20],'in_direction':'LEFT_TO_RIGHT'}}).status_code==422
    assert c.patch('/api/admin/cameras',json={'id':camera,'patch':{},'counting_line':{'percent':42,'in_direction':'BOTTOM_TO_TOP'}}).status_code==200
    config=c.get('/api/admin/tasks?camera_id='+camera).json()['tasks'][0]['config']
    assert config['line_orientation']=='horizontal' and 'line_start' not in config and 'roi_polygon' not in config
