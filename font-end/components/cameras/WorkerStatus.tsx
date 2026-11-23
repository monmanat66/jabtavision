"use client";
import { useApi } from "@/lib/use-api";
import { dateTime } from "@/lib/format";
import { ErrorNotice } from "../ui/Feedback";
type State =
  | "running"
  | "stale"
  | "stopped"
  | "unknown"
  | "disabled"
  | "not_started"
  | "stopping"
  | "reconnecting"
  | "no_frames";
const labels: Record<State, string> = {
  running: "กำลังทำงาน",
  stale: "ขาดสัญญาณจาก Worker",
  stopped: "หยุดทำงาน",
  unknown: "ยังยืนยันสถานะไม่ได้",
  disabled: "ไม่ได้เปิดงาน AI",
  not_started: "ยังไม่พบ Thread",
  stopping: "กำลังหยุด",
  reconnecting: "กำลังเชื่อมต่อ RTSP ใหม่",
  no_frames: "Thread ทำงาน แต่ยังไม่มีภาพล่าสุด",
};
type Status = {
  worker: {
    name: string;
    state: State;
    heartbeatAt: string | null;
    startedAt: string | null;
  };
  cameras: {
    cameraId: string;
    cameraName: string;
    state: State;
    failureCount: number;
    lastFrameAt: string | null;
    lastFailedAt: string | null;
  }[];
};
const time = (v: string | null) => (v ? dateTime(v) : "ยังไม่มีข้อมูล");
export default function WorkerStatus() {
  const feed = useApi("/api/workers", (v) => v as Status, 15000);
  return (
    <section className="worker-status-panel" aria-label="สถานะ Worker">
      <div className="assignment-heading">
        <div>
          <h2>สถานะ AI Worker</h2>
          <p className="footnote">
            ตรวจการทำงานของบริการ vehicle-ai และ Thread ของแต่ละกล้อง · อัปเดตทุก 15
            วินาที
          </p>
        </div>
        <button
          className="button button-small"
          type="button"
          onClick={feed.retry}
          disabled={feed.loading}
        >
          ตรวจสอบสถานะ
        </button>
      </div>
      {feed.error ? (
        <ErrorNotice
          message={feed.error}
          onRetry={feed.retry}
          stale={!!feed.data}
        />
      ) : !feed.data ? (
        <p>กำลังตรวจสอบ Worker…</p>
      ) : null}
      {feed.data && (
        <>
          <p
            role="status"
            className={`worker-state state-${feed.error ? "unknown" : feed.data.worker.state}`}
          >
            {feed.error
              ? "ข้อมูลล่าสุดอาจล้าสมัย"
              : `บริการหลัก: ${labels[feed.data.worker.state]}`}
          </p>
          <p className="footnote">
            เริ่มทำงาน {time(feed.data.worker.startedAt)} · ส่งสัญญาณล่าสุด{" "}
            {time(feed.data.worker.heartbeatAt)}
          </p>
          <details>
            <summary>ดูสถานะรายกล้อง ({feed.data.cameras.length})</summary>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>กล้อง</th>
                    <th>Worker / RTSP</th>
                    <th>ภาพล่าสุด</th>
                    <th>ล้มเหลวต่อเนื่อง</th>
                  </tr>
                </thead>
                <tbody>
                  {feed.data.cameras.map((c) => (
                    <tr key={c.cameraId}>
                      <td>{c.cameraName}</td>
                      <td>
                        <span
                          className={`worker-state state-${feed.error ? "unknown" : c.state}`}
                        >
                          {feed.error ? "ข้อมูลอาจล้าสมัย" : labels[c.state]}
                        </span>
                      </td>
                      <td>{time(c.lastFrameAt)}</td>
                      <td>{c.failureCount} ครั้ง</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <p className="footnote">
            หากไม่มีสัญญาณเกิน 90 วินาทีจะแจ้งว่าขาดสัญญาณ ซึ่งอาจเกิดจาก Worker
            หยุดหรือเชื่อมต่อฐานข้อมูลไม่ได้ · ภาพล่าสุดรายงานทุก 60 วินาที
          </p>
        </>
      )}
    </section>
  );
}
