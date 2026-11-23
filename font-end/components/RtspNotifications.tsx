"use client";
import Link from "next/link";
import { useApi } from "@/lib/use-api";
import { dateTime } from "@/lib/format";
import { ErrorNotice } from "./ui/Feedback";
type Notification = {
  id: string;
  cameraName: string;
  failureCount: number;
  active: boolean;
  startedAt: string;
  lastFailedAt: string;
  recoveredAt: string | null;
};
type Feed = {
  notifications: Notification[];
  activeCount: number;
  threshold: number;
};
export function useRtspNotifications(enabled: boolean) {
  return useApi(enabled ? "/api/notifications" : null, (v) => v as Feed, 15000);
}
export default function RtspNotificationList({
  feed,
  onClose,
}: {
  feed: ReturnType<typeof useRtspNotifications>;
  onClose: () => void;
}) {
  if (feed.error)
    return <ErrorNotice message={feed.error} onRetry={feed.retry} />;
  if (!feed.data) return <p>กำลังโหลดการแจ้งเตือน…</p>;
  return (
    <div className="form-stack">
      <p className="footnote">
        แจ้งเตือนเมื่อ RTSP ล้มเหลวติดต่อกันเกิน 10 ครั้ง · อัปเดตทุก 15 วินาที ·
        เมื่ออ่านภาพได้จะปิดสถานะปัญหาอัตโนมัติ
      </p>
      {!feed.data.notifications.length && <p>ยังไม่มีรายการแจ้งเตือน RTSP</p>}
      {feed.data.notifications.map((n) => (
        <article
          key={n.id}
          className={`rtsp-notification ${n.active ? "is-active" : "is-recovered"}`}
        >
          <strong>{n.cameraName}</strong>
          <p>
            {n.active
              ? `เชื่อมต่อ RTSP ไม่สำเร็จ ${n.failureCount} ครั้งติดต่อกัน`
              : "กลับมาอ่านภาพได้แล้ว"}
          </p>
          <p className="footnote">
            เริ่มมีปัญหา {dateTime(n.startedAt)}
            <br />
            {n.active
              ? `ล้มเหลวล่าสุด ${dateTime(n.lastFailedAt)}`
              : `เชื่อมต่อกลับมา ${dateTime(n.recoveredAt!)}`}
          </p>
          {n.active && <p>กรุณาตรวจสอบไฟเลี้ยงกล้อง เครือข่าย และข้อมูล RTSP</p>}
          <Link
            className="button button-small"
            href="/cameras"
            onClick={onClose}
          >
            ไปตรวจสอบกล้อง
          </Link>
        </article>
      ))}
    </div>
  );
}
