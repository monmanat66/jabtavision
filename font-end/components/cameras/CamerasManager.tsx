"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import CameraConnectionEditor from "./CameraConnectionEditor";
import { buildRtsp, initialConnection } from "@/lib/rtsp";
import { normalizeCameras, normalizeTasks } from "@/lib/normalize";
import { useApi } from "@/lib/use-api";
import { requestJson, errorMessage } from "@/lib/client-api";
import type { Camera as CameraType, CameraTask } from "@/lib/types";
import { dateTime } from "@/lib/format";
import ConfigEditor, { parseConfig, taskFields } from "./ConfigEditor";
import CountingLineEditor, {
  CameraCountingSetup,
  lineFromConfig,
  type CountingLine,
} from "./CountingLineEditor";
import TaskModelsEditor from "./TaskModelsEditor";
import { DETECTION_TYPES } from "@/lib/domains";
import {
  Camera,
  Plus,
  Search,
  RefreshCw,
  MapPin,
  Pencil,
  Trash2,
  Play,
  Settings2,
  Check,
  LoaderCircle,
  domainIcons,
} from "../Icons";
import Modal from "../ui/Modal";
import { EmptyState, ErrorNotice, LoadingState } from "../ui/Feedback";
import { useToast } from "../ui/Toast";
import CameraThumbnail from "./CameraThumbnail";
import LivePlayer from "../LivePlayer";
import WorkerStatus from "./WorkerStatus";
const isOnline = (camera: CameraType) =>
  ["online", "connected", "active"].includes(camera.status.toLowerCase());
