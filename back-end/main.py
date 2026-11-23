import hashlib
import hmac
import json
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import pymysql
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from schema import CAMERA_SELECT, CAMERA_FIELDS, available_events, capabilities, require_subusers
from task_models import object_config
from db import connection
from events import TABLES, as_utc, bounds, event_extent, iso, read_events, summarize
from models import AssignmentCreate, AssignmentPatch, CameraCreate, CameraPatch, EventCreate, SubuserCreate, TaskCreate, TaskType

log = logging.getLogger('jabtavision')
app = FastAPI(title='JabtaVision Backend', version='1.0.0')
from auth import guard as auth_guard, scoped_params, scoped_sql
app.middleware('http')(auth_guard)


def require_key(x_api_key: Optional[str] = Header(default=None)):
    key = os.getenv('DATA_API_KEY', '')
    if not key:
        raise HTTPException(503, 'ยังไม่ได้ตั้งค่า DATA_API_KEY ที่ backend')
    if not x_api_key or not hmac.compare_digest(x_api_key, key):
        raise HTTPException(401, 'API key ไม่ถูกต้อง')


@app.exception_handler(HTTPException)
async def http_error(_request, exc):
    return JSONResponse({'error': exc.detail}, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_request, exc):
    # Never echo request bodies: they may contain passwords or RTSP credentials.
    fields = ', '.join('.'.join(str(p) for p in item['loc']) for item in exc.errors())
    return JSONResponse({'error': f'ข้อมูลไม่ถูกต้อง: {fields}'}, status_code=422)


@app.exception_handler(pymysql.MySQLError)
async def database_error(_request, exc):
    code = exc.args[0] if exc.args else None
    log.error('Database operation failed (MySQL code %s)', code)
    if code == 1062:
        return JSONResponse({'error': 'ข้อมูลนี้มีอยู่แล้ว'}, status_code=409)
    if code in (1451, 1452):
        return JSONResponse({'error': 'ข้อมูลมีความสัมพันธ์กับรายการอื่น กรุณาตรวจสอบกล้องหรือเหตุการณ์ที่เกี่ยวข้อง'}, status_code=409)
    return JSONResponse({'error': 'เชื่อมต่อหรืออ่านเขียนฐานข้อมูลไม่สำเร็จ กรุณาตรวจสอบการตั้งค่าและ schema ที่ backend'}, status_code=503)


@app.middleware('http')
async def no_cache(request, call_next):
    response = await call_next(request)
    response.headers['Cache-Control'] = 'no-store'
    return response


def public_camera(row):
    result = {**{k: str(row[k]) if k == 'id' else row[k] for k in ('id', 'name', 'location', 'status')}, 'enabled': bool(row['enabled'])}
    for key in ('description', 'line_x_percent', 'line_position_percent', 'process_every', 'confidence', 'imgsz', 'created_at', 'updated_at'):
        value = row.get(key)
        result[key] = iso(value) if isinstance(value, datetime) else value
    return result


def camera_exists(cursor, camera_id, lock=False):
    cursor.execute('SELECT id FROM cameras WHERE id=%s' + (' FOR UPDATE' if lock else ''), (camera_id,))
    if not cursor.fetchone():
        raise HTTPException(404, 'ไม่พบกล้อง')


@app.get('/api/health')
def health():
    with connection() as conn, conn.cursor() as cursor:
        cursor.execute('SELECT 1')
    return {'ok': True, 'database': 'connected'}


@app.get('/api/capabilities', dependencies=[Depends(require_key)])
def database_capabilities():
    with connection() as conn:
        return capabilities(conn)


@app.get('/api/cameras', dependencies=[Depends(require_key)])
def public_cameras(request: Request):
    with connection() as conn, conn.cursor() as cursor:
        where, values = scoped_sql(request)
        cursor.execute(f'SELECT {CAMERA_SELECT} FROM cameras'+where+' ORDER BY id',tuple(values))
        return {'cameras': [public_camera(r) for r in cursor.fetchall()], 'updatedAt': iso(datetime.now(timezone.utc))}


@app.get('/api/admin/cameras', dependencies=[Depends(require_key)])
def cameras(request: Request, id: Optional[str] = None):
    with connection() as conn, conn.cursor() as cursor:
        if id:
            cursor.execute(f'SELECT {CAMERA_SELECT}, rtsp_url FROM cameras WHERE id=%s', (id,))
            row = cursor.fetchone()
            if not row:
                raise HTTPException(404, 'ไม่พบกล้อง')
            return {'camera': {**public_camera(row), 'rtsp_url': row['rtsp_url']}}
        where, values = scoped_sql(request)
        cursor.execute(f'SELECT {CAMERA_SELECT} FROM cameras'+where+' ORDER BY id',tuple(values))
        return {'cameras': [public_camera(r) for r in cursor.fetchall()], 'updatedAt': iso(datetime.now(timezone.utc))}


