"use client";
import { useState, type FormEvent } from "react";
import { useApi } from "@/lib/use-api";
import { useAuth, type AuthUser } from "@/lib/auth";
import { requestJson, errorMessage } from "@/lib/client-api";
import { normalizeCameras } from "@/lib/normalize";
import type { Camera } from "@/lib/types";
import Modal from "@/components/ui/Modal";
import { ErrorNotice, LoadingState } from "@/components/ui/Feedback";
const roles = [
  ["super_admin", "Super Admin", "จัดการผู้ใช้และกล้องทั้งหมด"],
  ["master_admin", "Master Admin", "ดูแลกล้องที่สร้างเองหรือได้รับมอบหมาย"],
  ["admin", "Admin", "ดูข้อมูลและส่งออกรายงาน ไม่แก้ไขกล้อง"],
  ["user", "User", "ดูข้อมูลและภาพกล้อง ไม่ส่งออกรายงาน"],
];
const usersFrom = (data: unknown) => (data as { users: AuthUser[] }).users;
export default function Users() {
  const auth = useAuth(),
    users = useApi(
      auth.can("users.manage") ? "/api/auth/users" : null,
      usersFrom,
    ),
    cameras = useApi(
      auth.can("users.manage") ? "/api/cameras" : null,
      normalizeCameras,
    );
  const [editing, setEditing] = useState<AuthUser | null | undefined>(
      undefined,
    ),
    [busy, setBusy] = useState(false);
  if (!auth.can("users.manage"))
    return <ErrorNotice message="คุณไม่มีสิทธิ์จัดการผู้ใช้" />;
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h1>ผู้ใช้และสิทธิ์</h1>
          <p>Super Admin มอบหมายกล้องและกำหนดระดับของแต่ละบัญชี</p>
        </div>
        <button
          className="button button-primary"
          onClick={() => setEditing(null)}
        >
          เพิ่มผู้ใช้
        </button>
      </div>
      <div className="role-guide">
        {roles.map(([key, label, description]) => (
          <article className="panel" key={key}>
            <h2>{label}</h2>
            <p>{description}</p>
          </article>
        ))}
      </div>
      {users.error && (
        <ErrorNotice message={users.error} onRetry={users.retry} />
      )}{" "}
      {cameras.error && (
        <ErrorNotice message={cameras.error} onRetry={cameras.retry} />
      )}
      <section className="panel">
        <div className="panel-heading">
          <h2>บัญชีผู้ใช้</h2>
        </div>
        {users.loading && !users.data ? (
          <LoadingState />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ชื่อผู้ใช้</th>
                  <th>ชื่อแสดงผล</th>
                  <th>ระดับ</th>
                  <th>กล้อง</th>
                  <th>สถานะ</th>
                  <th>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {users.data?.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username}</td>
                    <td>{u.name}</td>
                    <td>{u.role}</td>
                    <td>
                      {u.camera_ids === null
                        ? "ทุกกล้อง"
                        : `${u.camera_ids.length} กล้อง`}
                    </td>
                    <td>{u.enabled ? "เปิดใช้งาน" : "ปิดใช้งาน"}</td>
                    <td>
                      <button
                        className="button button-small"
                        aria-label={`แก้ไขผู้ใช้ ${u.username}`}
                        onClick={() => setEditing(u)}
                      >
                        แก้ไข
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Modal
        open={editing !== undefined}
        title={editing ? `แก้ไขผู้ใช้ · ${editing.username}` : "เพิ่มผู้ใช้"}
        width={720}
        onClose={() => {
          if (!busy) setEditing(undefined);
        }}
      >
        {editing !== undefined && (
          <UserForm
            user={editing}
            cameras={cameras.data ?? []}
            onBusy={setBusy}
            onCancel={() => setEditing(undefined)}
            onSaved={() => {
              const self = editing?.id === auth.user?.id;
              setEditing(undefined);
              users.retry();
              if (self) auth.refresh();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
function UserForm({
  user,
  cameras,
  onBusy,
  onCancel,
  onSaved,
}: {
  user: AuthUser | null;
  cameras: Camera[];
  onBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [username, setUsername] = useState(user?.username ?? ""),
    [name, setName] = useState(user?.name ?? ""),
    [role, setRole] = useState(user?.role_code ?? "user"),
    [password, setPassword] = useState(""),
    [enabled, setEnabled] = useState(user?.enabled ?? true),
    [all, setAll] = useState(user?.camera_ids === null),
    [ids, setIds] = useState<string[]>(user?.camera_ids ?? []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    onBusy(true);
    try {
      await requestJson(
        user ? `/api/auth/users/${user.id}` : "/api/auth/users",
        {
          method: user ? "PATCH" : "POST",
          body: JSON.stringify({
            username,
            name,
            role,
            enabled,
            camera_ids:
              role === "super_admin" || (all && role !== "master_admin")
                ? null
                : ids,
            ...(password ? { password } : {}),
          }),
        },
      );
      setPassword("");
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      {error && <ErrorNotice message={error} />}
      <div className="two-fields">
        <label className="field">
          ชื่อผู้ใช้
          <input
            required
            pattern="[A-Za-z0-9_.\-]{3,64}"
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="field">
          ชื่อแสดงผล
          <input
            required
            maxLength={128}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        ระดับผู้ใช้
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          {roles.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        <small>{roles.find((r) => r[0] === role)?.[2]}</small>
      </label>
      <label className="field">
        {user ? "รหัสผ่านใหม่ (เว้นว่างเพื่อใช้เดิม)" : "รหัสผ่านเริ่มต้น"}
        <input
          required={!user}
          minLength={12}
          maxLength={128}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <small>
          12–128 ตัวอักษร ผู้ใช้ต้องเปลี่ยนรหัสผ่านเมื่อเข้าสู่ระบบครั้งแรกหรือหลังรีเซ็ต
        </small>
      </label>
      {role !== "super_admin" && (
        <fieldset className="camera-access">
          <legend>กล้องที่เข้าถึงได้</legend>
          {role !== "master_admin" && (
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={all}
                onChange={(e) => setAll(e.target.checked)}
              />
              <span>ทุกกล้อง รวมกล้องที่เพิ่มในอนาคต</span>
            </label>
          )}
          {(!all || role === "master_admin") &&
            cameras.map((c) => (
              <label key={c.id} className="checkbox-field">
                <input
                  type="checkbox"
                  checked={ids.includes(c.id)}
                  onChange={(e) =>
                    setIds((current) =>
                      e.target.checked
                        ? [...current, c.id]
                        : current.filter((id) => id !== c.id),
                    )
                  }
                />
                <span>
                  {c.name}
                  {!c.enabled ? " (ปิดใช้งาน)" : ""}
                </span>
              </label>
            ))}
          {role === "master_admin" && (
            <p className="footnote">
              กล้องที่ Master Admin เพิ่มเองจะได้รับสิทธิ์โดยอัตโนมัติ
            </p>
          )}
        </fieldset>
      )}
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        <span>เปิดใช้งานบัญชี</span>
      </label>
      <p className="footnote">
        การแก้สิทธิ์หรือรีเซ็ตรหัสผ่านจะให้บัญชีนี้เข้าสู่ระบบใหม่ทุกอุปกรณ์
      </p>
      <div className="form-actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={onCancel}
        >
          ยกเลิก
        </button>
        <button className="button button-primary" disabled={busy}>
          บันทึกผู้ใช้
        </button>
      </div>
    </form>
  );
}
