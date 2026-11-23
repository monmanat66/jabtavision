"""Site-wide vehicle balance from a calibrated baseline and boundary cameras."""
import json
import os
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import List, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, field_validator, model_validator
from db import connection
from events import as_utc, iso, TZ, normalize_direction
from models import StrictModel
from parking_capacity import CAR_CAPACITY, MOTORCYCLE_CAPACITY, vehicle_category

SETTINGS_FILE = Path(os.getenv('OCCUPANCY_SETTINGS_FILE', Path(__file__).with_name('data') / 'occupancy.json'))


class OccupancyCalibration(StrictModel):
    category: Literal['cars', 'motorcycles']
    at: datetime
    adjustment: int = Field(ge=-1000000, le=1000000)
    observed_count: int = Field(ge=0, le=CAR_CAPACITY)

    @field_validator('at')
    @classmethod
    def aware_timestamp(cls, value):
        if value.tzinfo is None: raise ValueError('calibration requires timezone')
        return value.astimezone(timezone.utc)

    @model_validator(mode='after')
    def valid_capacity(self):
        if self.category == 'motorcycles' and self.observed_count > MOTORCYCLE_CAPACITY:
            raise ValueError('motorcycle calibration exceeds capacity')
        return self


class OccupancySettings(StrictModel):
    baseline_count: int = Field(ge=0, le=1000000)
    baseline_motorcycle_count: int = Field(default=0, ge=0, le=MOTORCYCLE_CAPACITY)
    baseline_at: datetime
    camera_ids: List[str] = Field(min_length=1, max_length=200)
    reversed_camera_ids: List[str] = Field(default_factory=list, max_length=200)
    confirmed: bool = False
    reset_daily: bool = False
    calibrations: List[OccupancyCalibration] = Field(default_factory=list, max_length=1000)

    @field_validator('baseline_at')
    @classmethod
    def time_has_zone(cls, value):
        if value.tzinfo is None:
            raise ValueError('baseline_at requires a timezone')
        return value.astimezone(timezone.utc)

    @field_validator('camera_ids', 'reversed_camera_ids')
    @classmethod
    def valid_ids(cls, values):
        if any(not value.isdigit() or int(value) <= 0 for value in values):
            raise ValueError('invalid camera ID')
        return list(dict.fromkeys(str(int(value)) for value in values))

    @model_validator(mode='after')
    def reversed_are_selected(self):
        if not self.reset_daily and self.baseline_count > CAR_CAPACITY:
            raise ValueError('car baseline exceeds site capacity')
        if not set(self.reversed_camera_ids) <= set(self.camera_ids):
            raise ValueError('reversed camera must be selected')
        return self


def read_settings():
    if not SETTINGS_FILE.exists():
        return None
    try:
        return OccupancySettings.model_validate_json(SETTINGS_FILE.read_text())
    except (ValueError, OSError):
        raise HTTPException(503, 'อ่านการตั้งค่ายอดรถคงเหลือไม่สำเร็จ')


def write_settings(settings):
    temporary = None
    try:
        SETTINGS_FILE.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', dir=SETTINGS_FILE.parent, delete=False) as handle:
            temporary = handle.name
            os.chmod(temporary, 0o600)
            handle.write(settings.model_dump_json(indent=2))
        os.replace(temporary, SETTINGS_FILE)
    except OSError:
        raise HTTPException(503, 'บันทึกการตั้งค่ายอดรถคงเหลือไม่สำเร็จ')
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)


