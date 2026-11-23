"""Configure camera_task_models without changing the shared model registry."""
import json
from fastapi import APIRouter, Depends, HTTPException
from datetime import datetime
from events import iso
from db import connection
from models import AssignmentCreate, AssignmentPatch


def object_config(value):
    value = json.loads(value) if isinstance(value, str) else value
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise HTTPException(409, 'config เดิมไม่ใช่ JSON object กรุณาตรวจสอบกับผู้ดูแลก่อนแก้ไข')
    return value


def make_router(require_key):
    router = APIRouter(prefix='/api/admin/task-models', dependencies=[Depends(require_key)])

    def task(cursor, task_id, lock=False):
        cursor.execute('SELECT id,task_type FROM camera_tasks WHERE id=%s' + (' FOR UPDATE' if lock else ''), (task_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(404, 'ไม่พบงาน AI กรุณาบันทึกงานก่อนเลือกโมเดล')
        return row

    @router.get('')
    def read(camera_task_id: str):
        with connection() as conn, conn.cursor() as cursor:
            selected = task(cursor, camera_task_id)
            cursor.execute('SELECT a.id,a.camera_task_id,a.model_id,a.enabled,a.priority,a.config,a.assigned_at,a.updated_at,m.model_name,m.model_version,m.enabled AS model_enabled FROM camera_task_models a JOIN model_registry m ON m.id=a.model_id WHERE a.camera_task_id=%s ORDER BY a.priority,a.id', (camera_task_id,))
            assignments = cursor.fetchall()
            for row in assignments:
                for field in ('id', 'camera_task_id', 'model_id'):
                    row[field] = str(row[field])
                row['enabled'] = bool(row['enabled'])
                row['model_enabled'] = bool(row['model_enabled'])
                row['config'] = object_config(row['config'])
                for key in ('assigned_at', 'updated_at'):
                    if isinstance(row.get(key), datetime):
                        row[key] = iso(row[key])
            cursor.execute('SELECT id,model_name,model_version,task_type,enabled,is_default,framework,device,imgsz,confidence FROM model_registry WHERE task_type=%s ORDER BY is_default DESC,model_name,id', (selected['task_type'],))
            choices = cursor.fetchall()
            for row in choices:
                row.update(id=str(row['id']), enabled=bool(row['enabled']), is_default=bool(row['is_default']))
            return {'assignments': assignments, 'models': choices}

    @router.post('', status_code=201)
    def create(body: AssignmentCreate):
        with connection() as conn, conn.cursor() as cursor:
            selected = task(cursor, body.camera_task_id, lock=True)
            cursor.execute('SELECT task_type FROM model_registry WHERE id=%s', (body.model_id,))
            model = cursor.fetchone()
            if not model:
                raise HTTPException(404, 'ไม่พบโมเดล')
            if model['task_type'] != selected['task_type']:
                raise HTTPException(422, 'โมเดลนี้ไม่ตรงกับประเภทงาน AI')
            cursor.execute('INSERT INTO camera_task_models (camera_task_id,model_id,enabled,priority,config) VALUES (%s,%s,%s,%s,%s)', (body.camera_task_id, body.model_id, body.enabled, body.priority, json.dumps(body.config, ensure_ascii=False)))
            assignment_id = cursor.lastrowid
        return {'ok': True, 'id': str(assignment_id)}

    @router.patch('')
    def update(body: AssignmentPatch):
        values = body.patch.model_dump(exclude_unset=True)
        if not values:
            raise HTTPException(422, 'ไม่มีข้อมูลให้แก้ไข')
        if 'config' in values:
            values['config'] = json.dumps(values['config'], ensure_ascii=False)
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute('SELECT id FROM camera_task_models WHERE id=%s FOR UPDATE', (body.id,))
            if not cursor.fetchone():
                raise HTTPException(404, 'ไม่พบการกำหนดโมเดล')
            cursor.execute('UPDATE camera_task_models SET ' + ','.join(f'`{key}`=%s' for key in values) + ' WHERE id=%s', (*values.values(), body.id))
        return {'ok': True}

    @router.delete('')
    def remove(id: str):
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute('SELECT id FROM camera_task_models WHERE id=%s FOR UPDATE', (id,))
            if not cursor.fetchone():
                raise HTTPException(404, 'ไม่พบการกำหนดโมเดล')
            cursor.execute('DELETE FROM camera_task_models WHERE id=%s', (id,))
        return {'ok': True}

    return router


def authorize_assignment_camera(request, body=None):
    body = body or {}
    task_id = body.get('camera_task_id') or request.query_params.get('camera_task_id')
    with connection() as conn, conn.cursor() as cursor:
        if task_id:
            cursor.execute('SELECT camera_id FROM camera_tasks WHERE id=%s', (task_id,))
        else:
            cursor.execute('SELECT t.camera_id FROM camera_task_models a JOIN camera_tasks t ON t.id=a.camera_task_id WHERE a.id=%s', (body.get('id') or request.query_params.get('id'),))
        row = cursor.fetchone()
        if not row: raise HTTPException(404,'ไม่พบงานของกล้อง')
        return str(row['camera_id'])
