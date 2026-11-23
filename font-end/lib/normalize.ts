import type {
  Camera,
  CameraTask,
  Counts,
  DetectionEvent,
  Summary,
  TaskModels,
} from "./types";
type Row = Record<string, unknown>;
const row = (v: unknown): Row =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {};
const text = (v: unknown, fallback = "") =>
  typeof v === "string" || typeof v === "number" ? String(v) : fallback;
const count = (v: unknown) =>
  Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0;
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const counts = (v: Row): Counts => ({
  in: count(v.in),
  out: count(v.out),
  total: count(v.total),
});
export function normalizeEvent(value: unknown, i = 0): DetectionEvent {
  const v = row(value),
    direction = text(v.direction).trim().toLowerCase();
  const confidence =
    v.confidence ?? v.person_confidence ?? v.detection_confidence;
  const rawTime = text(v.counted_at ?? v.detected_at ?? v.created_at);
  // MariaDB DATETIME strings represent UTC under the API contract.
  const counted_at = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(
    rawTime,
  )
    ? rawTime.replace(" ", "T") + "Z"
    : rawTime;
  return {
    ...v,
    id: text(v.id, `${counted_at}-${i}`),
    counted_at,
    camera_name: text(
      v.camera_name ?? row(v.camera).name ?? v.camera_id,
      "ไม่ระบุกล้อง",
    ),
    vehicle_type: text(
      v.vehicle_type ??
        v.type ??
        v.gender ??
        v.vehicle_model ??
        v.vehicle_color,
      "ไม่ระบุ",
    ),
    direction: ["in", "เข้า", "incoming"].includes(direction)
      ? "in"
      : ["out", "ออก", "outgoing"].includes(direction)
        ? "out"
        : null,
    confidence:
      confidence == null ||
      confidence === "" ||
      !Number.isFinite(Number(confidence))
        ? null
        : Math.min(
            1,
            Math.max(
              0,
              Number(confidence) > 1
                ? Number(confidence) / 100
                : Number(confidence),
            ),
          ),
    plate_text: text(v.plate_text),
    plate_province: text(v.plate_province),
    gender: text(v.gender),
    vehicle_color: text(v.vehicle_color),
    vehicle_model: text(v.vehicle_model),
  };
}
export function normalizeEvents(value: unknown): DetectionEvent[] {
  const v = row(value);
  if (!Array.isArray(v.events))
    throw Error("รูปแบบข้อมูลเหตุการณ์ไม่ถูกต้อง กรุณาตรวจสอบบริการข้อมูล");
  return v.events.map(normalizeEvent);
}
export function normalizeSummary(value: unknown): Summary {
  const v = row(value);
  // Do not turn an invalid payload into a successful zero-count dashboard.
  if (
    v.total == null ||
    !Number.isFinite(Number(v.total)) ||
    Number(v.total) < 0 ||
    v.inCount == null ||
    !Number.isFinite(Number(v.inCount)) ||
    Number(v.inCount) < 0 ||
    v.outCount == null ||
    !Number.isFinite(Number(v.outCount)) ||
    Number(v.outCount) < 0
  )
    throw Error("รูปแบบข้อมูลสรุปไม่ถูกต้อง กรุณาตรวจสอบบริการข้อมูล");
  return {
    type: text(v.type),
    range: text(v.range),
    updatedAt: text(v.updatedAt),
    dataRange: {
      from: text(row(v.dataRange).from) || null,
      to: text(row(v.dataRange).to) || null,
    },
    total: count(v.total),
    inCount: count(v.inCount),
    outCount: count(v.outCount),
    neutral:
      v.neutral == null
        ? Math.max(0, count(v.total) - count(v.inCount) - count(v.outCount))
        : count(v.neutral),
    series: list(v.series).map((x) => {
      const r = row(x);
      return { ...counts(r), label: text(r.label ?? r.key) };
    }),
    byType: list(v.byType).map((x) => {
      const r = row(x);
      return { ...counts(r), type: text(r.type, "ไม่ระบุ") };
    }),
    perCamera: list(v.perCamera).map((x) => {
      const r = row(x);
      return {
        ...counts(r),
        cameraName: text(r.cameraName ?? r.camera_name, "ไม่ระบุ"),
      };
    }),
    recent: list(v.recent).map(normalizeEvent),
    cameras: list(v.cameras)
      .map((x) => text(x))
      .filter(Boolean),
  };
}
export function normalizeCameras(value: unknown): Camera[] {
  const v = row(value);
  if (!Array.isArray(v.cameras)) throw Error("รูปแบบรายการกล้องไม่ถูกต้อง");
  return v.cameras
    .map((x) => {
      const r = row(x);
      return {
        id: text(r.id),
        name: text(r.name, "ไม่ระบุชื่อ"),
        location: text(r.location),
        enabled: ![false, 0, "0", "false"].includes(
          r.enabled as string | number | boolean,
        ),
        status: text(r.status, "unknown"),
        description: text(r.description),
        ...Object.fromEntries(
          [
            "line_x_percent",
            "line_position_percent",
            "process_every",
            "confidence",
            "imgsz",
          ]
            .filter((key) => r[key] != null && Number.isFinite(Number(r[key])))
            .map((key) => [key, Number(r[key])]),
        ),
        created_at: text(r.created_at),
        updated_at: text(r.updated_at),
        ...(typeof r.rtsp_url === "string" ? { rtsp_url: r.rtsp_url } : {}),
      };
    })
    .filter((c) => c.id);
}
export function normalizeTasks(value: unknown): CameraTask[] {
  const v = row(value);
  if (!Array.isArray(v.tasks)) throw Error("รูปแบบข้อมูลงาน AI ไม่ถูกต้อง");
  return v.tasks.map((x) => {
    const r = row(x);
    let config = r.config;
    if (typeof config === "string") {
      try {
        config = JSON.parse(config);
      } catch {
        throw Error("การตั้งค่างาน AI จากบริการข้อมูลไม่ใช่ JSON ที่ถูกต้อง");
      }
    }
    return {
      id: text(r.id) || undefined,
      created_at: text(r.created_at),
      updated_at: text(r.updated_at),
      camera_id: text(r.camera_id),
      task_type: text(r.task_type),
      enabled:
        r.enabled === true ||
        r.enabled === 1 ||
        r.enabled === "1" ||
        r.enabled === "true",
      config: row(config),
    };
  });
}