@app.get('/api/notifications', dependencies=[Depends(require_key)])
def notifications(request: Request):
    from auth import require_permission
    user = getattr(request.state,'auth_user',None)
    if user:
        require_permission(user,'cameras.manage')
    where, values = scoped_sql(request,'c.id')
    where += (' AND ' if where else ' WHERE ')+'c.enabled=1 AND h.alerted_at IS NOT NULL'
    with connection() as conn, conn.cursor() as q:
        q.execute('SELECT c.id,c.camera_name,h.failure_count,h.first_failed_at,h.last_failed_at,h.alerted_at,h.recovered_at,h.last_frame_at,h.updated_at FROM camera_rtsp_health h JOIN cameras c ON c.id=h.camera_id'+where+' ORDER BY h.alerted_at DESC LIMIT 100',tuple(values))
        rows=q.fetchall()
    items=[{'id':str(r['id']),'cameraId':str(r['id']),'cameraName':r['camera_name'],
            'failureCount':r['failure_count'],'active':r['recovered_at'] is None,
            **{key:iso(r[col]) if r[col] else None for key,col in [('startedAt','first_failed_at'),('lastFailedAt','last_failed_at'),('alertedAt','alerted_at'),('recoveredAt','recovered_at'),('lastFrameAt','last_frame_at'),('updatedAt','updated_at')]}} for r in rows]
    return {'notifications':items,'activeCount':sum(r['active'] for r in items),'threshold':11}


@app.get('/api/workers', dependencies=[Depends(require_key)])
def workers_status(request: Request):
    from auth import require_permission
    from worker_status import summarize_worker
    user=getattr(request.state,'auth_user',None)
    if user:require_permission(user,'cameras.manage')
    where,values=scoped_sql(request,'c.id')
    with connection() as conn,conn.cursor() as q:
        q.execute('SELECT worker_id,started_at,heartbeat_at,stopped_at,camera_threads FROM worker_heartbeat WHERE worker_id=%s',('vehicle-ai',))
        worker=q.fetchone()
        q.execute("SELECT c.id,c.camera_name,c.enabled,EXISTS(SELECT 1 FROM camera_tasks t WHERE t.camera_id=c.id AND t.enabled=1) AS task_enabled,h.failure_count,h.last_failed_at,h.last_frame_at FROM cameras c LEFT JOIN camera_rtsp_health h ON h.camera_id=c.id"+where+' ORDER BY c.id',tuple(values))
        cameras=q.fetchall()
    return summarize_worker(worker,cameras)


def save_counting_line(cursor, camera_id, line):
    """Merge just the line settings, atomically with the parent camera edit."""
    cursor.execute("SELECT enabled,config FROM camera_tasks WHERE camera_id=%s AND task_type='vehicle_count' FOR UPDATE", (camera_id,))
    current = cursor.fetchone()
    config = object_config(current['config']) if current else {}
    vertical = line.in_direction in ('LEFT_TO_RIGHT', 'RIGHT_TO_LEFT')
    if line.mode == 'segment':
        config.update(line_orientation='segment', line_start=line.line_start, line_end=line.line_end,
                      roi_polygon=line.roi_polygon, in_direction=line.in_direction, count_anchor='bottom_center')
    else:
        for key in ('line_start','line_end','roi_polygon','count_anchor'):
            config.pop(key,None)
        config.update(line_percent=line.percent, line_orientation='vertical' if vertical else 'horizontal', in_direction=line.in_direction)
    enabled = line.enabled if line.enabled is not None else bool(current['enabled']) if current else True
    cursor.execute('INSERT INTO camera_tasks (camera_id,task_type,enabled,config) VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), config=VALUES(config)',
                   (camera_id, 'vehicle_count', enabled, json.dumps(config, ensure_ascii=False)))
    if line.mode == 'segment':
        return
    if vertical:
        cursor.execute('UPDATE cameras SET line_x_percent=%s,line_position_percent=%s WHERE id=%s', (line.percent, line.percent, camera_id))
    else:
        cursor.execute('UPDATE cameras SET line_position_percent=%s WHERE id=%s', (line.percent, camera_id))


