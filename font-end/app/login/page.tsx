"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { requestJson, errorMessage, setCsrfToken } from "@/lib/client-api";
import { useAuth, type AuthUser } from "@/lib/auth";
import PageMascot from "@/components/PageMascot";
export default function Login() {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const router = useRouter(),
    auth = useAuth();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = (await requestJson("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      })) as { user: AuthUser };
      setCsrfToken(result.user.csrf);
      setPassword("");
      auth.refresh();
      router.replace(
        result.user.must_change_password ? "/change-password" : "/summary",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-card">
        <span className="brand-mark brand-mascot">
          <PageMascot />
        </span>
        <h1>JabTa Vision</h1>
        <p>เข้าสู่ระบบเพื่อดูแลกล้องและข้อมูลของคุณ</p>
        <form className="form-stack" onSubmit={submit}>
          {error && (
            <p className="error-notice" role="alert">
              {error}
            </p>
          )}
          <label className="field">
            ชื่อผู้ใช้
            <input
              autoFocus
              required
              autoComplete="username"
              maxLength={128}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="field">
            รหัสผ่าน
            <input
              required
              type="password"
              autoComplete="current-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="button button-primary" disabled={busy}>
            {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
          </button>
        </form>
        <small>ติดต่อ Super Admin หากลืมรหัสผ่านหรือยังไม่มีบัญชี</small>
      </section>
    </main>
  );
}
