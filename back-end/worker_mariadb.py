import os

import logging
import signal
import sys
import threading
import time
import json
from datetime import datetime, timezone
from typing import Any

import cv2
import pymysql
import torch
from dotenv import load_dotenv
from pymysql.connections import Connection
from pymysql.cursors import DictCursor
from ultralytics import YOLO
from counting_geometry import CrossingGate, validate_geometry
from rtsp_monitor import RtspMonitor
from worker_heartbeat import WorkerHeartbeat


# ============================================================
# Environment
# ============================================================

load_dotenv()

DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_NAME = os.getenv("DB_NAME", "vehicle_ai")
DB_USER = os.getenv("DB_USER", "vehicle_ai_worker")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_CHARSET = os.getenv("DB_CHARSET", "utf8mb4")

# Get base directory for models
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")

MODEL_PATHS = {
    "vehicle": os.getenv(
        "VEHICLE_MODEL_PATH",
        os.path.join(MODELS_DIR, "vehicle_best.pt"),
    ),
    "person": os.getenv(
        "PERSON_MODEL_PATH",
        os.path.join(MODELS_DIR, "person_best.pt"),
    ),
    "gender": os.getenv(
        "GENDER_MODEL_PATH",
        os.path.join(MODELS_DIR, "gender_best.pt"),
    ),
    "license_plate": os.getenv(
        "LICENSE_PLATE_MODEL_PATH",
        os.path.join(MODELS_DIR, "thlicense_best.pt"),
    ),
}

# ============================================================
# CPU tuning
# ============================================================
# ปิด NNPACK เพราะ CPU/VM นี้ไม่รองรับ
torch.backends.nnpack.set_flags(False)

# เปิด MKLDNN/oneDNN สำหรับ CPU inference
if torch.backends.mkldnn.is_available():
    torch.backends.mkldnn.enabled = True

# ปรับค่าได้จากไฟล์ .env
CPU_THREADS = max(1, int(os.getenv("CPU_THREADS", "3")))
CPU_INTEROP_THREADS = max(1, int(os.getenv("CPU_INTEROP_THREADS", "1")))
MAX_CONCURRENT_INFERENCE = max(
    1,
    int(os.getenv("MAX_CONCURRENT_INFERENCE", "3")),
)

# จำกัดจำนวน thread ของไลบรารี เพื่อป้องกัน CPU oversubscription
os.environ.setdefault("OMP_NUM_THREADS", str(CPU_THREADS))
os.environ.setdefault("MKL_NUM_THREADS", str(CPU_THREADS))
os.environ.setdefault("OPENBLAS_NUM_THREADS", str(CPU_THREADS))
os.environ.setdefault("NUMEXPR_NUM_THREADS", str(CPU_THREADS))

torch.set_num_threads(CPU_THREADS)
try:
    torch.set_num_interop_threads(CPU_INTEROP_THREADS)
except RuntimeError:
    # อาจถูกกำหนดไปแล้วโดย PyTorch
    pass

cv2.setNumThreads(1)

# จำกัดจำนวนกล้องที่ทำ inference พร้อมกัน
inference_semaphore = threading.Semaphore(MAX_CONCURRENT_INFERENCE)

# การบันทึกฐานข้อมูล
FLUSH_SECONDS = 5
FLUSH_BATCH_SIZE = 5
MAX_EVENT_QUEUE_SIZE = 1000

# การทำงานของระบบ
CAMERA_REFRESH_SECONDS = 30
CONFIG_REFRESH_SECONDS = 60
STATUS_PRINT_SECONDS = 10
RECONNECT_SECONDS = 3

# ล้างข้อมูล Track ที่ไม่จำเป็นทุกกี่เฟรม
TRACK_CACHE_CLEANUP_FRAMES = 3000


# ============================================================
# Global state
# ============================================================

shutdown_event = threading.Event()

# เก็บ Thread ที่กำลังทำงาน
camera_workers: dict[str, dict[str, Any]] = {}
workers_lock = threading.Lock()


# ============================================================
# Logging
# ============================================================

