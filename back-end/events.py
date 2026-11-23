from collections import defaultdict
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import HTTPException

TZ = ZoneInfo('Asia/Bangkok')
UTC = timezone.utc
from schema import EVENT_TABLES as TABLES, available_events
from parking_capacity import vehicle_category



def selected_types(params, available=None):
    value = params.get('types') or params.get('type', 'all')
    result = list(available if available is not None else TABLES) if value in ('all', 'summary') else list(dict.fromkeys(value.split(',')))
    if not result or any(t not in TABLES for t in result):
        raise HTTPException(422, 'ประเภทข้อมูลไม่ถูกต้อง')
    if available is not None and any(t not in available for t in result):
        raise HTTPException(409, 'ระบบนี้ยังไม่มีข้อมูลสำหรับประเภทที่เลือก')
    return result


def parse_date(value, end=False):
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=TZ)
        if len(value) == 10 and end:
            dt += timedelta(days=1)
        return dt.astimezone(UTC)
    except ValueError:
        raise HTTPException(422, 'วันที่ไม่ถูกต้อง')


def bounds(params, now=None, data_range=None):
    now = now or datetime.now(TZ)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    period = params.get('range', 'day')
    if period == 'all':
        first = as_utc(data_range['from']).astimezone(TZ) if data_range and data_range.get('from') else today
        last = as_utc(data_range['to']).astimezone(TZ) if data_range and data_range.get('to') else today
        return first.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC), (last.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)).astimezone(UTC)
    if period not in ('hour', 'day', '7d', '14d', '1m', '3m', 'week', 'month', 'year', 'custom'):
        raise HTTPException(422, 'ช่วงเวลาไม่ถูกต้อง')
    if period == 'hour' and not params.get('from') and not params.get('to'):
        return (now - timedelta(hours=1)).astimezone(UTC), now.astimezone(UTC)
    days = {'hour': 1, 'day': 1, '7d': 7, '14d': 14, '1m': 30, '3m': 90, 'week': 7, 'month': 30, 'year': 365, 'custom': 1}[period]
    start = parse_date(params['from']) if params.get('from') else (today - timedelta(days=days - 1)).astimezone(UTC)
    if params.get('to'):
        end = parse_date(params['to'], end=True)
    elif params.get('from'):
        end = start + timedelta(days=days)
    else:
        end = (today + timedelta(days=1)).astimezone(UTC)
    if end <= start or end - start > timedelta(days=3660):
        raise HTTPException(422, 'ช่วงวันที่ไม่ถูกต้องหรือยาวเกิน 10 ปี')
    return start, end


def clock_filter(params):
    try:
        start = time.fromisoformat(params.get('tfrom', '00:00'))
        end = time.fromisoformat(params.get('tto', '23:59:59.999999'))
        # UI sends HH:mm; include the complete last minute.
        if len(params.get('tto', '')) == 5:
            end = end.replace(second=59, microsecond=999999)
        if start > end:
            raise ValueError()
        return start, end
    except ValueError:
        raise HTTPException(422, 'ช่วงเวลาในแต่ละวันไม่ถูกต้อง')


def as_utc(value):
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace('Z', '+00:00'))
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def normalize_direction(value):
    value = str(value or '').strip().lower()
    return 'in' if value in ('in', 'incoming', 'เข้า') else 'out' if value in ('out', 'outgoing', 'ออก') else None


def iso(value):
    return as_utc(value).isoformat().replace('+00:00', 'Z')


def comparison_category(params):
    category = params.get('category', 'all')
    if category not in ('all', 'cars', 'motorcycles'):
        raise HTTPException(422, 'ประเภทรถไม่ถูกต้อง')
    if category != 'all' and selected_types(params) != ['vehicle_count']:
        raise HTTPException(422, 'ตัวกรองประเภทรถใช้กับการนับรถเท่านั้น')
    return category


def event_extent(conn, params):
    """Available source dates, independent of the selected time window."""
    first, last = None, None
    category = comparison_category(params)
    direction = params.get('dir', '')
    if direction not in ('', 'in', 'out'):
        raise HTTPException(422, 'ทิศทางไม่ถูกต้อง')
    names = [name for name in params.get('cameras', '').split(',') if name]
    with conn.cursor() as cursor:
        for kind in selected_types(params, available_events(cursor)):
            table, stamp = TABLES[kind]
            cursor.execute(f'SHOW COLUMNS FROM `{table}`')
            columns = {row['Field'] for row in cursor.fetchall()}
            if direction and 'direction' not in columns:
                continue
            sql = f'SELECT MIN(e.`{stamp}`) AS first_event, MAX(e.`{stamp}`) AS last_event FROM `{table}` e JOIN cameras c ON c.id=e.camera_id WHERE 1=1'
            values = []
            allowed = params.get('_allowed_camera_ids')
            if isinstance(allowed,list):
                sql += ' AND e.camera_id IN ('+','.join(['%s']*len(allowed))+')' if allowed else ' AND 1=0'
                values.extend(allowed)
            if direction:
                sql += ' AND LOWER(TRIM(e.direction))=%s'
                values.append(direction)
            if names:
                sql += ' AND c.camera_name IN (' + ','.join(['%s'] * len(names)) + ')'
                values.extend(names)
            if category != 'all':
                sql = sql.replace('SELECT MIN(', 'SELECT e.vehicle_type, MIN(', 1) + ' GROUP BY e.vehicle_type'
            cursor.execute(sql, values)
            for row in cursor.fetchall():
                if category != 'all' and vehicle_category(row['vehicle_type']) != category:
                    continue
                if row['first_event'] is not None:
                    start, end = as_utc(row['first_event']), as_utc(row['last_event'])
                    first = min(first, start) if first else start
                    last = max(last, end) if last else end
    return {'from': iso(first) if first else None, 'to': iso(last) if last else None}


