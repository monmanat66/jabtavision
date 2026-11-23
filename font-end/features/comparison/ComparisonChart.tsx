"use client";
import { useState } from "react";
import { number } from "@/lib/format";
import { EmptyState } from "@/components/ui/Feedback";
import type { CompareRow } from "./model";
export default function ComparisonChart({
  rows,
  labelA,
  labelB,
  hourly,
}: {
  rows: CompareRow[];
  labelA: string;
  labelB: string;
  hourly: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null),
    [showA, setShowA] = useState(true),
    [showB, setShowB] = useState(true);
  const maximum = Math.max(
    1,
    ...rows.flatMap((r) => [showA ? (r.a ?? 0) : 0, showB ? (r.b ?? 0) : 0]),
  );
  const width = 1000,
    height = 300,
    left = 55,
    top = 20,
    plotWidth = 920,
    plotHeight = 230;
  const x = (i: number) =>
      left + (i * plotWidth) / Math.max(1, rows.length - 1),
    y = (n: number) => top + plotHeight - (n / maximum) * plotHeight;
  function segments(key: "a" | "b") {
    const lines: string[] = [];
    let part: string[] = [];
    rows.forEach((r, i) => {
      if (r[key] == null) {
        if (part.length) lines.push(part.join(" "));
        part = [];
      } else part.push(`${x(i)},${y(r[key]!)}`);
    });
    if (part.length) lines.push(part.join(" "));
    return lines;
  }
  const current = selected == null ? null : rows[selected];
  return (
    <section
      className="panel comparison-chart"
      aria-label="กราฟเปรียบเทียบสองช่วงเวลา"
    >
      <div className="panel-heading">
        <div>
          <h2>กราฟเปรียบเทียบปริมาณรถ</h2>
          <p>
            {hourly ? "เทียบชั่วโมงเดียวกัน" : "เทียบลำดับวันในแต่ละช่วง"} · หน่วย: เหตุการณ์
          </p>
        </div>
        <div className="comparison-legend">
          <button
            type="button"
            aria-pressed={showA}
            onClick={() => setShowA((v) => !v)}
          >
            <i className="comparison-dot-a" />A · {labelA}
          </button>
          <button
            type="button"
            aria-pressed={showB}
            onClick={() => setShowB((v) => !v)}
          >
            <i className="comparison-dot-b" />B · {labelB}
          </button>
        </div>
      </div>
      {!rows.some((r) => r.a != null || r.b != null) ? (
        <EmptyState
          title="ยังไม่มีข้อมูลในสองช่วงที่เลือก"
          description="เลือกเดือนหรือวันที่ซึ่งมีประวัติการตรวจจับ"
        />
      ) : (
        <>
          <div className="comparison-plot">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              role="group"
              aria-label="กราฟเส้นช่วง A และ B ตามลำดับวันหรือชั่วโมง"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((r) => (
                <g key={r}>
                  <line
                    x1={left}
                    x2={left + plotWidth}
                    y1={y(maximum * r)}
                    y2={y(maximum * r)}
                    stroke="var(--border)"
                  />
                  <text
                    x={left - 12}
                    y={y(maximum * r) + 4}
                    textAnchor="end"
                    fontSize={11}
                    fill="var(--text-secondary)"
                  >
                    {number(Math.ceil(maximum * r))}
                  </text>
                </g>
              ))}
              {(["a", "b"] as const).map(
                (key) =>
                  (key === "a" ? showA : showB) && (
                    <g
                      key={key}
                      stroke={
                        key === "a"
                          ? "var(--comparison-a)"
                          : "var(--comparison-b)"
                      }
                      fill="none"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                    >
                      {segments(key).map((s, i) => (
                        <polyline key={i} points={s} />
                      ))}
                      {rows.map(
                        (r, i) =>
                          r[key] != null && (
                            <circle
                              key={i}
                              cx={x(i)}
                              cy={y(r[key]!)}
                              r={selected === i ? 4 : 2.4}
                              fill="var(--panel)"
                            />
                          ),
                      )}
                    </g>
                  ),
              )}
              {rows.map((r, i) => (
                <g
                  key={i}
                  role="button"
                  tabIndex={0}
                  aria-label={`${hourly ? r.label : `ลำดับวันที่ ${r.label}`} ช่วง A ${r.a ?? "ไม่มีข้อมูล"} ช่วง B ${r.b ?? "ไม่มีข้อมูล"}`}
                  onMouseEnter={() => setSelected(i)}
                  onFocus={() => setSelected(i)}
                  onClick={() => setSelected(i)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(i);
                    }
                  }}
                >
                  <rect
                    x={x(i) - plotWidth / Math.max(2, rows.length - 1) / 2}
                    y={top}
                    width={plotWidth / Math.max(2, rows.length - 1)}
                    height={plotHeight}
                    fill="transparent"
                  />
                  {(i % Math.max(1, Math.ceil(rows.length / 12)) === 0 ||
                    i === rows.length - 1) && (
                    <text
                      x={x(i)}
                      y={height - 20}
                      textAnchor="middle"
                      fontSize={11}
                      fill="var(--text-secondary)"
                    >
                      {r.label}
                    </text>
                  )}
                </g>
              ))}
              {selected != null && (
                <line
                  pointerEvents="none"
                  x1={x(selected)}
                  x2={x(selected)}
                  y1={top}
                  y2={top + plotHeight}
                  stroke="var(--text-subtle)"
                  strokeDasharray="4 4"
                />
              )}
            </svg>
          </div>
          <div className="comparison-tooltip" aria-live="polite">
            {current
              ? `${hourly ? current.label : `ลำดับวันที่ ${current.label}`} · A: ${current.a == null ? "ไม่มีข้อมูล" : number(current.a)} · B: ${current.b == null ? "ไม่มีข้อมูล" : number(current.b)}${current.partial ? " · วันนี้ยังไม่ครบวัน" : ""}`
              : "แตะจุดหรือเลื่อนเมาส์บนกราฟเพื่อดูจำนวน"}
          </div>
        </>
      )}
    </section>
  );
}