def setup_main_logger() -> logging.Logger:
    os.makedirs("logs", exist_ok=True)

    logger = logging.getLogger("manager")
    logger.setLevel(logging.INFO)

    formatter = logging.Formatter(
        "%(asctime)s | %(threadName)s | %(levelname)s | %(message)s"
    )

    file_handler = logging.FileHandler(
        os.path.join("logs", "worker_manager.log"),
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(formatter)

    if not logger.handlers:
        logger.addHandler(file_handler)
        logger.addHandler(console_handler)

    return logger


def setup_camera_logger(camera_name: str) -> logging.Logger:
    os.makedirs("logs", exist_ok=True)

    logger = logging.getLogger(f"camera.{camera_name}")
    logger.setLevel(logging.INFO)

    formatter = logging.Formatter(
        "%(asctime)s | %(threadName)s | %(levelname)s | %(message)s"
    )

    file_handler = logging.FileHandler(
        os.path.join("logs", f"{camera_name}.log"),
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)

    console_handler = logging.StreamHandler(sys.stdout)
    console_handler.setFormatter(formatter)

    if not logger.handlers:
        logger.addHandler(file_handler)
        logger.addHandler(console_handler)

    return logger


main_logger = setup_main_logger()


# ============================================================
# Shutdown
# ============================================================

def handle_shutdown(signum: int, frame: Any) -> None:
    main_logger.warning("ได้รับคำสั่งหยุดโปรแกรม")
    shutdown_event.set()

    with workers_lock:
        for worker in camera_workers.values():
            worker["stop_event"].set()


signal.signal(signal.SIGINT, handle_shutdown)
signal.signal(signal.SIGTERM, handle_shutdown)


# ============================================================
# MariaDB
# ============================================================

def create_db_connection() -> Connection:
    """สร้างการเชื่อมต่อ MariaDB ใหม่สำหรับแต่ละ Thread"""
    if not DB_PASSWORD:
        raise RuntimeError("ไม่พบ DB_PASSWORD ในไฟล์ .env")

    return pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        database=DB_NAME,
        charset=DB_CHARSET,
        cursorclass=DictCursor,
        autocommit=True,
        connect_timeout=10,
        read_timeout=30,
        write_timeout=30,
    )


def ensure_db_connection(connection: Connection | None) -> Connection:
    """ตรวจสอบ connection และเชื่อมใหม่เมื่อ connection หลุด"""
    if connection is None:
        return create_db_connection()

    try:
        connection.ping()
        return connection
    except Exception:
        try:
            connection.close()
        except Exception:
            pass
        return create_db_connection()


def load_enabled_cameras(
    connection: Connection,
) -> list[dict[str, Any]]:
    connection = ensure_db_connection(connection)

    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT *
            FROM cameras
            WHERE enabled = 1
            ORDER BY id
            """
        )
        return list(cursor.fetchall())


def load_enabled_tasks(
    connection: Connection,
    camera_id: int,
) -> list[dict[str, Any]]:
    """โหลดงานที่เปิดใช้งานทั้งหมดสำหรับกล้อง"""
    connection = ensure_db_connection(connection)

    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT *
            FROM camera_tasks
            WHERE camera_id = %s
              AND enabled = 1
            ORDER BY id
            """,
            (camera_id,),
        )
        return list(cursor.fetchall())


