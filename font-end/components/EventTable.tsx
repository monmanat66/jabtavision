"use client";
import { useMemo, useState } from "react";
import type { DetectionEvent } from "@/lib/types";
import { dateTime, directionLabel, number } from "@/lib/format";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  ScanLine,
} from "./Icons";
import { EmptyState } from "./ui/Feedback";
export default function EventTable({
  events,
  domain = "summary",
}: {
  events: DetectionEvent[];
  domain?: string;
}) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return events.filter((e) =>
      [
        e.camera_name,
        e.vehicle_type,
        e.plate_text,
        e.plate_province,
        e.vehicle_color,
        e.vehicle_model,
        e.gender,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [events, search]);
  const pages = Math.max(1, Math.ceil(filtered.length / 8)),
    current = Math.min(page, pages - 1),
    rows = filtered.slice(current * 8, (current + 1) * 8);
  const detail = (e: DetectionEvent) =>
    domain === "license_plate"
      ? e.plate_text || "อ่านทะเบียนไม่ได้"
      : domain === "people_count"
        ? { male: "ชาย", female: "หญิง", unknown: "ไม่ระบุ" }[e.gender] ||
          e.gender ||
          e.vehicle_type
        : domain === "vehicle_model"
          ? e.vehicle_model || e.vehicle_type
          : domain === "vehicle_color"
            ? e.vehicle_color || e.vehicle_type
            : e.plate_text || e.vehicle_type;
  return (
    <section className="panel events-panel">
      <div className="panel-heading">
        <div>
          <h2>
            เหตุการณ์ที่ตรวจพบ{" "}
            <span className="count-badge">{number(events.length)}</span>
          </h2>
          <p>รายการล่าสุดในช่วงเวลาที่เลือก · เวลาไทย</p>
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="ค้นหาเหตุการณ์"
            placeholder="ค้นหากล้อง ประเภท หรือทะเบียน…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>เหตุการณ์ / ประเภท</th>
              <th>กล้อง</th>
              <th>วันและเวลา</th>
              <th>ทิศทาง</th>
              <th className="align-right">ความมั่นใจ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e, i) => (
              <tr key={`${e.id}-${i}`}>
                <td>
                  <div className="event-cell">
                    <span className="event-icon">
                      <ScanLine size={18} />
                    </span>
                    <div>
                      <strong>{detail(e)}</strong>
                      <small>{e.plate_province || e.vehicle_type}</small>
                    </div>
                  </div>
                </td>
                <td>{e.camera_name}</td>
                <td className="muted">{dateTime(e.counted_at)}</td>
                <td>
                  <span className={`direction ${e.direction || "neutral"}`}>
                    {e.direction === "in" ? (
                      <ArrowDownLeft size={13} />
                    ) : e.direction === "out" ? (
                      <ArrowUpRight size={13} />
                    ) : null}
                    {directionLabel(e.direction)}
                  </span>
                </td>
                <td className="align-right">
                  <span className="confidence">
                    {e.confidence === null
                      ? "—"
                      : `${Math.round(e.confidence * 100)}%`}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && (
        <EmptyState
          title={search ? "ไม่พบเหตุการณ์ที่ค้นหา" : "ยังไม่มีเหตุการณ์ในช่วงนี้"}
          description={
            search
              ? "ลองใช้ชื่อกล้อง ประเภท หรือทะเบียนอื่น"
              : "เมื่อกล้องส่งข้อมูล เหตุการณ์จะแสดงที่นี่"
          }
        />
      )}
      <div className="table-footer">
        <span>
          {filtered.length
            ? `${number(current * 8 + 1)}–${number(Math.min((current + 1) * 8, filtered.length))} จาก ${number(filtered.length)} รายการ`
            : "0 รายการ"}
        </span>
        <div className="pagination">
          <button
            className="icon-button"
            aria-label="หน้าก่อนหน้า"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft size={17} />
          </button>
          <span>
            หน้า {current + 1} / {pages}
          </span>
          <button
            className="icon-button"
            aria-label="หน้าถัดไป"
            disabled={current === pages - 1}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