@app.post('/api/admin/cameras', dependencies=[Depends(require_key)], status_code=201)
def create_camera(body: CameraCreate, request: Request):
    with connection() as conn, conn.cursor() as cursor:
        fields = body.model_dump(exclude={'counting_line'})
        cursor.execute('INSERT INTO cameras (' + ','.join(f'`{CAMERA_FIELDS[key]}`' for key in fields) + ') VALUES (' + ','.join(['%s'] * len(fields)) + ')', tuple(fields.values()))
        camera_id = cursor.lastrowid
        if body.counting_line is not None:
            save_counting_line(cursor, camera_id, body.counting_line)
        cursor.execute(f'SELECT {CAMERA_SELECT}, rtsp_url FROM cameras WHERE id=%s', (camera_id,))
        result = {'camera': public_camera(cursor.fetchone())}
    from auth_store import grant_created_camera
    grant_created_camera(getattr(request.state,'auth_user',None),camera_id)
    return result


@app.patch('/api/admin/cameras', dependencies=[Depends(require_key)])
def update_camera(body: CameraPatch):
    patch = body.patch.model_dump(exclude_unset=True)
    if not patch and body.counting_line is None:
        raise HTTPException(422, 'ไม่มีข้อมูลให้แก้ไข')
    with connection() as conn, conn.cursor() as cursor:
        camera_exists(cursor, body.id, lock=True)
        # Keys come exclusively from the validated CameraFields model.
        if patch:
            cursor.execute('UPDATE cameras SET ' + ','.join(f'`{CAMERA_FIELDS[k]}`=%s' for k in patch) + ' WHERE id=%s', (*patch.values(), body.id))
        if body.counting_line is not None:
            save_counting_line(cursor, body.id, body.counting_line)
        cursor.execute(f'SELECT {CAMERA_SELECT}, rtsp_url FROM cameras WHERE id=%s', (body.id,))
        return {'camera': public_camera(cursor.fetchone())}


@app.delete('/api/admin/cameras', dependencies=[Depends(require_key)])
def delete_camera(id: str):
    with connection() as conn, conn.cursor() as cursor:
        camera_exists(cursor, id, lock=True)
        # Retain historical detections; prevent accidental deletion of their camera.
        for table, _stamp in available_events(cursor).values():
            cursor.execute(f'SELECT id FROM `{table}` WHERE camera_id=%s LIMIT 1', (id,))
            if cursor.fetchone():
                raise HTTPException(409, 'กล้องนี้มีประวัติการตรวจจับ กรุณาปิดใช้งานแทนการลบ')
        cursor.execute('DELETE FROM camera_tasks WHERE camera_id=%s', (id,))
        cursor.execute('DELETE FROM cameras WHERE id=%s', (id,))
    return {'ok': True}


@app.get('/api/admin/tasks', dependencies=[Depends(require_key)])
def tasks(camera_id: str):
    with connection() as conn, conn.cursor() as cursor:
        camera_exists(cursor, camera_id)
        cursor.execute('SELECT id,camera_id,task_type,enabled,config,created_at,updated_at FROM camera_tasks WHERE camera_id=%s ORDER BY task_type', (camera_id,))
        rows = cursor.fetchall()
        for row in rows:
            row.update(id=str(row['id']), camera_id=str(row['camera_id']), enabled=bool(row['enabled']), config=object_config(row['config']))
            for key in ('created_at', 'updated_at'):
                if isinstance(row.get(key), datetime):
                    row[key] = iso(row[key])
        return {'tasks': rows}


@app.post('/api/admin/tasks', dependencies=[Depends(require_key)])
def save_task(body: TaskCreate):
    with connection() as conn, conn.cursor() as cursor:
        camera_exists(cursor, body.camera_id, lock=True)
        cursor.execute('INSERT INTO camera_tasks (camera_id,task_type,enabled,config) VALUES (%s,%s,%s,%s) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled), config=VALUES(config)',
                       (body.camera_id, body.task_type, body.enabled, json.dumps(body.config, ensure_ascii=False)))
        cursor.execute('SELECT id,created_at,updated_at FROM camera_tasks WHERE camera_id=%s AND task_type=%s', (body.camera_id, body.task_type))
        saved = cursor.fetchone()
    return {'task': {**body.model_dump(), 'id': str(saved['id']), 'created_at': iso(saved['created_at']) if saved['created_at'] else None, 'updated_at': iso(saved['updated_at']) if saved['updated_at'] else None}}


@app.delete('/api/admin/tasks', dependencies=[Depends(require_key)])
def delete_task(camera_id: str, task_type: TaskType):
    with connection() as conn, conn.cursor() as cursor:
        cursor.execute('DELETE FROM camera_tasks WHERE camera_id=%s AND task_type=%s', (camera_id, task_type))
    return {'ok': True}