def calculate(conn, settings, now=None):
    now = as_utc(now or datetime.now(timezone.utc))
    if not settings.reset_daily and settings.baseline_at > now:
        raise HTTPException(409, 'เวลาอ้างอิงยอดรถอยู่ในอนาคต กรุณาตรวจสอบการตั้งค่า')
    midnight = now.astimezone(TZ).replace(hour=0, minute=0, second=0, microsecond=0)
    start = midnight.astimezone(timezone.utc) if settings.reset_daily else settings.baseline_at
    baseline = 0 if settings.reset_daily else settings.baseline_count
    comparison = '>=' if settings.reset_daily else '>'
    with conn.cursor() as cursor:
        placeholders = ','.join(['%s'] * len(settings.camera_ids))
        # Include historical events even when a selected camera is later disabled.
        cursor.execute(f'SELECT camera_id, UPPER(TRIM(direction)) AS direction, vehicle_type, COUNT(*) AS n, MAX(counted_at) AS last_event_at FROM vehicle_count_events WHERE counted_at {comparison} %s AND counted_at <= %s AND camera_id IN ({placeholders}) GROUP BY camera_id,UPPER(TRIM(direction)),vehicle_type',
                       (start.replace(tzinfo=None), now.replace(tzinfo=None), *settings.camera_ids))
        rows = cursor.fetchall()
        cursor.execute(f'SELECT id,camera_name,enabled FROM cameras WHERE id IN ({placeholders}) ORDER BY id', tuple(settings.camera_ids))
        cameras = [dict(id=str(r['id']), name=r['camera_name'], enabled=bool(r['enabled'])) for r in cursor.fetchall()]
    incoming, outgoing, unknown, last = 0, 0, 0, None
    per_camera = {c['id']: dict(cameraId=c['id'], cameraName=c['name'], enabled=c['enabled'], inCount=0, outCount=0, unknownCount=0, netCount=0, lastEventAt=None, reversed=c['id'] in settings.reversed_camera_ids) for c in cameras}
    categories = {key: dict(inCount=0, outCount=0, unknownCount=0) for key in ('cars','motorcycles','unclassified')}
    reversed_ids = set(settings.reversed_camera_ids)
    for row in rows:
        direction = normalize_direction(row['direction'])
        category = categories[vehicle_category(row['vehicle_type'])]
        detail = per_camera.get(str(row['camera_id']))
        if direction in ('in', 'out'):
            is_in = direction == 'in'
            if str(row['camera_id']) in reversed_ids:
                is_in = not is_in
            if is_in:
                incoming += int(row['n'])
                category['inCount'] += int(row['n'])
                if detail: detail['inCount'] += int(row['n'])
            else:
                outgoing += int(row['n'])
                category['outCount'] += int(row['n'])
                if detail: detail['outCount'] += int(row['n'])
        else:
            unknown += int(row['n'])
            category['unknownCount'] += int(row['n'])
            if detail: detail['unknownCount'] += int(row['n'])
        if row['last_event_at'] is not None:
            stamp = as_utc(row['last_event_at'])
            last = max(last, stamp) if last else stamp
            if detail:
                previous = as_utc(detail['lastEventAt']) if detail['lastEventAt'] else None
                detail['lastEventAt'] = iso(max(previous, stamp) if previous else stamp)
    for detail in per_camera.values():
        detail['netCount'] = detail['inCount'] - detail['outCount']
    adjustments = {'cars': 0, 'motorcycles': 0}
    for calibration in settings.calibrations:
        if start <= calibration.at <= now:
            adjustments[calibration.category] += calibration.adjustment
    motorcycle_baseline = 0 if settings.reset_daily else settings.baseline_motorcycle_count
    baseline += adjustments['cars']
    motorcycle_baseline += adjustments['motorcycles']
    net = baseline + motorcycle_baseline + incoming - outgoing
    missing = len(cameras) != len(settings.camera_ids)
    for key, capacity, initial in [('cars', CAR_CAPACITY, baseline), ('motorcycles', MOTORCYCLE_CAPACITY, motorcycle_baseline)]:
        item = categories[key]
        raw = initial + item['inCount'] - item['outCount']
        bounded = min(capacity, max(0, raw))
        item.update(capacity=capacity, baselineUsed=initial, calibrationAdjustment=adjustments[key], netCount=raw, estimatedCount=bounded,
                    availableCount=None if raw < 0 or item['unknownCount'] or missing else capacity-bounded,
                    deficitCount=max(0,-raw), overCapacityCount=max(0,raw-capacity),
                    needsReview=raw < 0 or raw > capacity or item['unknownCount'] > 0 or missing)
    unidentified = sum(categories['unclassified'].values())
    if unidentified:
        for key in ('cars', 'motorcycles'):
            categories[key]['availableCount'] = None
            categories[key]['needsReview'] = True
    return {'configured': True, 'estimatedCount': min(CAR_CAPACITY+MOTORCYCLE_CAPACITY,max(0, net)), 'netCount': net,
            'byCategory': categories, 'unclassifiedCount': unidentified,
            'inCount': incoming, 'outCount': outgoing, 'unknownCount': unknown,
            'needsReview': any(categories[k]['needsReview'] for k in ('cars','motorcycles')) or unidentified > 0,
            'missingCameras': missing, 'lastEventAt': iso(last) if last else None,
            'accountingMode': 'daily_net' if settings.reset_daily else 'continuous',
            'perCamera': list(per_camera.values()), 'deficitCount': max(0, -net),
            'resetDaily': settings.reset_daily, 'periodStart': iso(start), 'baselineUsed': baseline+motorcycle_baseline,
            'nextResetAt': iso((midnight + timedelta(days=1)).astimezone(timezone.utc)) if settings.reset_daily else None,
            'updatedAt': iso(now), 'settings': json.loads(settings.model_dump_json()), 'cameras': cameras}


def make_router(require_key):
    router = APIRouter(prefix='/api/occupancy', dependencies=[Depends(require_key)])

    @router.get('')
    def read():
        settings = read_settings()
        if settings is None:
            return {'configured': False, 'updatedAt': iso(datetime.now(timezone.utc))}
        with connection() as conn:
            return calculate(conn, settings)

    @router.post('')
    def configure(body: OccupancySettings):
        if not body.reset_daily and body.baseline_at > datetime.now(timezone.utc):
            raise HTTPException(422, 'เวลาอ้างอิงต้องไม่อยู่ในอนาคต')
        with connection() as conn, conn.cursor() as cursor:
            cursor.execute('SELECT id FROM cameras WHERE id IN (' + ','.join(['%s'] * len(body.camera_ids)) + ')', tuple(body.camera_ids))
            if {str(row['id']) for row in cursor.fetchall()} != set(body.camera_ids):
                raise HTTPException(422, 'ไม่พบกล้องบางตัว กรุณาเลือกรายการใหม่')
        current = read_settings()
        if current and 'calibrations' not in body.model_fields_set:
            keys = ('baseline_count','baseline_motorcycle_count','baseline_at','camera_ids','reversed_camera_ids','reset_daily')
            if all(getattr(body,key)==getattr(current,key) for key in keys):
                body = body.model_copy(update={'calibrations': current.calibrations})
        write_settings(body)
        return {'ok': True}

    return router
