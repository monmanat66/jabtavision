from datetime import datetime
from typing import Any, Dict, Literal, Optional
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from counting_geometry import point, validate_geometry

TaskType = Literal['vehicle_count', 'people_count', 'vehicle_model', 'vehicle_color', 'license_plate']


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


def validate_config(config):
    import math
    limits = {'confidence': (0, 1, False), 'confidence_override': (0, 1, False),
              'imgsz': (1, 8192, True), 'imgsz_override': (1, 8192, True),
              'process_every': (1, 1000000, True), 'line_percent': (0, 100, True)}
    for key, (low, high, integer) in limits.items():
        if key in config:
            value = config[key]
            if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or not low <= value <= high or (integer and int(value) != value):
                raise ValueError(f'{key} must be between {low} and {high}')
    for key in ('detect_gender', 'count_direction', 'save_image', 'ocr_enabled'):
        if key in config and not isinstance(config[key], bool):
            raise ValueError(f'{key} must be boolean')
    validate_geometry(config)
    return config


class CountingLine(StrictModel):
    percent: int = Field(default=55, ge=0, le=100)
    in_direction: Literal['LEFT_TO_RIGHT', 'RIGHT_TO_LEFT', 'TOP_TO_BOTTOM', 'BOTTOM_TO_TOP', 'NEGATIVE_TO_POSITIVE', 'POSITIVE_TO_NEGATIVE']
    enabled: Optional[bool] = None
    mode: Literal['axis', 'segment'] = 'axis'
    line_start: Optional[list[float]] = None
    line_end: Optional[list[float]] = None
    roi_polygon: list[list[float]] = Field(default_factory=list, max_length=16)

    @field_validator('line_start','line_end',mode='before')
    @classmethod
    def valid_point(cls,value):
        return list(point(value)) if value is not None else None

    @field_validator('roi_polygon',mode='before')
    @classmethod
    def valid_polygon_points(cls,value):
        if not isinstance(value,list): raise ValueError('ROI must be a list')
        return [list(point(p)) for p in value]

    @model_validator(mode='after')
    def valid_line(self):
        if self.mode=='segment':
            validate_geometry({'line_orientation':'segment','line_start':self.line_start,'line_end':self.line_end,'roi_polygon':self.roi_polygon,'in_direction':self.in_direction})
        elif self.in_direction in ('NEGATIVE_TO_POSITIVE','POSITIVE_TO_NEGATIVE'):
            raise ValueError('oriented side requires a segment')
        return self


class CameraCreate(StrictModel):
    counting_line: Optional[CountingLine] = None
    name: str = Field(min_length=1, max_length=255)
    location: str = Field(default='', max_length=255)
    enabled: bool = True
    rtsp_url: str = Field(min_length=1, max_length=2048)

    description: str = Field(default='', max_length=255)
    line_x_percent: int = Field(default=55, ge=0, le=100)
    line_position_percent: int = Field(default=55, ge=0, le=100)
    process_every: int = Field(default=5, ge=1, le=1000000)
    confidence: float = Field(default=0.45, ge=0, le=1)
    imgsz: int = Field(default=416, ge=1, le=8192)

    @field_validator('rtsp_url')
    @classmethod
    def validate_rtsp(cls, value):
        parsed = urlsplit(value)
        if parsed.scheme not in ('rtsp', 'rtsps') or not parsed.hostname:
            raise ValueError('ต้องเป็น RTSP URL ที่ถูกต้อง')
        return value


class CameraFields(StrictModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=255)
    location: Optional[str] = Field(default=None, max_length=255)
    enabled: Optional[bool] = None
    rtsp_url: Optional[str] = Field(default=None, min_length=1, max_length=2048)

    description: Optional[str] = Field(default=None, max_length=255)
    line_x_percent: Optional[int] = Field(default=None, ge=0, le=100)
    line_position_percent: Optional[int] = Field(default=None, ge=0, le=100)
    process_every: Optional[int] = Field(default=None, ge=1, le=1000000)
    confidence: Optional[float] = Field(default=None, ge=0, le=1)
    imgsz: Optional[int] = Field(default=None, ge=1, le=8192)

    @field_validator('rtsp_url')
    @classmethod
    def validate_rtsp(cls, value):
        return CameraCreate.validate_rtsp(value) if value is not None else value

    @field_validator('name', 'location', 'enabled', 'rtsp_url', 'description', 'line_x_percent', 'line_position_percent', 'process_every', 'confidence', 'imgsz')
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError('ห้ามส่ง null')
        return value


class CameraPatch(StrictModel):
    counting_line: Optional[CountingLine] = None
    id: str = Field(min_length=1, max_length=64)
    patch: CameraFields


class TaskCreate(StrictModel):
    camera_id: str = Field(min_length=1, max_length=64)
    task_type: TaskType
    enabled: bool = True
    config: Dict[str, Any] = Field(default_factory=dict)

    @field_validator('config')
    @classmethod
    def validate_settings(cls, value):
        return validate_config(value)


class EventCreate(StrictModel):
    type: TaskType = 'vehicle_count'
    camera_id: str = Field(min_length=1, max_length=64)
    counted_at: Optional[datetime] = None
    direction: Optional[Literal['in', 'out']] = None
    track_id: Optional[int] = None
    confidence: Optional[float] = Field(default=None, ge=0, le=1)
    vehicle_type: str = Field(default='', max_length=100)
    gender: str = Field(default='', max_length=20)
    vehicle_model: str = Field(default='', max_length=120)
    vehicle_color: str = Field(default='', max_length=80)
    plate_text: str = Field(default='', max_length=50)
    plate_province: str = Field(default='', max_length=100)


class SubuserCreate(StrictModel):
    username: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=8, max_length=256)
    name: str = Field(default='', max_length=120)


class AssignmentCreate(StrictModel):
    camera_task_id: str = Field(pattern=r'^[1-9][0-9]*$')
    model_id: str = Field(pattern=r'^[1-9][0-9]*$')
    enabled: bool = True
    priority: int = Field(default=100, ge=0, le=2147483647)
    config: Dict[str, Any] = Field(default_factory=dict)

    @field_validator('config')
    @classmethod
    def validate_settings(cls, value):
        return validate_config(value)


class AssignmentFields(StrictModel):
    enabled: Optional[bool] = None
    priority: Optional[int] = Field(default=None, ge=0, le=2147483647)
    config: Optional[Dict[str, Any]] = None

    @field_validator('config')
    @classmethod
    def validate_settings(cls, value):
        return validate_config(value) if value is not None else value

    @field_validator('enabled', 'priority', 'config')
    @classmethod
    def reject_null(cls, value):
        if value is None:
            raise ValueError('ห้ามส่ง null')
        return value


class AssignmentPatch(StrictModel):
    id: str = Field(pattern=r'^[1-9][0-9]*$')
    patch: AssignmentFields
