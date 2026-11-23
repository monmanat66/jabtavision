"use client";
import { useState } from "react";
import CameraBrandPicker from "./CameraBrandPicker";
import { rtspBrands, maskedRtsp, type ConnectionDraft } from "@/lib/rtsp";
export default function CameraConnectionEditor({
  value,
  onChange,
  editing,
  url,
  error,
}: {
  value: ConnectionDraft;
  onChange: (value: ConnectionDraft) => void;
  editing: boolean;
  url: string;
  error: string;
}) {
  const [copyStatus, setCopyStatus] = useState("");
  function change(patch: Partial<ConnectionDraft>) {
    setCopyStatus("");
    onChange({ ...value, ...patch });
  }
  const manual = value.mode === "url" || value.brand === "other";
  return (
    <div className="camera-connection-grid">
      <CameraBrandPicker
        brand={value.brand}
        chosen={!!value.brandSelected}
        onSelect={(brand) =>
          change({
            brand,
            path: brand === value.brand ? value.path : "",
            brandSelected: true,
          })
        }
      >
        {value.brand !== "other" && (
          <label className="field">
            วิธีตั้งค่าการเชื่อมต่อ
            <select
              value={value.mode}
              onChange={(e) =>
                change({ mode: e.target.value as ConnectionDraft["mode"] })
              }
            >
              <option value="form">กรอกข้อมูล</option>
              <option value="url">ใส่ RTSP URL</option>
            </select>
          </label>
        )}
        <p className="footnote">{rtspBrands[value.brand].hint}</p>
        {manual ? (
          <label className="field camera-manual-url">
            URL สตรีม RTSP
            <input
              type="password"
              autoComplete="new-password"
              spellCheck={false}
              required={!editing}
              maxLength={2048}
              placeholder={
                editing
                  ? "เว้นว่างเพื่อใช้ URL เดิม"
                  : "rtsp://user:password@camera:554/path"
              }
              value={value.manual}
              onChange={(e) => change({ manual: e.target.value })}
            />
            <small>
              {editing
                ? "เว้นว่างเพื่อคง URL เดิม รวมถึงสตรีมเดิม"
                : "ใช้ URL ตามที่ระบุ โดยไม่เปลี่ยนเลขสตรีม"}
            </small>
          </label>
        ) : (
          <>
            <label className="field">
              Host / IP
              <input
                required
                placeholder="camera.example.com หรือ IP"
                value={value.host}
                onChange={(e) => change({ host: e.target.value })}
              />
            </label>
            <label className="field">
              พอร์ต RTSP
              <input
                required
                type="number"
                min={1}
                max={65535}
                value={value.port}
                onChange={(e) => change({ port: e.target.value })}
              />
            </label>
            <label className="field">
              ชื่อผู้ใช้กล้อง
              <input
                autoComplete="off"
                value={value.username}
                onChange={(e) => change({ username: e.target.value })}
              />
            </label>
            <label className="field">
              รหัสผ่านกล้อง
              <input
                type="password"
                autoComplete="new-password"
                value={value.password}
                onChange={(e) => change({ password: e.target.value })}
              />
            </label>
            <label className="field">
              ช่องกล้อง (Channel)
              <input
                required
                type="number"
                min={1}
                step={1}
                value={value.channel}
                onChange={(e) => change({ channel: e.target.value })}
              />
            </label>
            <label className="field">
              สตรีม
              <select
                aria-label="สตรีม"
                value={value.stream}
                onChange={(e) =>
                  change({
                    stream: e.target.value as ConnectionDraft["stream"],
                    path: "",
                  })
                }
              >
                <option value="main">Main Stream (ภาพหลัก)</option>
                <option value="sub">Sub Stream (ภาพรอง)</option>
              </select>
            </label>
            <details className="camera-connection-advanced">
              <summary>Path กำหนดเอง (ขั้นสูง)</summary>
              <label className="field">
                Path กำหนดเอง
                <input
                  spellCheck={false}
                  type="password"
                  autoComplete="new-password"
                  placeholder="เว้นว่างเพื่อใช้รูปแบบของแบรนด์"
                  value={value.path}
                  onChange={(e) => change({ path: e.target.value })}
                />
                <small>
                  Path นี้แทนรูปแบบอัตโนมัติทั้งหมด รวมถึง Main/Sub; เปลี่ยนสตรีมจะล้าง Path
                  กำหนดเอง
                </small>
              </label>
            </details>
          </>
        )}
        {error && (
          <p role="status" className="footnote">
            {error}
          </p>
        )}
        {url && (
          <>
            <p className="footnote" style={{ overflowWrap: "anywhere" }}>
              URL ตัวอย่าง (ซ่อนข้อมูลลับ): {maskedRtsp(url)}
              {!manual && !value.path.trim() && (
                <span>
                  {" "}
                  · Path: {new URL(url).pathname}
                  {new URL(url).search}
                </span>
              )}
            </p>
            <small>การคัดลอกจะรวมชื่อผู้ใช้ รหัสผ่าน และ Path เต็ม</small>
            <button
              className="button"
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setCopyStatus("คัดลอก URL แล้ว");
                } catch {
                  setCopyStatus(
                    "คัดลอกไม่ได้ กรุณาใช้เบราว์เซอร์ที่รองรับ Clipboard บน HTTPS หรือ localhost",
                  );
                }
              }}
            >
              คัดลอก URL พร้อมข้อมูลลับ
            </button>
            <span role="status" className="footnote">
              {copyStatus}
            </span>
          </>
        )}
        <small>ขั้นตอนถัดไปสามารถพรีวิวภาพและตั้งเส้นนับรถก่อนบันทึกได้</small>
      </CameraBrandPicker>
      {editing && !value.brandSelected && (
        <p className="footnote">
          หากใช้การเชื่อมต่อเดิม กดถัดไปได้เลย หรือเลือกยี่ห้อเพื่อตั้งค่าใหม่
        </p>
      )}
    </div>
  );
}
