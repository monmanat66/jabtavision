"use client";
import { mergeTruckPickup } from "@/lib/vehicle-analytics";
import type { Summary } from "@/lib/types";
import { useState } from "react";
import { number } from "@/lib/format";
import { EmptyState } from "./ui/Feedback";
const palette = Array.from({ length: 6 }, (_, i) => `var(--chart-${i + 1})`);
export function ActivityChart({ data }: { data: Summary | null }) {
  const series = data?.series || [],
    max = Math.max(1, ...series.map((s) => Math.max(s.in, s.out, s.total))),
    width = 760,
    height = 208,
    left = 42,
    plotW = width - left - 10,
    plotH = height - 28,
    step = plotW / Math.max(1, series.length),
    barW = Math.max(1, Math.min(12, step * 0.28));
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>แนวโน้มการตรวจจับ</h2>
          <p>จำนวนเหตุการณ์ตามช่วงเวลา</p>
        </div>
        <div className="chart-legend">
          <span>
            <i style={{ background: "var(--chart-in)" }} />
            เข้า
          </span>
          <span>
            <i style={{ background: "var(--chart-out)" }} />
            ออก
          </span>
          <span>
            <i style={{ background: "var(--chart-neutral)" }} />
            ไม่ระบุ
          </span>
        </div>
      </div>
      {!series.length ? (
        <EmptyState
          title="ยังไม่มีข้อมูลกราฟ"
          description="กราฟจะแสดงเมื่อมีข้อมูลในช่วงเวลาที่เลือก"
        />
      ) : (
        <div className="chart-wrap">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="กราฟจำนวนเหตุการณ์เข้า ออก และไม่ระบุทิศทาง"
          >
            <title>แนวโน้มการตรวจจับ</title>
            {[0, 0.25, 0.5, 0.75, 1].map((r) => (
              <g key={r}>
                <line
                  x1={left}
                  y1={plotH - r * plotH + 5}
                  x2={width}
                  y2={plotH - r * plotH + 5}
                  stroke="var(--border)"
                  strokeDasharray="4 4"
                />
                <text
                  x={left - 10}
                  y={plotH - r * plotH + 9}
                  textAnchor="end"
                  fill="var(--text-subtle)"
                  fontSize="10"
                >
                  {Math.ceil(max * r)}
                </text>
              </g>
            ))}
            {series.map((s, i) => {
              const x = left + i * step + step / 2,
                neutral = Math.max(0, s.total - s.in - s.out);
              return (
                <g key={i}>
                  <title>
                    {s.label}: เข้า {s.in}, ออก {s.out}, ไม่ระบุ {neutral}
                  </title>
                  {[s.in, s.out, neutral].map((v, j) => (
                    <rect
                      key={j}
                      x={x + (j - 1.5) * barW}
                      y={5 + plotH - (v / max) * plotH}
                      width={Math.max(1, barW - 2)}
                      height={(v / max) * plotH}
                      rx="2"
                      fill={
                        [
                          "var(--chart-in)",
                          "var(--chart-out)",
                          "var(--chart-neutral)",
                        ][j]
                      }
                    />
                  ))}
                  {(i % Math.max(1, Math.ceil(series.length / 8)) === 0 ||
                    i === series.length - 1) && (
                    <text
                      x={x}
                      y={height - 5}
                      textAnchor="middle"
                      fontSize="10"
                      fill="var(--text-subtle)"
                    >
                      {/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s.label)
                        ? `${s.label.slice(8, 10)}/${s.label.slice(5, 7)}`
                        : s.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}
export function Breakdown({
  data,
  title = "สัดส่วนการตรวจจับ",
  combineTrucks = false,
  directionFilter = false,
}: {
  data: Summary | null;
  title?: string;
  combineTrucks?: boolean;
  directionFilter?: boolean;
}) {
  const [direction, setDirection] = useState<"in" | "out" | "all">("in");
  const source = (data?.byType || []).map((item) => ({
    ...item,
    total:
      directionFilter && direction !== "all" ? item[direction] : item.total,
  }));
  const items = (combineTrucks ? mergeTruckPickup(source) : [...source])
      .filter((item) => item.total > 0)
      .sort((a, b) => b.total - a.total),
    sum = items.reduce((n, i) => n + i.total, 0);
  let start = 0;
  const stops = items
    .map((item, i) => {
      const end = start + (item.total / Math.max(1, sum)) * 100;
      const stop = `${palette[i % palette.length]} ${start}% ${end}%`;
      start = end;
      return stop;
    })
    .join(",");
  return (
    <section className="panel breakdown">
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          <p>
            {directionFilter
              ? `เฉพาะ${direction === "in" ? "รถเข้า" : direction === "out" ? "รถออก" : "เข้า + ออก + ไม่ระบุทิศทาง"} · ตามช่วงเวลาและกล้องที่เลือก`
              : "แยกตามประเภทที่ตรวจพบ"}
          </p>
        </div>
        {directionFilter && (
          <select
            className="breakdown-direction"
            aria-label="ทิศทางกราฟประเภทรถ"
            value={direction}
            onChange={(e) =>
              setDirection(e.target.value as "in" | "out" | "all")
            }
          >
            <option value="in">รถเข้า</option>
            <option value="out">รถออก</option>
            <option value="all">ทั้งหมด</option>
          </select>
        )}
      </div>
      {!sum ? (
        <EmptyState
          title="ยังไม่มีสัดส่วนข้อมูล"
          description="รอข้อมูลจากกล้องในช่วงที่เลือก"
        />
      ) : (
        <>
          <div
            className="donut"
            style={{ background: `conic-gradient(${stops})` }}
            role="img"
            aria-label={`รวม ${sum} เหตุการณ์`}
          >
            <div>
              <strong>{number(sum)}</strong>
              <span>เหตุการณ์</span>
            </div>
          </div>
          <div className="breakdown-list">
            {items.slice(0, 6).map((item, i) => (
              <div key={`${item.type}-${i}`}>
                <span className="breakdown-label">
                  <i style={{ background: palette[i % palette.length] }} />
                  {item.type}
                </span>
                <strong>
                  {number(item.total)}{" "}
                  <small>{Math.round((item.total / sum) * 100)}%</small>
                </strong>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function VehicleTrend({
  data,
  title,
}: {
  data: Summary | null;
  title: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const series = data?.series ?? [];
  const max = Math.max(1, ...series.map((s) => s.total));
  const step = 400 / Math.max(1, series.length);
  const barWidth = Math.max(1, Math.min(22, step * 0.64));
  const current = selected == null ? null : series[selected];
  return (
    <section className="panel vehicle-trend">
      <div className="panel-heading">
        <h2>{title}</h2>
      </div>
      {!series.length ? (
        <EmptyState
          title="ยังไม่มีข้อมูลกราฟ"
          description="กราฟจะแสดงเมื่อมีข้อมูลในช่วงที่เลือก"
        />
      ) : (
        <div className="chart-wrap">
          <svg
            viewBox="0 0 460 200"
            role="group"
            aria-label={`กราฟแท่งจำนวนรถ รวม ${number(series.reduce((sum, s) => sum + s.total, 0))} เหตุการณ์`}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((r) => (
              <g key={r}>
                <line
                  x1="40"
                  x2="440"
                  y1={160 - r * 130}
                  y2={160 - r * 130}
                  stroke="var(--border)"
                />
                <text
                  x="30"
                  y={164 - r * 130}
                  textAnchor="end"
                  fill="var(--text-secondary)"
                  fontSize="11"
                >
                  {number(Math.ceil(max * r))}
                </text>
              </g>
            ))}
            {series.map((s, i) => (
              <g key={s.label}>
                <rect
                  x={40 + step * (i + 0.5) - barWidth / 2}
                  y={160 - (s.total / max) * 130}
                  width={barWidth}
                  height={s.total ? (s.total / max) * 130 : 6}
                  rx="3"
                  fill={
                    s.total
                      ? "var(--chart-bar, var(--chart-mint))"
                      : "transparent"
                  }
                  stroke={selected === i ? "var(--accent)" : "transparent"}
                  tabIndex={0}
                  role="button"
                  aria-label={`${s.label}: ${number(s.total)} คัน`}
                  onMouseEnter={() => setSelected(i)}
                  onMouseLeave={() => setSelected(null)}
                  onFocus={() => setSelected(i)}
                  onBlur={() => setSelected(null)}
                  onClick={() => setSelected(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(i);
                    }
                  }}
                >
                  <title>
                    {s.label}: {number(s.total)} คัน
                  </title>
                </rect>
                {i % Math.max(1, Math.ceil(series.length / 5)) === 0 && (
                  <text
                    x={40 + step * (i + 0.5)}
                    y="187"
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--text-secondary)"
                  >
                    {s.label.length > 10 ? s.label.slice(11, 16) : s.label}
                  </text>
                )}
              </g>
            ))}
          </svg>
          <div className="chart-tooltip" aria-live="polite">
            {current
              ? `${current.label} · ${number(current.total)} คัน`
              : "แตะหรือเลื่อนเมาส์บนกราฟเพื่อดูจำนวนรถ"}
          </div>
        </div>
      )}
    </section>
  );
}