@app.post('/api/events', dependencies=[Depends(require_key)], status_code=201)
@app.post('/api/detections', dependencies=[Depends(require_key)], status_code=201)
def create_event(body: EventCreate):
    table, stamp = TABLES[body.type]
    values = body.model_dump(exclude={'type', 'counted_at'})
    # The original three AI tables use domain-specific confidence columns.
    with connection() as conn, conn.cursor() as cursor:
        if body.type not in available_events(cursor):
            raise HTTPException(409, 'ระบบนี้ยังไม่รองรับการบันทึกประเภทที่เลือก')
        camera_exists(cursor, body.camera_id, lock=True)
        cursor.execute(f'SHOW COLUMNS FROM `{table}`')
        column_info = cursor.fetchall()
        columns = {r['Field'] for r in column_info}
        if 'confidence' not in columns:
            field = 'person_confidence' if body.type == 'people_count' else 'detection_confidence'
            values[field] = values.pop('confidence')
        # Reject loss of explicitly supplied fields when an existing schema differs.
        for field in body.model_fields_set - {'type', 'counted_at', 'confidence'}:
            if field not in columns and getattr(body, field) not in ('', None):
                raise HTTPException(503, f'Table {table} does not support field {field}')
        confidence_field = 'confidence' if 'confidence' in columns else ('person_confidence' if body.type == 'people_count' else 'detection_confidence')
        if body.confidence is not None and confidence_field not in columns:
            raise HTTPException(503, f'Table {table} does not support confidence')
        # Support existing AI tables that omit fields belonging to other domains.
        values = {k: v for k, v in values.items() if k in columns}
        for column in column_info:
            if column.get('Null') == 'NO' and column.get('Default') is None and column['Field'] in values and values[column['Field']] is None:
                raise HTTPException(422, f'กรุณาระบุ {column["Field"]}')
        values[stamp] = as_utc(body.counted_at or datetime.now(timezone.utc)).replace(tzinfo=None)
        cursor.execute(f'INSERT INTO `{table}` (' + ','.join(f'`{k}`' for k in values) + ') VALUES (' + ','.join(['%s'] * len(values)) + ')', tuple(values.values()))
        event_id = cursor.lastrowid
    return {'ok': True, 'id': f'{body.type}:{event_id}'}


@app.get('/api/summary', dependencies=[Depends(require_key)])
def summary(request: Request, recent: int = Query(default=1000, ge=0, le=100000)):
    params = scoped_params(request)
    with connection() as conn:
        data_range = event_extent(conn, params)
        start, end = bounds(params, data_range=data_range)
        rows = read_events(conn, params, start, end)
    return {**summarize(rows, params, start, end, recent), 'dataRange': data_range}


@app.get('/api/events', dependencies=[Depends(require_key)])
def events(request: Request, limit: int = Query(default=1000, ge=1, le=100000)):
    with connection() as conn:
        data_range = event_extent(conn, scoped_params(request)) if scoped_params(request).get('range') == 'all' else None
        start, end = bounds(scoped_params(request), data_range=data_range)
        rows = read_events(conn, scoped_params(request), start, end)
    return {'events': rows[:limit], 'updatedAt': iso(datetime.now(timezone.utc))}


@app.get('/api/detections', dependencies=[Depends(require_key)])
def detections(request: Request, hours: int = Query(default=24, ge=1, le=8760)):
    end = datetime.now(timezone.utc)
    with connection() as conn:
        rows = read_events(conn, scoped_params(request), end - timedelta(hours=hours), end)
    return {'events': rows, 'hours': hours, 'updatedAt': iso(end)}


@app.get('/api/admin/subusers', dependencies=[Depends(require_key)])
def subusers():
    with connection() as conn, conn.cursor() as cursor:
        require_subusers(cursor)
        cursor.execute('SELECT id,username,name,created_at FROM subusers ORDER BY id')
        rows = cursor.fetchall()
        for row in rows:
            row['id'] = str(row['id'])
            row['created_at'] = iso(row['created_at'])
        return {'users': rows}


@app.post('/api/admin/subusers', dependencies=[Depends(require_key)], status_code=201)
def create_subuser(body: SubuserCreate):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', body.password.encode(), bytes.fromhex(salt), 600000).hex()
    password_hash = f'pbkdf2_sha256$600000${salt}${digest}'
    with connection() as conn, conn.cursor() as cursor:
        require_subusers(cursor)
        cursor.execute('INSERT INTO subusers (username,name,password_hash) VALUES (%s,%s,%s)', (body.username, body.name, password_hash))
        return {'ok': True, 'user': {'id': str(cursor.lastrowid), 'username': body.username, 'name': body.name}}


from task_models import make_router
app.include_router(make_router(require_key))

from occupancy import make_router as make_occupancy_router
app.include_router(make_occupancy_router(require_key))

from auth import make_router as make_auth_router
app.include_router(make_auth_router(require_key))