def load_vehicle_task(
    connection: Connection,
    camera_id: int,
) -> dict[str, Any] | None:
    connection = ensure_db_connection(connection)

    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT *
            FROM camera_tasks
            WHERE camera_id = %s
              AND task_type = 'vehicle_count'
              AND enabled = 1
            ORDER BY id
            LIMIT 1
            """,
            (camera_id,),
        )
        return cursor.fetchone()


def load_camera_by_id(
    connection: Connection,
    camera_id: int,
) -> dict[str, Any] | None:
    connection = ensure_db_connection(connection)

    with connection.cursor() as cursor:
        cursor.execute(
            """
            SELECT *
            FROM cameras
            WHERE id = %s
            LIMIT 1
            """,
            (camera_id,),
        )
        return cursor.fetchone()


def load_active_camera_configs(
    connection: Connection,
) -> dict[str, dict[str, Any]]:
    active_cameras: dict[str, dict[str, Any]] = {}

    cameras = load_enabled_cameras(connection)

    for camera in cameras:
        tasks = load_enabled_tasks(
            connection,
            int(camera["id"]),
        )

        if not tasks:
            continue

        config = build_runtime_config(camera, tasks)
        active_cameras[config["camera_name"]] = config

    return active_cameras


def _flush_batch(
    connection: Connection,
    sql: str,
    rows: list[tuple[Any, ...]],
    event_queue: list[dict[str, Any]],
    logger: logging.Logger,
    table_name: str,
) -> tuple[Connection, list[dict[str, Any]]]:
    if not rows:
        return connection, []

    try:
        connection = ensure_db_connection(connection)
        with connection.cursor() as cursor:
            cursor.executemany(sql, rows)

        logger.info(
            "บันทึก MariaDB ตาราง %s สำเร็จ %d รายการ",
            table_name,
            len(rows),
        )
        return connection, []

    except Exception as error:
        logger.error(
            "บันทึก MariaDB ตาราง %s ไม่สำเร็จ: %s",
            table_name,
            error,
        )
        return connection, event_queue


def flush_events(
    connection: Connection,
    event_queue: list[dict[str, Any]],
    logger: logging.Logger,
) -> tuple[Connection, list[dict[str, Any]]]:
    rows = [
        (
            event["camera_id"],
            event["vehicle_type"],
            event.get("direction"),
            event.get("track_id"),
            event.get("confidence"),
            datetime.fromisoformat(event["counted_at"]) if isinstance(event["counted_at"], str) else event["counted_at"],
        )
        for event in event_queue
    ]

    return _flush_batch(
        connection,
        """
        INSERT INTO vehicle_count_events (
            camera_id,
            vehicle_type,
            direction,
            track_id,
            confidence,
            counted_at
        )
        VALUES (%s, %s, %s, %s, %s, %s)
        """,
        rows,
        event_queue,
        logger,
        "vehicle_count_events",
    )


def flush_person_events(
    connection: Connection,
    event_queue: list[dict[str, Any]],
    logger: logging.Logger,
) -> tuple[Connection, list[dict[str, Any]]]:
    rows = [
        (
            event["camera_id"],
            event.get("track_id"),
            event.get("gender"),
            event.get("direction"),
            event.get("gender_confidence"),
            event["person_confidence"],
            datetime.fromisoformat(event["detected_at"]) if isinstance(event["detected_at"], str) else event["detected_at"],
        )
        for event in event_queue
    ]

    return _flush_batch(
        connection,
        """
        INSERT INTO people_detection_events (
            camera_id,
            track_id,
            gender,
            direction,
            gender_confidence,
            person_confidence,
            detected_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """,
        rows,
        event_queue,
        logger,
        "people_detection_events",
    )


def flush_plate_events(
    connection: Connection,
    event_queue: list[dict[str, Any]],
    logger: logging.Logger,
) -> tuple[Connection, list[dict[str, Any]]]:
    rows = [
        (
            event["camera_id"],
            event.get("track_id"),
            event.get("plate_text"),
            event.get("plate_province"),
            event.get("plate_count", 1),
            event["detection_confidence"],
            event.get("ocr_confidence"),
            event.get("image_path"),
            datetime.fromisoformat(event["detected_at"]) if isinstance(event["detected_at"], str) else event["detected_at"],
        )
        for event in event_queue
    ]

    return _flush_batch(
        connection,
        """
        INSERT INTO license_plate_events (
            camera_id,
            track_id,
            plate_text,
            plate_province,
            plate_count,
            detection_confidence,
            ocr_confidence,
            image_path,
            detected_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """,
        rows,
        event_queue,
        logger,
        "license_plate_events",
    )


# ============================================================
# Configuration
# ============================================================

def build_runtime_config(
    camera: dict[str, Any],
    tasks: list[dict[str, Any]],
) -> dict[str, Any]:
    merged_config: dict[str, Any] = {}
    task_types: list[str] = []

    for task in tasks:
        task_type = str(task.get("task_type", "")).strip()
        if task_type:
            task_types.append(task_type)

        task_config = task.get("config") or {}
        if isinstance(task_config, str):
            try:
                task_config = json.loads(task_config)
            except json.JSONDecodeError:
                task_config = {}

        if isinstance(task_config, dict):
            merged_config.update(task_config)

    task_type_value = ",".join(sorted(set(task_types)))

    line_percent = int(
        merged_config.get(
            "line_percent",
            camera.get("line_position_percent") or 55,
        )
    )

    process_every = int(
        merged_config.get(
            "process_every",
            camera.get("process_every") or 8,
        )
    )

    confidence = float(
        merged_config.get(
            "confidence",
            camera.get("confidence") or 0.45,
        )
    )

    imgsz = int(
        merged_config.get(
            "imgsz",
            camera.get("imgsz") or 320,
        )
    )

    runtime = {
        "camera_id": int(camera["id"]),
        "camera_name": str(camera["camera_name"]),
        "rtsp_url": str(camera["rtsp_url"]),
        "task_type": task_type_value,

        "confidence": confidence,
        "iou": float(merged_config.get("iou", 0.50)),
        "imgsz": imgsz,
        "process_every": max(1, process_every),

        "line_orientation": str(
            merged_config.get("line_orientation", "vertical")
        ).lower(),

        "line_percent": max(1, min(99, line_percent)),

        "in_direction": str(
            merged_config.get(
                "in_direction",
                "LEFT_TO_RIGHT",
            )
        ).upper(),
    }
    for key in ('line_start','line_end','roi_polygon','line_hysteresis_percent','crossing_cooldown_seconds','track_max_gap_seconds'):
        if key in merged_config:
            runtime[key] = merged_config[key]
    validate_geometry(runtime)
    return runtime


def geometry_signature(config):
    keys = ('line_orientation','line_percent','in_direction','line_start','line_end','roi_polygon','line_hysteresis_percent','crossing_cooldown_seconds','track_max_gap_seconds')
    return json.dumps({key:config.get(key) for key in keys},sort_keys=True)


# ============================================================
# Camera
# ============================================================

def open_camera(
    rtsp_url: str,
    logger: logging.Logger,
) -> cv2.VideoCapture:
    logger.info("กำลังเชื่อมต่อ RTSP")

    cap = cv2.VideoCapture(
        rtsp_url,
        cv2.CAP_FFMPEG,
    )

    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

    # ใช้ได้ใน OpenCV บางเวอร์ชัน
    if hasattr(cv2, "CAP_PROP_OPEN_TIMEOUT_MSEC"):
        cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 10000)

    if hasattr(cv2, "CAP_PROP_READ_TIMEOUT_MSEC"):
        cap.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, 10000)

    return cap


def reconnect_camera(
    cap: cv2.VideoCapture | None,
    config: dict[str, Any],
    stop_event: threading.Event,
    logger: logging.Logger,
    monitor: RtspMonitor,
) -> cv2.VideoCapture | None:
    if cap is not None:
        try:
            cap.release()
        except Exception:
            pass

    while not shutdown_event.is_set() and not stop_event.is_set():
        try:
            cap = open_camera(config["rtsp_url"], logger)
        except Exception:
            monitor.failed("open_failed")
            logger.warning("RTSP_OPEN_FAILED retry_seconds=%d", RECONNECT_SECONDS)
            stop_event.wait(RECONNECT_SECONDS)
            continue

        if cap.isOpened():
            logger.info("เชื่อมต่อ RTSP สำเร็จ")
            return cap

        monitor.failed("open_failed")
        logger.warning(
            "เชื่อมต่อ RTSP ไม่สำเร็จ ลองใหม่ใน %d วินาที",
            RECONNECT_SECONDS,
        )

        cap.release()
        stop_event.wait(RECONNECT_SECONDS)

    return None


# ============================================================
# Counting
# ============================================================

def get_center(
    x1: int,
    y1: int,
    x2: int,
    y2: int,
) -> tuple[int, int]:
    return (
        int((x1 + x2) / 2),
        int((y1 + y2) / 2),
    )


def detect_crossing(
    previous_position: int | None,
    current_position: int,
    line_position: int,
    line_orientation: str,
    in_direction: str,
) -> str | None:
    if previous_position is None:
        return None

    if line_orientation == "horizontal":
        forward_direction = "TOP_TO_BOTTOM"
        reverse_direction = "BOTTOM_TO_TOP"
    else:
        forward_direction = "LEFT_TO_RIGHT"
        reverse_direction = "RIGHT_TO_LEFT"

    movement_direction: str | None = None

    if previous_position < line_position <= current_position:
        movement_direction = forward_direction

    elif previous_position > line_position >= current_position:
        movement_direction = reverse_direction

    if movement_direction is None:
        return None

    if movement_direction == in_direction:
        return "IN"

    return "OUT"


# ============================================================
# Camera Worker
# ============================================================

def run_camera_worker(
    initial_config: dict[str, Any],
    stop_event: threading.Event,
) -> None:
    camera_name = initial_config["camera_name"]
    logger = setup_camera_logger(camera_name)

    config = initial_config.copy()
    monitor = RtspMonitor(config["camera_id"], create_db_connection, logger)

    logger.info("เริ่ม Worker ของกล้อง %s", camera_name)

    # MariaDB connection แยกต่อ Thread
    db = create_db_connection()

    device: str = "cpu"

    logger.info(
        "Device=%s | CPU_THREADS=%d | MAX_CONCURRENT_INFERENCE=%d",
        device,
        CPU_THREADS,
        MAX_CONCURRENT_INFERENCE,
    )

    # โมเดลแยกต่อกล้อง เพื่อไม่ให้ ByteTrack state ปนกัน
    models = {}
    for model_type, model_path in MODEL_PATHS.items():
        if os.path.exists(model_path):
            try:
                model = YOLO(model_path)
                model.to(device)
                models[model_type] = model
                logger.info(
                    "โหลดโมเดล %s จาก %s สำเร็จ",
                    model_type,
                    model_path,
                )
            except Exception as e:
                logger.error(
                    "โหลดโมเดล %s ล้มเหลว: %s",
                    model_type,
                    e,
                )
        else:
            logger.warning(
                "ไม่พบไฟล์โมเดล %s: %s",
                model_type,
                model_path,
            )

    if not models:
        logger.error("ไม่สามารถโหลดโมเดลใดๆ ได้")
        return

    logger.info(
        "โหลดโมเดลทั้งหมด: %s",
        ", ".join(models.keys()),
    )

    cap = reconnect_camera(
        None,
        config,
        stop_event,
        logger,
        monitor,
    )

    if cap is None:
        logger.warning("Worker หยุดก่อนเชื่อมต่อ RTSP สำเร็จ")
        return

    counted_ids: set[int] = set()
    track_history: dict[int, int] = {}
    gate = CrossingGate(config) if config["line_orientation"] == "segment" else None
    vehicle_count: dict[str, int] = {}

    event_queue: list[dict[str, Any]] = []
    person_event_queue: list[dict[str, Any]] = []
    plate_event_queue: list[dict[str, Any]] = []

    total_count = 0
    vehicle_in = 0
    vehicle_out = 0
    frame_no = 0

    last_flush_time = time.time()
    last_status_time = time.time()
    last_config_refresh = time.time()

    while not shutdown_event.is_set() and not stop_event.is_set():
        try:
            try:
                ret, frame = cap.read()
            except Exception:
                ret, frame = False, None

            if not ret or frame is None:
                monitor.failed("read_failed")
                logger.warning(
                    "อ่านภาพไม่ได้ กำลังเชื่อมต่อใหม่"
                )

                cap = reconnect_camera(
                    cap,
                    config,
                    stop_event,
                    logger,
                    monitor,
                )

                if cap is None:
                    break

                track_history.clear()
                counted_ids.clear()
                continue

            monitor.frame_ok()
            frame_no += 1

            if frame_no % config["process_every"] != 0:
                continue

            height, width = frame.shape[:2]

            if config["line_orientation"] == "horizontal":
                line_position = int(
                    height * config["line_percent"] / 100
                )
            else:
                line_position = int(
                    width * config["line_percent"] / 100
                )

            # จำกัด inference พร้อมกันเพื่อลด CPU แย่งกันระหว่างหลายกล้อง
            with inference_semaphore:
                with torch.inference_mode():
                    # Vehicle detection with tracking
                    vehicle_results = None
                    person_results = None
                    gender_results = None
                    plate_results = None
                    
                    task_type = config.get("task_type", "vehicle_count")

                    # Vehicle detection
                    if "vehicle_count" in task_type and "vehicle" in models:
                        vehicle_results = models["vehicle"].track(
                            source=frame,
                            conf=config["confidence"],
                            iou=config["iou"],
                            imgsz=config["imgsz"],
                            persist=True,
                            tracker="bytetrack.yaml",
                            device=device,
                            verbose=False,
                        )
                    
                    # Person detection
                    if "people_count" in task_type and "person" in models:
                        person_results = models["person"](
                            source=frame,
                            conf=config["confidence"],
                            iou=config["iou"],
                            imgsz=config["imgsz"],
                            device=device,
                            verbose=False,
                        )

                    # Gender classification (run on detected persons)
                    if "people_count" in task_type and "gender" in models and person_results:
                        gender_crops = []
                        gender_boxes = []
                        for person_box in person_results[0].boxes:
                            x1, y1, x2, y2 = (
                                person_box.xyxy[0]
                                .detach()
                                .cpu()
                                .numpy()
                                .astype(int)
                            )
                            crop = frame[y1:y2, x1:x2]
                            if crop.size > 0:
                                gender_crops.append(crop)
                                gender_boxes.append((x1, y1, x2, y2))

                        if gender_crops:
                            gender_results = models["gender"](
                                source=gender_crops,
                                conf=config["confidence"],
                                device=device,
                                verbose=False,
                            )

                    # License plate detection
                    if "license_plate_detection" in task_type and "license_plate" in models:
                        plate_results = models["license_plate"](
                            source=frame,
                            conf=config["confidence"],
                            iou=config["iou"],
                            imgsz=config["imgsz"],
                            device=device,
                            verbose=False,
                        )

            # Process vehicle detections
            if vehicle_results:
                result = vehicle_results[0]

                if result.boxes is not None:
                    for box in result.boxes:
                        if box.id is None:
                            continue

                        track_id = int(box.id[0])
                        cls_id = int(box.cls[0])
                        cls_name = str(
                            models["vehicle"].names[cls_id]
                        )
                        confidence = float(box.conf[0])

                        coordinates = (
                            box.xyxy[0]
                            .detach()
                            .cpu()
                            .numpy()
                            .astype(int)
                            .tolist()
                        )

                        x1, y1, x2, y2 = coordinates

                        center_x, center_y = get_center(
                            x1,
                            y1,
                            x2,
                            y2,
                        )

                        if gate is not None:
                            anchor = (max(0,min(100,center_x/width*100)),max(0,min(100,y2/height*100)))
                            crossing = gate.update(track_id,anchor,time.monotonic())
                            if crossing is None:
                                continue
                            if crossing['direction'] is None:
                                logger.info('CROSS_FILTER track_id=%d type=%s reason=%s point=(%.2f,%.2f)',track_id,cls_name,crossing['reason'],*crossing['point'])
                                continue
                            direction = crossing['direction']
                            logger.info('CROSS_GEOMETRY track_id=%d type=%s direction=%s anchor=(%.2f,%.2f) crossing=(%.2f,%.2f) roi=%s',track_id,cls_name,direction,*anchor,*crossing['point'],bool(gate.roi))
                        else:
                            current_position = center_y if config["line_orientation"] == "horizontal" else center_x
                            previous_position = track_history.get(track_id)
                            track_history[track_id] = current_position
                            if track_id in counted_ids:
                                continue
                            direction = detect_crossing(previous_position,current_position,line_position,config["line_orientation"],config["in_direction"])
                            if direction is None:
                                continue
                            counted_ids.add(track_id)

                        total_count += 1
                        vehicle_count[cls_name] = (
                            vehicle_count.get(cls_name, 0) + 1
                        )

                        if direction == "IN":
                            vehicle_in += 1
                        else:
                            vehicle_out += 1

                        event_queue.append({
                            "camera_id": config["camera_id"],
                            "vehicle_type": cls_name,
                            "direction": direction,
                            "track_id": track_id,
                            "confidence": confidence,
                            "counted_at": datetime.now(timezone.utc).isoformat(),
                        })

                        logger.info(
                            "COUNT total=%d in=%d out=%d "
                            "type=%s direction=%s track_id=%d",
                            total_count,
                            vehicle_in,
                            vehicle_out,
                            cls_name,
                            direction,
                            track_id,
                        )

            # Process person + gender detections
            person_count = 0
            if person_results:
                for person_idx, person_box in enumerate(person_results[0].boxes):
                    person_count += 1
                    person_conf = float(person_box.conf[0])
                    logger.info(
                        "PERSON detected conf=%.2f",
                        person_conf,
                    )
                    
                    # หา gender สำหรับคนนี้
                    gender = None
                    gender_conf = None
                    
                    if gender_results and person_idx < len(gender_results):
                        gender_result = gender_results[person_idx]
                        if gender_result.boxes is not None and len(gender_result.boxes) > 0:
                            gender_box = gender_result.boxes[0]
                            cls_id = int(gender_box.cls[0])
                            gender = str(models["gender"].names[cls_id])
                            gender_conf = float(gender_box.conf[0])
                            logger.info(
                                "GENDER detected gender=%s conf=%.2f",
                                gender,
                                gender_conf,
                            )
                    
                    # บันทึก person + gender เข้าตารางเดียวกัน
                    person_event_queue.append({
                        "camera_id": config["camera_id"],
                        "track_id": None,
                        "gender": gender,
                        "direction": None,
                        "gender_confidence": gender_conf,
                        "person_confidence": person_conf,
                        "detected_at": datetime.now(timezone.utc).isoformat(),
                    })

            # Process license plate detections
            if plate_results:
                plate_count = 0
                plate_confidence = 0
                for plate_box in plate_results[0].boxes:
                    plate_count += 1
                    conf = float(plate_box.conf[0])
                    plate_confidence += conf
                    logger.info(
                        "LICENSE_PLATE detected count=%d conf=%.2f",
                        plate_count,
                        conf,
                    )
                
                # บันทึกจำนวนป้ายทะเบียน
                if plate_count > 0:
                    plate_event_queue.append({
                        "camera_id": config["camera_id"],
                        "track_id": None,
                        "plate_text": None,
                        "plate_province": None,
                        "plate_count": plate_count,
                        "detection_confidence": plate_confidence / plate_count,
                        "ocr_confidence": None,
                        "image_path": None,
                        "detected_at": datetime.now(timezone.utc).isoformat(),
                    })

            current_time = time.time()

            if (
                len(event_queue) >= FLUSH_BATCH_SIZE
                or current_time - last_flush_time >= FLUSH_SECONDS
            ):
                db, event_queue = flush_events(
                    db,
                    event_queue,
                    logger,
                )
                
                db, person_event_queue = flush_person_events(
                    db,
                    person_event_queue,
                    logger,
                )
                
                db, plate_event_queue = flush_plate_events(
                    db,
                    plate_event_queue,
                    logger,
                )

                last_flush_time = current_time

            if len(event_queue) > MAX_EVENT_QUEUE_SIZE:
                logger.warning(
                    "คิว MariaDB เกิน %d รายการ ตัดรายการเก่าสุด",
                    MAX_EVENT_QUEUE_SIZE,
                )

                event_queue = event_queue[-MAX_EVENT_QUEUE_SIZE:]

            if frame_no % TRACK_CACHE_CLEANUP_FRAMES == 0:
                track_history.clear()
                counted_ids.clear()
                if gate is not None:
                    gate.prune(time.monotonic())

                logger.info("ล้าง Tracking cache")

            if current_time - last_status_time >= STATUS_PRINT_SECONDS:
                logger.info(
                    "STATUS frame=%d total=%d in=%d out=%d "
                    "queue=%d classes=%s",
                    frame_no,
                    total_count,
                    vehicle_in,
                    vehicle_out,
                    len(event_queue),
                    vehicle_count,
                )

                last_status_time = current_time

            # โหลด config ใหม่ทุก 60 วินาที
            if (
                current_time - last_config_refresh
                >= CONFIG_REFRESH_SECONDS
            ):
                db = ensure_db_connection(db)
                updated_camera = load_camera_by_id(
                    db,
                    config["camera_id"],
                )

                if not updated_camera:
                    logger.warning("ไม่พบกล้องในฐานข้อมูลแล้ว")
                    break

                if not updated_camera.get("enabled", True):
                    logger.warning("กล้องถูกปิดจากฐานข้อมูล")
                    break

                updated_tasks = load_enabled_tasks(
                    db,
                    config["camera_id"],
                )

                if not updated_tasks:
                    logger.warning(
                        "ไม่มี camera_task ที่เปิดใช้งานสำหรับกล้องนี้อีกต่อไป"
                    )
                    break

                updated_config = build_runtime_config(
                    updated_camera,
                    updated_tasks,
                )

                rtsp_changed = (
                    updated_config["rtsp_url"]
                    != config["rtsp_url"]
                )

                if geometry_signature(config) != geometry_signature(updated_config):
                    gate = CrossingGate(updated_config) if updated_config['line_orientation']=='segment' else None
                    track_history.clear()
                    counted_ids.clear()
                    logger.info('COUNTING_GEOMETRY_UPDATED mode=%s line_start=%s line_end=%s roi_vertices=%d in_direction=%s',updated_config['line_orientation'],updated_config.get('line_start'),updated_config.get('line_end'),len(updated_config.get('roi_polygon',[])),updated_config['in_direction'])
                config = updated_config

                if rtsp_changed:
                    logger.info(
                        "RTSP URL มีการเปลี่ยนแปลง กำลังเชื่อมต่อใหม่"
                    )

                    cap = reconnect_camera(
                        cap,
                        config,
                        stop_event,
                        logger,
                        monitor,
                    )

                    if cap is None:
                        break

                    track_history.clear()
                    counted_ids.clear()
                    if gate is not None: gate.clear()

                last_config_refresh = current_time

        except Exception as error:
            logger.exception(
                "Worker error: %s",
                error,
            )

            stop_event.wait(2)

            if shutdown_event.is_set() or stop_event.is_set():
                break

            cap = reconnect_camera(
                cap,
                config,
                stop_event,
                logger,
                monitor,
            )

            if cap is None:
                break

            track_history.clear()
            counted_ids.clear()
            if gate is not None: gate.clear()

    logger.info("กำลังหยุด Worker")

    db, event_queue = flush_events(
        db,
        event_queue,
        logger,
    )
    
    db, person_event_queue = flush_person_events(
        db,
        person_event_queue,
        logger,
    )
    
    db, plate_event_queue = flush_plate_events(
        db,
        plate_event_queue,
        logger,
    )

    try:
        cap.release()
    except Exception:
        pass

    try:
        db.close()
    except Exception:
        pass

    # Clean up all models
    for model_type in list(models.keys()):
        try:
            del models[model_type]
        except Exception:
            pass

    logger.info("Worker หยุดแล้ว")


# ============================================================
# Worker Manager
# ============================================================

def start_camera_worker(
    config: dict[str, Any],
) -> None:
    camera_name = config["camera_name"]
    stop_event = threading.Event()

    thread = threading.Thread(
        target=run_camera_worker,
        args=(config, stop_event),
        name=f"camera-{camera_name}",
        daemon=False,
    )

    camera_workers[camera_name] = {
        "thread": thread,
        "stop_event": stop_event,
    }

    thread.start()

    main_logger.info(
        "เปิด Thread กล้อง %s",
        camera_name,
    )


def stop_camera_worker(
    camera_name: str,
) -> None:
    worker = camera_workers.get(camera_name)

    if not worker:
        return

    main_logger.warning(
        "กำลังสั่งหยุด Thread กล้อง %s",
        camera_name,
    )

    worker["stop_event"].set()


def main() -> None:
    # ตรวจสอบว่ามีโมเดลอย่างน้อยหนึ่งตัว
    available_models = []
    for model_type, model_path in MODEL_PATHS.items():
        if os.path.exists(model_path):
            available_models.append(model_type)
            main_logger.info("พบโมเดล %s: %s", model_type, model_path)
        else:
            main_logger.warning(
                "ไม่พบโมเดล %s: %s",
                model_type,
                model_path,
            )

    if not available_models:
        raise FileNotFoundError(
            f"ไม่พบโมเดลใดเลย ตรวจสอบโฟลเดอร์ models/ และไฟล์ .env"
        )

    main_logger.info("โมเดลที่พบ: %s", ", ".join(available_models))

    if not DB_PASSWORD:
        raise RuntimeError("ไม่พบ DB_PASSWORD ในไฟล์ .env")

    main_logger.info("เริ่ม Multi-camera Worker Manager แบบ CPU")
    main_logger.info(
        "CPU_THREADS=%d CPU_INTEROP_THREADS=%d "
        "MAX_CONCURRENT_INFERENCE=%d",
        CPU_THREADS,
        CPU_INTEROP_THREADS,
        MAX_CONCURRENT_INFERENCE,
    )

    manager_db = create_db_connection()
    heartbeat = WorkerHeartbeat(create_db_connection, main_logger)
    heartbeat.publish({}, {})
    main_logger.info(
        "เชื่อมต่อ MariaDB สำเร็จ host=%s port=%d database=%s user=%s",
        DB_HOST,
        DB_PORT,
        DB_NAME,
        DB_USER,
    )

    while not shutdown_event.is_set():
        try:
            manager_db = ensure_db_connection(manager_db)
            active_configs = load_active_camera_configs(
                manager_db
            )

            active_names = set(active_configs.keys())

            with workers_lock:
                existing_names = set(camera_workers.keys())

                # เปิด Worker สำหรับกล้องใหม่
                for camera_name in active_names:
                    worker = camera_workers.get(camera_name)

                    # ถ้ายังไม่มี หรือ Thread เดิมตาย ให้เปิดใหม่
                    if (
                        worker is None
                        or not worker["thread"].is_alive()
                    ):
                        if worker is not None:
                            camera_workers.pop(
                                camera_name,
                                None,
                            )

                        start_camera_worker(
                            active_configs[camera_name]
                        )

                # หยุด Worker ของกล้องที่ถูกปิด
                for camera_name in existing_names - active_names:
                    stop_camera_worker(camera_name)

                    worker = camera_workers.get(camera_name)

                    if (
                        worker
                        and not worker["thread"].is_alive()
                    ):
                        camera_workers.pop(
                            camera_name,
                            None,
                        )

                # ลบ Thread ที่หยุดแล้ว
                stopped_names = [
                    name
                    for name, worker in camera_workers.items()
                    if (
                        worker["stop_event"].is_set()
                        and not worker["thread"].is_alive()
                    )
                ]

                for name in stopped_names:
                    camera_workers.pop(name, None)

            heartbeat.publish(active_configs, camera_workers)

            main_logger.info(
                "กล้องที่เปิดใช้งาน: %s",
                ", ".join(sorted(active_names))
                if active_names
                else "ไม่มี",
            )

        except Exception as error:
            main_logger.exception(
                "Manager error: %s",
                error,
            )

        shutdown_event.wait(CAMERA_REFRESH_SECONDS)

    main_logger.warning("กำลังหยุด Worker ทั้งหมด")

    with workers_lock:
        workers = list(camera_workers.values())

        for worker in workers:
            worker["stop_event"].set()

    for worker in workers:
        worker["thread"].join(timeout=30)

    heartbeat.publish({}, {}, stopped=True)

    try:
        manager_db.close()
    except Exception:
        pass

    main_logger.info("ปิดโปรแกรมเรียบร้อย")


if __name__ == "__main__":
    while not shutdown_event.is_set():
        try:
            main()
            break
        except KeyboardInterrupt:
            handle_shutdown(signal.SIGINT, None)
            break
        except Exception as error:
            main_logger.exception(
                "โปรแกรมล้มเหลว จะลองเริ่มใหม่ใน %d วินาที: %s",
                RECONNECT_SECONDS,
                error,
            )

            # รอแล้ววนเริ่มใหม่ เพื่อให้โปรแกรมรันต่อเนื่อง
            shutdown_event.wait(RECONNECT_SECONDS)
