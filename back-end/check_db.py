"""Read-only verification for the installed vehicle_ai schema; optional features are reported."""
import sys
import pymysql
from db import connection
from schema import capabilities

REQUIRED = {
    'cameras': {'id', 'camera_name', 'branch_name', 'enabled', 'rtsp_url', 'description', 'line_x_percent', 'line_position_percent', 'process_every', 'confidence', 'imgsz', 'created_at', 'updated_at'},
    'camera_tasks': {'id', 'camera_id', 'task_type', 'enabled', 'config', 'created_at', 'updated_at'},
    'camera_task_models': {'id', 'camera_task_id', 'model_id', 'enabled', 'priority', 'config', 'assigned_at', 'updated_at'},
    'model_registry': {'id', 'model_name', 'model_version', 'task_type', 'enabled', 'is_default', 'framework', 'device', 'imgsz', 'confidence'},
    'vehicle_count_events': {'id', 'camera_id', 'vehicle_type', 'direction', 'confidence', 'counted_at'},
    'people_detection_events': {'id', 'camera_id', 'person_confidence', 'gender', 'direction', 'detected_at'},
    'license_plate_events': {'id', 'camera_id', 'detection_confidence', 'plate_text', 'plate_province', 'detected_at'},
}

if __name__ == '__main__':
    try:
        with connection() as conn, conn.cursor() as cursor:
            features = capabilities(conn)
            problems = []
            for table, required in REQUIRED.items():
                cursor.execute(f'SHOW COLUMNS FROM `{table}`')
                missing = required - {row['Field'] for row in cursor.fetchall()}
                if missing:
                    problems.append(f'{table}: missing columns {", ".join(sorted(missing))}')
            if problems:
                print('\n'.join(problems))
                sys.exit(1)
        print('Database connected; installed schema supported. No data was modified.')
        print('Reports:', ', '.join(features['eventTypes']))
        print('AI task settings:', ', '.join(features['taskTypes']))
        print('Subusers:', 'available' if features['subusers'] else 'unavailable')
    except pymysql.MySQLError as exc:
        print(f'Database check failed (MySQL code {exc.args[0]}). Check backend configuration and grants.')
        sys.exit(1)
    except Exception as exc:
        from fastapi import HTTPException
        if isinstance(exc, HTTPException):
            print(exc.detail)
            sys.exit(1)
        raise