export default function CamerasManager() {
  const cameras = useApi("/api/cameras", normalizeCameras, 30000),
    notify = useToast();
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [editor, setEditor] = useState<CameraType | "new" | null>(null),
    [previewEditor, setPreviewEditor] = useState(false),
    [remove, setRemove] = useState<CameraType | null>(null),
    [taskCamera, setTaskCamera] = useState<CameraType | null>(null),
    [preview, setPreview] = useState<CameraType | null>(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const all = cameras.data || [],
    filtered = all.filter(
      (c) =>
        `${c.name} ${c.location}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (filter === "all" ||
          (filter === "enabled" && c.enabled) ||
          (filter === "disabled" && !c.enabled)),
    );
  async function deleteCamera() {
    if (!remove) return;
    setBusy(true);
    setFailure("");
    try {
      await requestJson(
        `/api/admin/cameras?id=${encodeURIComponent(remove.id)}`,
        { method: "DELETE" },
      );
      setRemove(null);
      notify("ลบกล้องและงาน AI ที่เกี่ยวข้องแล้ว");
      cameras.retry();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CAMERA MANAGEMENT</div>
          <h1>จัดการกล้อง</h1>
          <p>เชื่อมต่อกล้อง กำหนดงาน AI และดูภาพสดจากพื้นที่ของคุณ</p>
        </div>
        <div className="heading-actions">
          <button
            className="button"
            onClick={cameras.retry}
            disabled={cameras.loading}
          >
            <RefreshCw size={16} className={cameras.loading ? "spin" : ""} />
            รีเฟรช
          </button>
          <button
            className="button button-primary"
            onClick={() => {
              setPreviewEditor(false);
              setEditor("new");
            }}
          >
            <Plus size={17} />
            เพิ่มกล้อง
          </button>
        </div>
      </div>
      <WorkerStatus />
      <div className="camera-stats">
        <div>
          <span className="metric-icon purple">
            <Camera size={18} />
          </span>
          <span>
            กล้องทั้งหมด<strong>{cameras.data ? all.length : "—"}</strong>
          </span>
        </div>
        <div>
          <span className="metric-icon green">
            <Check size={18} />
          </span>
          <span>
            เปิดใช้งาน
            <strong>
              {cameras.data ? all.filter((c) => c.enabled).length : "—"}
            </strong>
          </span>
        </div>
        <div>
          <span className="metric-icon blue">
            <Play size={18} />
          </span>
          <span>
            รายงานว่าออนไลน์
            <strong>{cameras.data ? all.filter(isOnline).length : "—"}</strong>
          </span>
        </div>
      </div>
      {cameras.error && (
        <ErrorNotice
          message={cameras.error}
          onRetry={cameras.retry}
          stale={!!cameras.data}
        />
      )}
      <div className="list-toolbar">
        <div className="tabs">
          {[
            ["all", "ทั้งหมด"],
            ["enabled", "เปิดใช้งาน"],
            ["disabled", "ปิดใช้งาน"],
          ].map(([v, l]) => (
            <button
              className={filter === v ? "active" : ""}
              onClick={() => setFilter(v)}
              key={v}
              aria-pressed={filter === v}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="ค้นหากล้อง"
            value={search}
            placeholder="ค้นหาชื่อกล้องหรือสถานที่…"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {cameras.loading && !cameras.data ? (
        <LoadingState label="กำลังโหลดกล้อง…" />
      ) : !filtered.length ? (
        <section className="panel">
          <EmptyState
            kind="camera"
            title={
              search || filter !== "all"
                ? "ไม่พบกล้องตามตัวกรอง"
                : cameras.error
                  ? "ยังโหลดกล้องไม่ได้"
                  : "เริ่มต้นด้วยกล้องตัวแรกของคุณ"
            }
            description={
              search || filter !== "all"
                ? "ลองเปลี่ยนตัวกรองหรือคำค้น กล้องของคุณยังอยู่ในระบบ"
                : cameras.error
                  ? "เชื่อมต่อบริการข้อมูล แล้วกดรีเฟรชอีกครั้ง"
                  : "เพิ่มกล้องเพื่อเริ่มตรวจจับและวิเคราะห์เหตุการณ์"
            }
            action={
              !cameras.error && !search && filter === "all" ? (
                <button
                  className="button button-primary"
                  onClick={() => {
                    setPreviewEditor(false);
                    setEditor("new");
                  }}
                >
                  <Plus size={16} />
                  เพิ่มกล้อง
                </button>
              ) : undefined
            }
          />
        </section>
      ) : (
        <div className="camera-grid">
          {filtered.map((camera) => (
            <article className="camera-card" key={camera.id}>
              <div className="camera-thumbnail">
                <CameraThumbnail
                  id={camera.id}
                  name={camera.name}
                  enabled={camera.enabled}
                />
                <span
                  className={`camera-status ${!camera.enabled ? "disabled" : isOnline(camera) ? "online" : "unknown"}`}
                >
                  <i />
                  {!camera.enabled
                    ? "ปิดใช้งาน"
                    : isOnline(camera)
                      ? "ออนไลน์"
                      : camera.status === "offline"
                        ? "ออฟไลน์"
                        : "ยังไม่ทราบสถานะ"}
                </span>
                <button
                  className="preview-play"
                  aria-label={`ดูภาพสด ${camera.name}`}
                  disabled={!camera.enabled}
                  onClick={() => setPreview(camera)}
                >
                  <Play size={22} fill="currentColor" />
                </button>
                <span className="camera-id">CAM / {camera.id.slice(0, 8)}</span>
              </div>
              <div className="camera-card-body">
                <h2>{camera.name}</h2>
                <p>
                  <MapPin size={14} />
                  {camera.location || "ยังไม่ระบุสถานที่"}
                </p>
                <div className="camera-card-actions">
                  <button
                    className="button button-small"
                    onClick={() => setTaskCamera(camera)}
                  >
                    <Settings2 size={14} />
                    ตั้งค่างาน AI
                  </button>
                  <div>
                    <button
                      className="button button-small"
                      aria-label={`ปรับเส้นนับ / ROI ${camera.name}`}
                      onClick={() => {
                        setPreviewEditor(true);
                        setEditor(camera);
                      }}
                    >
                      ปรับเส้นนับ / ROI
                    </button>
                    <button
                      className="icon-button"
                      aria-label={`แก้ไข ${camera.name}`}
                      onClick={() => {
                        setPreviewEditor(false);
                        setEditor(camera);
                      }}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      className="icon-button danger-text"
                      aria-label={`ลบ ${camera.name}`}
                      onClick={() => {
                        setFailure("");
                        setRemove(camera);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="footnote">
        สถานะออนไลน์อ้างอิงจากรายงานของกล้อง ·
        เปิดใช้งานไม่ได้หมายความว่ากล้องเชื่อมต่ออยู่เสมอ
      </p>
      <Modal
        open={editor !== null}
        title={editor === "new" ? "เพิ่มกล้องใหม่" : "แก้ไขข้อมูลกล้อง"}
        width={840}
        onClose={() => {
          if (!busy) setEditor(null);
        }}
      >
        {editor && (
          <CameraForm
            camera={editor === "new" ? null : editor}
            startWithPreview={previewEditor}
            onBusy={setBusy}
            onCancel={() => setEditor(null)}
            onSaved={() => {
              notify(
                editor === "new" ? "เพิ่มกล้องเรียบร้อยแล้ว" : "บันทึกข้อมูลกล้องแล้ว",
              );
              setEditor(null);
              cameras.retry();
            }}
          />
        )}
      </Modal>
      <Modal
        open={!!remove}
        title="ลบกล้องนี้หรือไม่?"
        onClose={() => {
          if (!busy) setRemove(null);
        }}
      >
        <div className="confirm-icon">
          <Trash2 size={24} />
        </div>
        <p>
          กล้อง <strong>{remove?.name}</strong> และงาน AI ของกล้องนี้จะถูกลบ
          การดำเนินการนี้ไม่สามารถย้อนกลับได้
        </p>
        {failure && <ErrorNotice message={failure} />}
        <div className="form-actions">
          <button
            className="button"
            onClick={() => setRemove(null)}
            disabled={busy}
          >
            ยกเลิก
          </button>
          <button
            className="button button-danger"
            disabled={busy}
            onClick={deleteCamera}
          >
            {busy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Trash2 size={16} />
            )}
            ยืนยันลบกล้อง
          </button>
        </div>
      </Modal>
      <Modal
        open={!!taskCamera}
        title={`งาน AI · ${taskCamera?.name || ""}`}
        width={840}
        onClose={() => setTaskCamera(null)}
      >
        {taskCamera && <TaskEditor camera={taskCamera} />}
      </Modal>
      <Modal
        open={!!preview}
        title={`ภาพสด · ${preview?.name || ""}`}
        width={840}
        onClose={() => setPreview(null)}
      >
        {preview && <LivePlayer cameraId={preview.id} />}
      </Modal>
    </div>
  );
}
function CameraForm({
  camera,
  startWithPreview = false,
  onBusy,
  onCancel,
  onSaved,
}: {
  camera: CameraType | null;
  startWithPreview?: boolean;
  onBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(camera?.name || ""),
    [location, setLocation] = useState(camera?.location || ""),
    [description, setDescription] = useState(camera?.description ?? ""),
    [enabled, setEnabled] = useState(camera?.enabled ?? true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const [step, setStep] = useState(startWithPreview ? 2 : 0);
  const formRef = useRef<HTMLFormElement>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const steps = ["ข้อมูลกล้อง", "การเชื่อมต่อ", "พรีวิวและเส้นนับ", "ตรวจสอบและบันทึก"];
  useEffect(() => {
    stepHeading.current?.focus({ preventScroll: true });
    formRef.current?.closest("dialog")?.scrollTo({ top: 0 });
  }, [step]);
  function next() {
    if (!formRef.current?.reportValidity()) return;
    if (step === 0 && !name.trim()) {
      setError("กรุณาระบุชื่อกล้อง");
      return;
    }
    if (step === 1 && !camera && !connection.brandSelected) {
      setError("กรุณาเลือกยี่ห้อกล้องก่อนตั้งค่าการเชื่อมต่อ");
      return;
    }
    if (step === 1 && (connectionError || (!camera && !rtsp))) {
      setError(connectionError || "กรุณาระบุ URL สตรีม RTSP");
      return;
    }
    setError("");
    setStep((current) => Math.min(current + 1, steps.length - 1));
  }
  const [connection, setConnection] = useState(() =>
    initialConnection(!!camera),
  );
  let rtsp = "",
    connectionError = "";
  try {
    rtsp = buildRtsp(connection);
  } catch (e) {
    connectionError = errorMessage(e);
  }
  const [showLine, setShowLine] = useState(startWithPreview),
    [countingLine, setCountingLine] = useState<CountingLine | null>(null);
  const defaults = {
    line_x_percent: camera?.line_x_percent ?? 55,
    line_position_percent: camera?.line_position_percent ?? 55,
    process_every: camera?.process_every ?? 5,
    confidence: camera?.confidence ?? 0.45,
    imgsz: camera?.imgsz ?? 416,
  };
  const [processing, setProcessing] = useState(() =>
    Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [key, String(value)]),
    ),
  );
  function changeProcessing(key: string, value: string) {
    const percent = Number(value),
      vertical =
        countingLine &&
        ["LEFT_TO_RIGHT", "RIGHT_TO_LEFT"].includes(countingLine.in_direction);
    if (
      countingLine &&
      value !== "" &&
      Number.isInteger(percent) &&
      percent >= 0 &&
      percent <= 100 &&
      (key === "line_position_percent" ||
        (key === "line_x_percent" && vertical))
    ) {
      setCountingLine({ ...countingLine, percent });
      setProcessing((current) => ({
        ...current,
        [key]: value,
        line_position_percent: value,
        ...(vertical ? { line_x_percent: value } : {}),
      }));
    } else setProcessing((current) => ({ ...current, [key]: value }));
  }
  const processingFields = [
    {
      key: "line_x_percent",
      label: "ตำแหน่งเส้นแกน X (%)",
      min: 0,
      max: 100,
      step: 1,
    },
    {
      key: "line_position_percent",
      label: "ตำแหน่งเส้นนับ (%)",
      min: 0,
      max: 100,
      step: 1,
    },
    {
      key: "process_every",
      label: "ประมวลผลทุกกี่เฟรม",
      min: 1,
      max: 1000000,
      step: 1,
    },
    {
      key: "confidence",
      label: "ความมั่นใจของกล้อง",
      min: 0,
      max: 1,
      step: 0.0001,
    },
    { key: "imgsz", label: "ขนาดภาพของกล้อง", min: 1, max: 8192, step: 1 },
  ];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (step < steps.length - 1) {
      next();
      return;
    }
    setError("");
    if (!name.trim()) {
      setStep(0);
      setError("กรุณาระบุชื่อกล้อง");
      return;
    }
    if (connectionError) {
      setStep(1);
      setError(connectionError);
      return;
    }
    if ((!camera || rtsp.trim()) && !/^rtsps?:\/\/[^\s]+$/i.test(rtsp.trim())) {
      setStep(1);
      setError("กรุณาระบุ URL ที่ขึ้นต้นด้วย rtsp:// หรือ rtsps://");
      return;
    }
    setSaving(true);
    onBusy(true);
    try {
      const fields = {
        name: name.trim(),
        location: location.trim(),
        enabled,
        ...(description !== (camera?.description ?? "") ? { description } : {}),
        ...Object.fromEntries(
          Object.entries(processing)
            .filter(
              ([key, value]) =>
                value !== String(defaults[key as keyof typeof defaults]),
            )
            .map(([key, value]) => [key, Number(value)]),
        ),
        ...(rtsp.trim() ? { rtsp_url: rtsp.trim() } : {}),
      };
      await requestJson("/api/admin/cameras", {
        method: camera ? "PATCH" : "POST",
        body: JSON.stringify(
          camera
            ? {
                id: camera.id,
                patch: fields,
                ...(countingLine ? { counting_line: countingLine } : {}),
              }
            : {
                ...fields,
                ...(countingLine ? { counting_line: countingLine } : {}),
              },
        ),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
      onBusy(false);
    }
  }
  return (
    <form ref={formRef} onSubmit={submit} className="form-stack camera-wizard">
      <ol className="camera-wizard-progress" aria-label="ขั้นตอนตั้งค่ากล้อง">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            data-complete={index < step}
          >
            <span>{index < step ? "✓" : index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <h3 ref={stepHeading} tabIndex={-1} className="camera-wizard-title">
        ขั้นตอน {step + 1} จาก {steps.length} · {steps[step]}
      </h3>
      {step === 2 && (
        <p className="form-intro">
          ดูภาพและตั้งเส้นนับได้ตามต้องการ หรือกดถัดไปเพื่อข้ามขั้นตอนนี้
        </p>
      )}
      {error && <ErrorNotice message={error} />}
      {step === 0 && (
        <>
          <label className="field">
            ชื่อกล้อง <span className="required">*</span>
            <input
              autoFocus
              required
              maxLength={255}
              placeholder="เช่น กล้องทางเข้าหลัก"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="field">
            สถานที่ติดตั้ง
            <input
              maxLength={255}
              placeholder="เช่น อาคาร A · ประตู 1"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </label>
        </>
      )}
      {step === 1 && (
        <CameraConnectionEditor
          value={connection}
          onChange={setConnection}
          editing={!!camera}
          url={rtsp}
          error={connectionError}
        />
      )}
      {step === 2 && (
        <>
          <div className="line-setup-toggle">
            <button
              type="button"
              className="button"
              aria-expanded={showLine}
              onClick={() => setShowLine((v) => !v)}
            >
              {showLine ? "ซ่อนพรีวิวเส้นนับ" : "พรีวิวและตั้งเส้นนับรถ"}
            </button>
            {countingLine && (
              <span className="footnote">
                แก้ไขเส้นแล้ว · กดบันทึกกล้องเพื่อใช้ค่าใหม่
              </span>
            )}
          </div>
          {showLine && (
            <CameraCountingSetup
              camera={camera}
              rtsp={rtsp}
              value={countingLine}
              disabled={saving}
              onChange={(line) => {
                setCountingLine(line);
                setProcessing((current) => ({
                  ...current,
                  line_position_percent: String(line.percent),
                  ...(["LEFT_TO_RIGHT", "RIGHT_TO_LEFT"].includes(
                    line.in_direction,
                  )
                    ? { line_x_percent: String(line.percent) }
                    : {}),
                }));
              }}
            />
          )}
        </>
      )}
      {step === 3 && (
        <>
          <p className="form-intro">
            กล้อง: {name} · {location || "ยังไม่ระบุสถานที่"} ·{" "}
            {rtsp ? "ใช้การเชื่อมต่อที่ระบุใหม่" : "ใช้การเชื่อมต่อเดิม"}
          </p>
          <label className="field">
            รายละเอียดกล้อง
            <textarea
              maxLength={255}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <details className="camera-processing">
            <summary>ตั้งค่าการประมวลผลของกล้อง</summary>
            <p className="form-intro">ค่าพื้นฐานของกล้อง เส้นทั้งสองช่องตั้งค่าแยกกันได้</p>
            <div className="two-fields">
              {processingFields.map((field) => (
                <label className="field" key={field.key}>
                  {field.label}
                  <input
                    type="number"
                    required
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    value={processing[field.key]}
                    onChange={(e) =>
                      changeProcessing(field.key, e.target.value)
                    }
                  />
                  <small>{field.key}</small>
                </label>
              ))}
            </div>
          </details>
          {camera && (
            <p className="footnote">
              รหัสกล้อง {camera.id}
              {camera.created_at &&
                ` · สร้าง ${dateTime(camera.created_at, { year: "numeric" })}`}
              {camera.updated_at &&
                ` · แก้ไข ${dateTime(camera.updated_at, { year: "numeric" })}`}
            </p>
          )}
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>
              <strong>เปิดใช้งานกล้อง</strong>
              <small>อนุญาตให้ระบบใช้กล้องนี้ในการตรวจจับ</small>
            </span>
          </label>
        </>
      )}
      <div className="form-actions">
        <button
          className="button"
          type="button"
          disabled={saving}
          onClick={onCancel}
        >
          ยกเลิก
        </button>
        {step > 0 && (
          <button
            className="button"
            type="button"
            disabled={saving}
            onClick={() => {
              setError("");
              setStep((current) => current - 1);
            }}
          >
            ย้อนกลับ
          </button>
        )}
        {step < steps.length - 1 ? (
          <button className="button button-primary" type="submit">
            ถัดไป
          </button>
        ) : (
          <button
            className="button button-primary"
            disabled={saving}
            type="submit"
          >
            {saving ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Check size={16} />
            )}
            บันทึกกล้อง
          </button>
        )}
      </div>
    </form>
  );
}
function TaskEditor({ camera }: { camera: CameraType }) {
  const tasks = useApi(
      `/api/admin/tasks?camera_id=${encodeURIComponent(camera.id)}`,
      normalizeTasks,
    ),
    notify = useToast();
  const known = DETECTION_TYPES.map((d) => ({ key: d.key, label: d.nav })),
    extra = (tasks.data || [])
      .filter((t) => !known.some((d) => d.key === t.task_type))
      .map((t) => ({ key: t.task_type, label: t.task_type }));
  return (
    <div>
      <p className="form-intro">
        เลือกงานที่ต้องการให้ AI วิเคราะห์ บันทึกแต่ละงานเพื่อใช้การตั้งค่าใหม่
      </p>
      {tasks.error && (
        <ErrorNotice message={tasks.error} onRetry={tasks.retry} />
      )}{" "}
      {tasks.loading && !tasks.data ? (
        <LoadingState />
      ) : (
        tasks.data && (
          <div className="task-list">
            {[...known, ...extra].map((d) => (
              <TaskRow
                key={`${d.key}-${JSON.stringify(tasks.data?.find((t) => t.task_type === d.key))}`}
                label={d.label}
                camera={camera}
                taskType={d.key}
                task={tasks.data?.find((t) => t.task_type === d.key)}
                onSaved={() => {
                  notify("บันทึกงาน AI แล้ว");
                  tasks.retry();
                }}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}
function TaskRow({
  label,
  camera,
  taskType,
  task,
  onSaved,
}: {
  label: string;
  camera: CameraType;
  taskType: string;
  task?: CameraTask;
  onSaved: () => void;
}) {
  const [enabled, setEnabled] = useState(task?.enabled ?? false),
    [config, setConfig] = useState(JSON.stringify(task?.config || {}, null, 2)),
    [expanded, setExpanded] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const dirty =
    !task ||
    enabled !== (task?.enabled ?? false) ||
    config !== JSON.stringify(task?.config || {}, null, 2);
  async function save() {
    setError("");
    let parsed: Record<string, unknown>;
    try {
      parsed = parseConfig(config, taskFields(taskType));
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setSaving(true);
    try {
      await requestJson("/api/admin/tasks", {
        method: "POST",
        body: JSON.stringify({
          camera_id: camera.id,
          task_type: taskType,
          enabled,
          config: parsed,
        }),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }
  const Icon = domainIcons[taskType as keyof typeof domainIcons] || Settings2;
  return (
    <div className="task-row">
      <div className="task-header">
        <span className="task-icon">
          <Icon size={20} />
        </span>
        <div className="task-title">
          <strong>{label}</strong>
          <button
            className="text-button"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? "ซ่อนการตั้งค่า" : "การตั้งค่าเพิ่มเติม"}
          </button>
        </div>
        <label className="switch">
          <input
            aria-label={`เปิดงาน ${label}`}
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            disabled={saving}
          />
          <span />
        </label>
        <button
          className="button button-small"
          disabled={!dirty || saving}
          onClick={save}
        >
          {saving ? (
            <LoaderCircle size={14} className="spin" />
          ) : (
            <Check size={14} />
          )}
          บันทึก
        </button>
      </div>
      {expanded && (
        <div className="task-settings-body">
          {taskType === "vehicle_count" && (
            <details className="task-line-preview">
              <summary>พรีวิวและวางเส้นนับบนภาพ</summary>
              <TaskCountingPreview
                camera={camera}
                config={config}
                enabled={enabled}
                disabled={saving}
                onChange={(line) => {
                  try {
                    const parsed = parseConfig(config, taskFields(taskType));
                    setConfig(
                      JSON.stringify(
                        {
                          ...parsed,
                          line_percent: line.percent,
                          line_start:
                            line.mode === "segment"
                              ? line.line_start
                              : undefined,
                          line_end:
                            line.mode === "segment" ? line.line_end : undefined,
                          roi_polygon:
                            line.mode === "segment"
                              ? line.roi_polygon
                              : undefined,
                          count_anchor:
                            line.mode === "segment"
                              ? "bottom_center"
                              : undefined,
                          line_orientation:
                            line.mode === "segment"
                              ? "segment"
                              : ["LEFT_TO_RIGHT", "RIGHT_TO_LEFT"].includes(
                                    line.in_direction,
                                  )
                                ? "vertical"
                                : "horizontal",
                          in_direction: line.in_direction,
                        },
                        null,
                        2,
                      ),
                    );
                    setEnabled(line.enabled);
                  } catch (e) {
                    setError(errorMessage(e));
                  }
                }}
              />
            </details>
          )}
          <ConfigEditor
            value={config}
            onChange={setConfig}
            fields={taskFields(taskType)}
            label={`การตั้งค่า ${label}`}
            disabled={saving}
          />
          {task?.id ? (
            <>
              <p className="footnote">
                รหัสงาน {task.id}
                {task.updated_at &&
                  ` · แก้ไข ${dateTime(task.updated_at, { year: "numeric" })}`}
              </p>
              <TaskModelsEditor taskId={task.id} />
            </>
          ) : (
            <p className="form-intro">บันทึกงานนี้ก่อน เพื่อเริ่มเลือกโมเดล</p>
          )}
        </div>
      )}
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function TaskCountingPreview({
  camera,
  config,
  enabled,
  disabled,
  onChange,
}: {
  camera: CameraType;
  config: string;
  enabled: boolean;
  disabled: boolean;
  onChange: (line: CountingLine) => void;
}) {
  const [open, setOpen] = useState(false);
  let parsed: Record<string, unknown>;
  try {
    parsed = parseConfig(config, taskFields("vehicle_count"));
  } catch {
    return <p className="inline-error">แก้ไข JSON ให้ถูกต้องก่อนเปิดพรีวิว</p>;
  }
  return (
    <>
      {!open ? (
        <button
          type="button"
          className="button button-small"
          onClick={() => setOpen(true)}
        >
          เปิดภาพสำหรับวางเส้น
        </button>
      ) : (
        <CountingLineEditor
          cameraId={camera.id}
          value={lineFromConfig(parsed, camera, enabled)}
          onChange={onChange}
          disabled={disabled}
        />
      )}
    </>
  );
}
