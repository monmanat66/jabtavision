"""Read-only schema discovery. Never creates or changes database objects."""
from fastapi import HTTPException

EVENT_TABLES = {
    'vehicle_count': ('vehicle_count_events', 'counted_at'),
    'people_count': ('people_detection_events', 'detected_at'),
    'vehicle_model': ('vehicle_model_events', 'detected_at'),
    'vehicle_color': ('vehicle_color_events', 'detected_at'),
    'license_plate': ('license_plate_events', 'detected_at'),
}
CAMERA_SELECT = "id, camera_name AS name, COALESCE(branch_name, '') AS location, enabled, 'unknown' AS status, COALESCE(description, '') AS description, line_x_percent, line_position_percent, process_every, confidence, imgsz, created_at, updated_at"
CAMERA_FIELDS = {'name': 'camera_name', 'location': 'branch_name', 'enabled': 'enabled', 'rtsp_url': 'rtsp_url', **{key: key for key in ('description', 'line_x_percent', 'line_position_percent', 'process_every', 'confidence', 'imgsz')}}


def table_names(cursor):
    cursor.execute('SHOW TABLES')
    return {next(iter(row.values())) for row in cursor.fetchall()}


def available_events(cursor):
    tables = table_names(cursor)
    # These three tables form the installed AI service; losing one is an error.
    required = {'cameras', 'camera_tasks', 'vehicle_count_events', 'people_detection_events', 'license_plate_events'}
    if not required <= tables:
        raise HTTPException(503, 'ฐานข้อมูลขาดตารางหลักที่จำเป็นต่อบริการข้อมูล')
    return {kind: spec for kind, spec in EVENT_TABLES.items() if spec[0] in tables}


def capabilities(conn):
    with conn.cursor() as cursor:
        events = available_events(cursor)
        directions = []
        for kind, (table, _stamp) in events.items():
            cursor.execute(f'SHOW COLUMNS FROM `{table}`')
            if any(row['Field'] == 'direction' for row in cursor.fetchall()):
                directions.append(kind)
        users = 'subusers' in table_names(cursor)
    return {'eventTypes': list(events), 'taskTypes': list(EVENT_TABLES), 'directionTypes': directions, 'subusers': users}


def require_subusers(cursor):
    if 'subusers' not in table_names(cursor):
        raise HTTPException(409, 'ระบบนี้ยังไม่รองรับการจัดการผู้ใช้ย่อย')
