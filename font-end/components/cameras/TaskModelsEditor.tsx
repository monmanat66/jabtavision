"use client";
import { useState, type FormEvent } from "react";
import { useApi } from "@/lib/use-api";
import { normalizeTaskModels } from "@/lib/normalize";
import { requestJson, errorMessage } from "@/lib/client-api";
import type { ModelAssignment, ModelChoice } from "@/lib/types";
import { dateTime } from "@/lib/format";
import { ErrorNotice, LoadingState } from "../ui/Feedback";
import { useToast } from "../ui/Toast";
import ConfigEditor, { modelFields, parseConfig } from "./ConfigEditor";

export default function TaskModelsEditor({ taskId }: { taskId: string }) {
  const data = useApi(
      `/api/admin/task-models?camera_task_id=${encodeURIComponent(taskId)}`,
      normalizeTaskModels,
    ),
    notify = useToast();
  const [adding, setAdding] = useState(false);
  const choices = data.data?.models ?? [],
    assignments = data.data?.assignments ?? [];
  const remaining = choices.filter(
    (model) => !assignments.some((a) => a.model_id === model.id),
  );
  function saved() {
    notify("บันทึกโมเดลของงานแล้ว");
    setAdding(false);
    data.retry();
  }
  return (
    <section className="task-models-section" aria-label="โมเดลของงาน">
      <div className="assignment-heading">
        <div>
          <h3>โมเดลของงาน</h3>
          <p>เลือกโมเดลจากคลังเดิม พร้อมลำดับและค่าเฉพาะงานนี้</p>
        </div>
        <button
          type="button"
          className="button button-small"
          disabled={!remaining.length || adding || data.loading || !!data.error}
          onClick={() => setAdding(true)}
        >
          เพิ่มโมเดล
        </button>
      </div>
      {data.error && <ErrorNotice message={data.error} onRetry={data.retry} />}
      {data.loading && !data.data ? (
        <LoadingState />
      ) : (
        data.data && (
          <>
            {!assignments.length && (
              <p className="form-intro">ยังไม่ได้กำหนดโมเดลให้กับงานนี้</p>
            )}
            {assignments.map((assignment) => (
              <AssignmentCard
                key={`${assignment.id}-${JSON.stringify(assignment)}`}
                taskId={taskId}
                assignment={assignment}
                models={choices}
                onSaved={saved}
              />
            ))}
            {adding && (
              <AssignmentForm
                taskId={taskId}
                models={remaining}
                onSaved={saved}
                onCancel={() => setAdding(false)}
              />
            )}
            {!choices.length && (
              <p className="form-intro">ยังไม่มีโมเดลสำหรับงานประเภทนี้ในคลัง</p>
            )}
          </>
        )
      )}
      <p className="footnote">
        การตั้งค่านี้ไม่เปลี่ยนโมเดลในคลัง · การเริ่มใช้ค่าใหม่ขึ้นอยู่กับ AI worker
      </p>
    </section>
  );
}
function AssignmentCard({
  taskId,
  assignment,
  models,
  onSaved,
}: {
  taskId: string;
  assignment: ModelAssignment;
  models: ModelChoice[];
  onSaved: () => void;
}) {
  const [editing, setEditing] = useState(false),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function remove() {
    setBusy(true);
    setError("");
    try {
      await requestJson(
        `/api/admin/task-models?id=${encodeURIComponent(assignment.id)}`,
        { method: "DELETE" },
      );
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="assignment-row">
      <div className="assignment-heading">
        <div>
          <strong>
            {assignment.model_name}{" "}
            {assignment.model_version && `· ${assignment.model_version}`}
          </strong>
          <p>
            {assignment.enabled ? "เปิดการกำหนดโมเดล" : "ปิดการกำหนดโมเดล"} · ลำดับ{" "}
            {assignment.priority}
          </p>
        </div>
        <div className="assignment-actions">
          <button
            type="button"
            className="button button-small"
            disabled={busy}
            onClick={() => {
              setEditing(!editing);
              setConfirm(false);
            }}
          >
            {" "}
            {editing ? "ยกเลิกแก้ไข" : "แก้ไขโมเดล"}{" "}
          </button>
          <button
            type="button"
            className="button button-small danger-text"
            disabled={busy}
            onClick={() => {
              setConfirm(true);
              setEditing(false);
            }}
          >
            นำออก
          </button>
        </div>
      </div>
      {!assignment.model_enabled && (
        <p className="model-warning">
          โมเดลนี้ถูกปิดในคลัง จึงยังไม่พร้อมทำงานแม้เปิดการกำหนดโมเดลนี้
        </p>
      )}
      {assignment.assigned_at && (
        <p className="footnote">
          กำหนดเมื่อ {dateTime(assignment.assigned_at, { year: "numeric" })}
          {assignment.updated_at &&
            ` · แก้ไข ${dateTime(assignment.updated_at, { year: "numeric" })}`}
        </p>
      )}
      {confirm && (
        <div className="assignment-confirm">
          <p>นำโมเดลนี้ออกจากงาน? โมเดลในคลังยังคงอยู่</p>
          <button
            type="button"
            className="button button-small"
            disabled={busy}
            onClick={() => setConfirm(false)}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            className="button button-danger button-small"
            disabled={busy}
            onClick={remove}
          >
            ยืนยันนำออก
          </button>
        </div>
      )}
      {error && <ErrorNotice message={error} />}
      {editing && (
        <AssignmentForm
          taskId={taskId}
          assignment={assignment}
          models={models}
          onSaved={onSaved}
          onCancel={() => setEditing(false)}
        />
      )}
    </article>
  );
}
function AssignmentForm({
  taskId,
  assignment,
  models,
  onSaved,
  onCancel,
}: {
  taskId: string;
  assignment?: ModelAssignment;
  models: ModelChoice[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [modelId, setModelId] = useState(
      assignment?.model_id ?? models[0]?.id ?? "",
    ),
    [enabled, setEnabled] = useState(assignment?.enabled ?? true),
    [priority, setPriority] = useState(String(assignment?.priority ?? 100)),
    [config, setConfig] = useState(
      JSON.stringify(assignment?.config ?? {}, null, 2),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const model = models.find((m) => m.id === modelId);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      const parsed = parseConfig(config, modelFields),
        rank = Number(priority);
      if (
        !modelId ||
        !priority.trim() ||
        !Number.isInteger(rank) ||
        rank < 0 ||
        rank > 2147483647
      )
        throw Error("กรุณาเลือกโมเดลและระบุลำดับเป็นจำนวนเต็มตั้งแต่ 0");
      setBusy(true);
      const values = { enabled, priority: rank, config: parsed };
      await requestJson("/api/admin/task-models", {
        method: assignment ? "PATCH" : "POST",
        body: JSON.stringify(
          assignment
            ? { id: assignment.id, patch: values }
            : { camera_task_id: taskId, model_id: modelId, ...values },
        ),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="assignment-form form-stack" onSubmit={save}>
      <h3>{assignment ? "แก้ไขค่าของโมเดล" : "เพิ่มโมเดลให้กับงาน"}</h3>
      {error && <ErrorNotice message={error} />}
      <div className="two-fields">
        <label className="field">
          โมเดล
          <select
            required
            disabled={!!assignment || busy}
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">เลือกโมเดล</option>
            {models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.model_name}
                {m.model_version ? ` · ${m.model_version}` : ""}
                {!m.enabled ? " (ปิดในคลัง)" : ""}
                {m.is_default ? " · ค่าเริ่มต้น" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          ลำดับโมเดล
          <input
            type="number"
            min={0}
            max={2147483647}
            step={1}
            required
            value={priority}
            disabled={busy}
            onChange={(e) => setPriority(e.target.value)}
          />
          <small>รายการเรียงจากเลขน้อยไปมาก</small>
        </label>
      </div>
      {model && (
        <p className="form-intro">
          ค่าจากคลัง: {model.framework} · {model.device || "ไม่ระบุอุปกรณ์"} · ภาพ{" "}
          {model.imgsz} · ความมั่นใจ {model.confidence}
          {!model.enabled && " · โมเดลนี้ถูกปิดในคลัง"}
        </p>
      )}
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        <span>เปิดการกำหนดโมเดลนี้</span>
      </label>
      <ConfigEditor
        value={config}
        onChange={setConfig}
        fields={modelFields}
        label="config เฉพาะโมเดล"
        disabled={busy}
      />
      <div className="form-actions">
        <button
          type="button"
          className="button button-small"
          disabled={busy}
          onClick={onCancel}
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          className="button button-primary button-small"
          disabled={busy}
        >
          {busy ? "กำลังบันทึก…" : "บันทึกโมเดล"}
        </button>
      </div>
    </form>
  );
}