def read_events(conn, params, start, end):
    selected_types(params)  # Validate before database work.
    category = comparison_category(params)
    tfrom, tto = clock_filter(params)
    direction = params.get('dir', '')
    if direction not in ('', 'in', 'out'):
        raise HTTPException(422, 'ทิศทางไม่ถูกต้อง')
    camera_names = [x for x in params.get('cameras', '').split(',') if x]
    rows = []
    with conn.cursor() as cursor:
        types = selected_types(params, available_events(cursor))
        for kind in types:
            table, stamp = TABLES[kind]
            cursor.execute(f'SHOW COLUMNS FROM `{table}`')
            columns = {r['Field'] for r in cursor.fetchall()}
            if direction and 'direction' not in columns:
                continue
            # Only identifiers from TABLES are interpolated; user data is parameterized.
            sql = f'SELECT e.*, c.camera_name AS camera_name FROM `{table}` e JOIN cameras c ON c.id=e.camera_id WHERE e.`{stamp}` >= %s AND e.`{stamp}` < %s'
            values = [start.replace(tzinfo=None), end.replace(tzinfo=None)]
            allowed = params.get('_allowed_camera_ids')
            if isinstance(allowed,list):
                sql += ' AND e.camera_id IN ('+','.join(['%s']*len(allowed))+')' if allowed else ' AND 1=0'
                values.extend(allowed)
            if direction:
                sql += ' AND LOWER(TRIM(e.direction))=%s'
                values.append(direction)
            if camera_names:
                sql += ' AND c.camera_name IN (' + ','.join(['%s'] * len(camera_names)) + ')'
                values.extend(camera_names)
            cursor.execute(sql, values)
            for row in cursor.fetchall():
                if category != 'all' and vehicle_category(row.get('vehicle_type')) != category:
                    continue
                dt = as_utc(row[stamp])
                if not tfrom <= dt.astimezone(TZ).time() <= tto:
                    continue
                row['id'] = f'{kind}:{row["id"]}'
                row['type'] = kind
                row['counted_at'] = iso(dt)
                row['camera_id'] = str(row['camera_id'])
                row['direction'] = normalize_direction(row.get('direction'))
                row['confidence'] = row.get('confidence', row.get('person_confidence', row.get('detection_confidence')))
                rows.append(row)
    return sorted(rows, key=lambda row: (as_utc(row['counted_at']), row['id']), reverse=True)


def summarize(rows, params, start, end, recent):
    def counts():
        return {'in': 0, 'out': 0, 'total': 0}

    def increment(bucket, row):
        bucket['total'] += 1
        if row.get('direction') in ('in', 'out'):
            bucket[row['direction']] += 1

    bucket = params.get('bucket', 'auto')
    if bucket not in ('auto', 'day', 'hour') or (bucket == 'hour' and end-start > timedelta(days=1)):
        raise HTTPException(422, 'รูปแบบการแบ่งช่วงกราฟไม่ถูกต้อง')
    minutes = params.get('range') == 'hour' and bucket == 'auto'
    hourly = bucket == 'hour' or (bucket == 'auto' and end-start <= timedelta(days=1))
    fmt = '%H:%M' if minutes else '%H:00' if hourly else '%Y-%m-%d'
    series, by_type, per_camera = {}, defaultdict(counts), defaultdict(counts)
    step = timedelta(minutes=1) if minutes else timedelta(hours=1) if hourly else timedelta(days=1)
    cursor = start.astimezone(TZ).replace(second=0, microsecond=0)
    if not minutes:
        cursor = cursor.replace(minute=0)
    while cursor < end.astimezone(TZ):
        series[cursor.strftime(fmt)] = counts()
        cursor += step
    totals = counts()
    for row in rows:
        increment(totals, row)
        label = as_utc(row['counted_at']).astimezone(TZ).strftime(fmt)
        increment(series.setdefault(label, counts()), row)
        kind = row['type']
        category = row.get({'people_count': 'gender', 'vehicle_model': 'vehicle_model', 'vehicle_color': 'vehicle_color', 'license_plate': 'plate_province'}.get(kind, 'vehicle_type')) or 'ไม่ระบุ'
        increment(by_type[category], row)
        increment(per_camera[row['camera_name']], row)
    return {
        'type': params.get('type', 'all'), 'range': params.get('range', 'day'),
        'updatedAt': iso(datetime.now(UTC)), 'total': totals['total'],
        'inCount': totals['in'], 'outCount': totals['out'],
        'neutral': totals['total'] - totals['in'] - totals['out'],
        'series': [dict(label=k, **v) for k, v in series.items()],
        'byType': [dict(type=k, **v) for k, v in by_type.items()],
        'perCamera': [dict(cameraName=k, **v) for k, v in per_camera.items()],
        'recent': rows[:recent], 'cameras': sorted(per_camera),
    }
