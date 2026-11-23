"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson, errorMessage, setCsrfToken } from "@/lib/client-api";
export default function ChangePassword() {
  const [current, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError("รหัสผ่านใหม่ไม่ตรงกัน");
      return;
    }
    setBusy(true);
    try {
      await requestJson("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ current_password: current, password }),
      });
      setCsrfToken("");
      router.replace("/login");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-card">
        <h1>เปลี่ยนรหัสผ่าน</h1>
        <p>ตั้งรหัสผ่านส่วนตัวก่อนเริ่มใช้งาน หลังบันทึกจะต้องเข้าสู่ระบบใหม่ทุกอุปกรณ์</p>
        <form className="form-stack" onSubmit={submit}>
          {error && (
            <p role="alert" className="error-notice">
              {error}
            </p>
          )}
          <label className="field">
            รหัสผ่านปัจจุบัน
            <input
              required
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label className="field">
            รหัสผ่านใหม่
            <input
              required
              type="password"
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <small>12–128 ตัวอักษร</small>
          </label>
          <label className="field">
            ยืนยันรหัสผ่านใหม่
            <input
              required
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
          <button className="button button-primary" disabled={busy}>
            บันทึกรหัสผ่านใหม่
          </button>
        </form>
      </section>
    </main>
  );
}