export function normalizeTaskModels(value: unknown): TaskModels {
  const v = row(value);
  if (!Array.isArray(v.assignments) || !Array.isArray(v.models))
    throw Error("รูปแบบข้อมูลโมเดลไม่ถูกต้อง");
  const bool = (value: unknown) =>
    value === true || value === 1 || value === "1";
  return {
    assignments: v.assignments.map((value) => {
      const r = row(value);
      if (
        !r.id ||
        !r.model_id ||
        !r.camera_task_id ||
        !Number.isInteger(Number(r.priority))
      )
        throw Error("รูปแบบการกำหนดโมเดลไม่ถูกต้อง");
      let config = r.config;
      if (typeof config === "string") config = JSON.parse(config);
      if (
        config != null &&
        (typeof config !== "object" || Array.isArray(config))
      )
        throw Error("config โมเดลต้องเป็น JSON object");
      return {
        id: text(r.id),
        camera_task_id: text(r.camera_task_id),
        model_id: text(r.model_id),
        enabled: bool(r.enabled),
        priority: Number(r.priority),
        config: row(config),
        model_name: text(r.model_name),
        model_version: text(r.model_version),
        model_enabled: bool(r.model_enabled),
        assigned_at: text(r.assigned_at),
        updated_at: text(r.updated_at),
      };
    }),
    models: v.models.map((value) => {
      const r = row(value);
      if (!r.id) throw Error("รูปแบบรายการโมเดลไม่ถูกต้อง");
      return {
        id: text(r.id),
        model_name: text(r.model_name),
        model_version: text(r.model_version),
        task_type: text(r.task_type),
        enabled: bool(r.enabled),
        is_default: bool(r.is_default),
        framework: text(r.framework),
        device: text(r.device),
        imgsz: count(r.imgsz),
        confidence: count(r.confidence),
      };
    }),
  };
}
