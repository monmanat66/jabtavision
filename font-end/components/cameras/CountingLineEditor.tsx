"use client";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
} from "react";
import SegmentLineEditor, { LineModeToggle } from "./SegmentLineEditor";
import type { Camera, CameraTask } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { normalizeTasks } from "@/lib/normalize";
import { errorMessage } from "@/lib/client-api";
import { ErrorNotice, LoadingState } from "../ui/Feedback";

export const directions = [
  { value: "LEFT_TO_RIGHT", label: "ซ้าย → ขวา", vertical: true },
  { value: "RIGHT_TO_LEFT", label: "ขวา → ซ้าย", vertical: true },
  { value: "BOTTOM_TO_TOP", label: "ล่าง → บน", vertical: false },
  { value: "TOP_TO_BOTTOM", label: "บน → ล่าง", vertical: false },
] as const;
export type CountingLine = {
  percent: number;
  in_direction:
    | (typeof directions)[number]["value"]
    | "NEGATIVE_TO_POSITIVE"
    | "POSITIVE_TO_NEGATIVE";
  mode?: "axis" | "segment";
  line_start?: [number, number];
  line_end?: [number, number];
  roi_polygon?: [number, number][];
  enabled: boolean;
};
export function lineFromConfig(
  config: Record<string, unknown>,
  camera: Camera | null,
  enabled = true,
): CountingLine {
  if (config.line_orientation === "segment") {
    return {
      percent: camera?.line_position_percent ?? 55,
      enabled,
      mode: "segment",
      in_direction:
        config.in_direction === "POSITIVE_TO_NEGATIVE"
          ? "POSITIVE_TO_NEGATIVE"
          : "NEGATIVE_TO_POSITIVE",
      line_start: (config.line_start as [number, number]) ?? [20, 55],
      line_end: (config.line_end as [number, number]) ?? [80, 55],
      roi_polygon: (config.roi_polygon as [number, number][]) ?? [],
    };
  }
  const direction =
    directions.find((d) => d.value === config.in_direction) ??
    (config.line_orientation === "horizontal" ? directions[3] : directions[0]);
  const fallback = direction.vertical
    ? (camera?.line_x_percent ?? 55)
    : (camera?.line_position_percent ?? 55);
  const percent =
    typeof config.line_percent === "number" &&
    Number.isFinite(config.line_percent)
      ? Math.max(0, Math.min(100, Math.round(config.line_percent)))
      : fallback;
  return { percent, in_direction: direction.value, enabled };
}
export function CameraCountingSetup({
  camera,
  rtsp,
  value,
  onChange,
  disabled,
}: {
  camera: Camera | null;
  rtsp: string;
  value: CountingLine | null;
  onChange: (line: CountingLine) => void;
  disabled: boolean;
}) {
  const tasks = useApi(
    camera
      ? `/api/admin/tasks?camera_id=${encodeURIComponent(camera.id)}`
      : null,
    normalizeTasks,
  );
  if (camera && tasks.error)
    return <ErrorNotice message={tasks.error} onRetry={tasks.retry} />;
  if (camera && !tasks.data) return <LoadingState label="กำลังอ่านเส้นนับเดิม…" />;
  const task = tasks.data?.find(
    (task: CameraTask) => task.task_type === "vehicle_count",
  );
  return (
    <CountingLineEditor
      cameraId={camera?.id}
      rtsp={rtsp}
      value={
        value ??
        lineFromConfig(task?.config ?? {}, camera, task?.enabled ?? true)
      }
      onChange={onChange}
      disabled={disabled}
    />
  );
}
export default function CountingLineEditor({
  cameraId,
  rtsp = "",
  value,
  onChange,
  disabled = false,
}: {
  cameraId?: string;
  rtsp?: string;
  value: CountingLine;
  onChange: (line: CountingLine) => void;
  disabled?: boolean;
}) {
  const [image, setImage] = useState(""),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false),
    [version, setVersion] = useState(0),
    [loaded, setLoaded] = useState(false);
  const objectUrl = useRef(""),
    svg = useRef<SVGSVGElement>(null),
    marker = useId().replace(/:/g, ""),
    [captured, setCaptured] = useState("");
  const vertical =
    directions.find((d) => d.value === value.in_direction)?.vertical ?? true;
  const snapshotKey = JSON.stringify([cameraId, rtsp.trim(), version]);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setImage("");
    setLoaded(false);
    setCaptured("");
    setLoading(false);
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = "";
    }
    if (!cameraId && !rtsp.trim()) return;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/camera-snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(cameraId ? { id: cameraId } : {}),
            ...(rtsp.trim() ? { rtsp_url: rtsp.trim() } : {}),
          }),
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw Error(data.error || "ดึงภาพจากกล้องไม่สำเร็จ");
        }
        if (!response.headers.get("content-type")?.startsWith("image/"))
          throw Error("บริการกล้องไม่ได้ส่งภาพที่ถูกต้อง");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl.current = URL.createObjectURL(blob);
        setImage(objectUrl.current);
        setCaptured(
          new Date().toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok" }),
        );
      } catch (e) {
        if (!controller.signal.aborted) setError(errorMessage(e));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (objectUrl.current) {
        URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = "";
      }
    };
    // snapshotKey captures the input source and manual refresh; other edits do not reconnect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotKey]);
  if (value.mode === "segment")
    return (
      <SegmentLineEditor
        value={value}
        onChange={onChange}
        disabled={disabled}
        image={image}
        loaded={loaded}
        loading={loading}
        error={error}
        captured={captured}
        onRefresh={() => setVersion((v) => v + 1)}
        onLoad={() => setLoaded(true)}
        onImageError={() => {
          setImage("");
          setLoaded(false);
          setError("เปิดภาพจากกล้องไม่ได้");
        }}
        canRefresh={!!cameraId || !!rtsp.trim()}
      />
    );
  function point(event: PointerEvent<SVGSVGElement>) {
    if (disabled || !loaded) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = vertical
      ? (event.clientX - rect.left) / rect.width
      : (event.clientY - rect.top) / rect.height;
    onChange({
      ...value,
      percent: Math.max(0, Math.min(100, Math.round(ratio * 100))),
    });
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (disabled || !loaded) return;
    let next = value.percent;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = 100;
    else if (["ArrowLeft", "ArrowUp"].includes(event.key))
      next -= event.shiftKey ? 10 : 1;
    else if (["ArrowRight", "ArrowDown"].includes(event.key))
      next += event.shiftKey ? 10 : 1;
    else return;
    event.preventDefault();
    onChange({ ...value, percent: Math.max(0, Math.min(100, next)) });
  }
  const center = Math.max(15, Math.min(85, value.percent)),
    positive = ["LEFT_TO_RIGHT", "TOP_TO_BOTTOM"].includes(value.in_direction);
  const a = center + (positive ? -12 : 12),
    b = center + (positive ? 12 : -12);
  return (
    <section className="counting-line-editor" aria-label="พรีวิวเส้นนับรถ">
      <div className="assignment-heading">
        <div>
          <h3>พรีวิวและเส้นนับรถ</h3>
          <p>คลิกหรือลากเส้นบนภาพ เพื่อกำหนดจุดที่รถวิ่งผ่าน</p>
        </div>
        <button
          type="button"
          className="button button-small"
          disabled={loading || disabled || (!cameraId && !rtsp.trim())}
          onClick={() => setVersion((v) => v + 1)}
        >
          {loading ? "กำลังดึงภาพ…" : image ? "อัปเดตภาพ" : "ดึงภาพจากกล้อง"}
        </button>
      </div>
      <LineModeToggle value={value} onChange={onChange} disabled={disabled} />
      <div className={`counting-preview ${image && loaded ? "has-image" : ""}`}>
        {image && (
          <img
            src={image}
            alt="ภาพจากกล้องสำหรับวางเส้นนับ"
            onLoad={() => setLoaded(true)}
            onError={() => {
              setImage("");
              setError("เปิดภาพจากกล้องไม่ได้ กรุณาดึงภาพใหม่");
            }}
          />
        )}
        {!loaded && (
          <div className="counting-placeholder">
            {loading
              ? "กำลังดึงภาพจริงจากกล้อง…"
              : error
                ? error
                : !cameraId && !rtsp.trim()
                  ? "ใส่ URL RTSP เพื่อเริ่มพรีวิว"
                  : "กำลังเตรียมพรีวิว…"}
          </div>
        )}
        {loaded && (
          <span className="counting-frame-label">
            IN: {directions.find((d) => d.value === value.in_direction)?.label}
          </span>
        )}
        {loaded && (
          <svg
            ref={svg}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            role="slider"
            aria-label="ตำแหน่งเส้นนับบนภาพ"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={value.percent}
            aria-valuetext={`${value.percent}%`}
            aria-disabled={disabled}
            tabIndex={disabled ? -1 : 0}
            onKeyDown={keyboard}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              point(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
            }}
            onPointerUp={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                e.currentTarget.releasePointerCapture(e.pointerId);
            }}
          >
            <defs>
              <marker
                id={marker}
                markerWidth="6"
                markerHeight="6"
                refX="5"
                refY="3"
                orient="auto"
              >
                <path d="M0,0 L6,3 L0,6 Z" fill="#64ffd5" />
              </marker>
            </defs>
            <line
              x1={vertical ? value.percent : 0}
              y1={vertical ? 0 : value.percent}
              x2={vertical ? value.percent : 100}
              y2={vertical ? 100 : value.percent}
              stroke="#142338"
              strokeWidth="6"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={vertical ? value.percent : 0}
              y1={vertical ? 0 : value.percent}
              x2={vertical ? value.percent : 100}
              y2={vertical ? 100 : value.percent}
              stroke="#ffe066"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
            />
            <line
              x1={vertical ? a : 50}
              y1={vertical ? 50 : a}
              x2={vertical ? b : 50}
              y2={vertical ? 50 : b}
              stroke="#64ffd5"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              markerEnd={`url(#${marker})`}
            />
          </svg>
        )}
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error} · กดดึงภาพเพื่อลองอีกครั้ง
        </p>
      )}
      <p className="footnote">
        {captured
          ? `ภาพนิ่งจากกล้อง เวลา ${captured} · อัปเดตภาพได้เมื่อต้องการ`
          : "แสดงภาพนิ่งจากกล้องจริง ไม่มีการบันทึกค่าจนกดบันทึก"}
      </p>
      <fieldset disabled={disabled}>
        <legend>ทิศทางขาเข้า (IN)</legend>
        <div className="counting-directions">
          {directions.map((d) => (
            <button
              type="button"
              key={d.value}
              className={d.value === value.in_direction ? "selected" : ""}
              aria-pressed={d.value === value.in_direction}
              onClick={() => onChange({ ...value, in_direction: d.value })}
            >
              {d.label}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="counting-direction-note">
        ขาเข้า: {directions.find((d) => d.value === value.in_direction)?.label} ·
        ขาออกเป็นทิศทางตรงข้าม · เส้น{vertical ? "แนวตั้ง" : "แนวนอน"}
      </p>
      <div className="counting-position">
        <label className="field">
          ตำแหน่งเส้นนับบนภาพ (%)
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={value.percent}
            disabled={disabled}
            onChange={(e) =>
              onChange({ ...value, percent: Number(e.target.value) })
            }
          />
        </label>
        <output>{value.percent}%</output>
      </div>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={value.enabled}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        <span>เปิดงานนับรถของกล้องนี้</span>
      </label>
      <p className="footnote">
        เส้นรองรับแนวตั้งและแนวนอน · ปุ่มลูกศรขยับเส้นได้เมื่อโฟกัสภาพ ·
        ค่าที่เลือกจะใช้หลังบันทึกและ AI worker โหลดค่าใหม่
      </p>
    </section>
  );
}
