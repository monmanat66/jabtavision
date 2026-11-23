"use client";
import { useId, useRef, useState } from "react";
import type { CountingLine } from "./CountingLineEditor";
import { roiLineCoverage } from "@/lib/counting-geometry";
type Point = [number, number];
export function LineModeToggle({
  value,
  onChange,
  disabled,
}: {
  value: CountingLine;
  onChange: (v: CountingLine) => void;
  disabled: boolean;
}) {
  return (
    <div className="range-group counting-mode" aria-label="รูปแบบเส้นนับ">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value.mode !== "segment"}
        className={value.mode !== "segment" ? "selected" : ""}
        onClick={() =>
          onChange({
            percent: value.percent,
            enabled: value.enabled,
            mode: "axis",
            in_direction: "LEFT_TO_RIGHT",
          })
        }
      >
        เส้นตั้ง / นอน
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={value.mode === "segment"}
        className={value.mode === "segment" ? "selected" : ""}
        onClick={() =>
          onChange({
            ...value,
            mode: "segment",
            in_direction: "NEGATIVE_TO_POSITIVE",
            line_start: value.line_start ?? [20, 55],
            line_end: value.line_end ?? [80, 55],
            roi_polygon: value.roi_polygon ?? [],
          })
        }
      >
        เส้นเฉียง 2 จุด + ROI
      </button>
    </div>
  );
}
export default function SegmentLineEditor({
  value,
  onChange,
  disabled,
  image,
  loaded,
  loading,
  error,
  captured,
  onRefresh,
  onLoad,
  onImageError,
  canRefresh,
}: {
  value: CountingLine;
  onChange: (v: CountingLine) => void;
  disabled: boolean;
  image: string;
  loaded: boolean;
  loading: boolean;
  error: string;
  captured: string;
  onRefresh: () => void;
  onLoad: () => void;
  onImageError: () => void;
  canRefresh: boolean;
}) {
  const [active, setActive] = useState("a");
  const dragging = useRef<string | null>(null),
    marker = useId().replace(/:/g, "");
  const a = value.line_start ?? [20, 55],
    b = value.line_end ?? [80, 55],
    roi = value.roi_polygon ?? [];
  const coverage = roiLineCoverage(a, b, roi);
  const clamp = (n: number) =>
    Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  function update(target: string, p: Point) {
    if (target === "a") onChange({ ...value, line_start: p });
    else if (target === "b") onChange({ ...value, line_end: p });
    else
      onChange({
        ...value,
        roi_polygon: roi.map((v, i) => (target === `roi-${i}` ? p : v)),
      });
  }
  const selected =
    active === "a"
      ? a
      : active === "b"
        ? b
        : (roi[Number(active.slice(4))] ?? a);
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
    sign = value.in_direction === "POSITIVE_TO_NEGATIVE" ? -1 : 1;
  const nx = (-(b[1] - a[1]) / length) * sign,
    ny = ((b[0] - a[0]) / length) * sign,
    mx = (a[0] + b[0]) / 2,
    my = (a[1] + b[1]) / 2;
  function pointer(e: React.PointerEvent<SVGSVGElement>, target: string) {
    const r = e.currentTarget.getBoundingClientRect();
    update(target, [
      clamp(((e.clientX - r.left) / r.width) * 100),
      clamp(((e.clientY - r.top) / r.height) * 100),
    ]);
  }
  return (
    <section className="counting-line-editor" aria-label="พรีวิวเส้นนับรถ">
      <div className="assignment-heading">
        <div>
          <h3>พรีวิวเส้นเฉียงและพื้นที่ตรวจจับ</h3>
          <p>ลากจุด A/B ให้พาดปากทาง · กรอบ ROI ใช้กันถนนด้านนอก</p>
        </div>
        <button
          type="button"
          className="button button-small"
          disabled={disabled || loading || !canRefresh}
          onClick={onRefresh}
        >
          {loading ? "กำลังดึงภาพ…" : image ? "อัปเดตภาพ" : "ดึงภาพจากกล้อง"}
        </button>
      </div>
      <LineModeToggle value={value} onChange={onChange} disabled={disabled} />
      <div className={`counting-preview ${loaded ? "has-image" : ""}`}>
        {image && (
          <img
            src={image}
            alt="ภาพจากกล้องสำหรับวางเส้นนับ"
            onLoad={onLoad}
            onError={onImageError}
          />
        )}
        {!loaded && (
          <div className="counting-placeholder">
            {loading ? "กำลังดึงภาพจริงจากกล้อง…" : error || "กำลังเตรียมพรีวิว…"}
          </div>
        )}
        {loaded && (
          <>
            <span className="counting-frame-label">
              ลูกศร = เข้า (IN) · จุดล่างกึ่งกลางรถ
            </span>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="group"
              aria-label="ปรับเส้นเฉียงและกรอบ ROI บนภาพ"
              tabIndex={disabled ? -1 : 0}
              onKeyDown={(e) => {
                if (disabled) return;
                let [x, y] = selected;
                const step = e.shiftKey ? 10 : 1;
                if (e.key === "ArrowLeft") x -= step;
                else if (e.key === "ArrowRight") x += step;
                else if (e.key === "ArrowUp") y -= step;
                else if (e.key === "ArrowDown") y += step;
                else return;
                e.preventDefault();
                update(active, [clamp(x), clamp(y)]);
              }}
              onPointerDown={(e) => {
                if (disabled) return;
                e.preventDefault();
                const target =
                  (e.target as Element).getAttribute("data-handle") ?? active;
                dragging.current = target;
                setActive(target);
                e.currentTarget.setPointerCapture(e.pointerId);
                pointer(e, target);
              }}
              onPointerMove={(e) => {
                if (
                  dragging.current &&
                  e.currentTarget.hasPointerCapture(e.pointerId)
                )
                  pointer(e, dragging.current);
              }}
              onPointerUp={(e) => {
                dragging.current = null;
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  e.currentTarget.releasePointerCapture(e.pointerId);
              }}
              onPointerCancel={() => {
                dragging.current = null;
              }}
            >
              <defs>
                <marker
                  id={marker}
                  markerWidth="5"
                  markerHeight="5"
                  refX="4"
                  refY="2.5"
                  orient="auto"
                >
                  <path d="M0,0 L5,2.5 L0,5 Z" fill="#64ffd5" />
                </marker>
              </defs>
              {!!roi.length && (
                <polygon
                  points={roi.map((p) => p.join(",")).join(" ")}
                  fill="#38d79d28"
                  stroke="#64ffd5"
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <line
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke="#142338"
                strokeWidth="6"
                vectorEffect="non-scaling-stroke"
              />
              <line
                className="segment-counting-line"
                x1={a[0]}
                y1={a[1]}
                x2={b[0]}
                y2={b[1]}
                stroke="#ffe066"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={mx - nx * 10}
                y1={my - ny * 10}
                x2={mx + nx * 10}
                y2={my + ny * 10}
                stroke="#64ffd5"
                strokeWidth="3"
                markerEnd={`url(#${marker})`}
                vectorEffect="non-scaling-stroke"
              />
              {[
                { id: "a", p: a, label: "A" },
                { id: "b", p: b, label: "B" },
                ...roi.map((p, i) => ({
                  id: `roi-${i}`,
                  p,
                  label: String(i + 1),
                })),
              ].map((h) => (
                <g key={h.id}>
                  <circle
                    data-handle={h.id}
                    cx={h.p[0]}
                    cy={h.p[1]}
                    r={active === h.id ? 1.7 : 1.3}
                    fill={h.id === "a" || h.id === "b" ? "#ffe066" : "#64ffd5"}
                    stroke="#142338"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={h.p[0] + 2}
                    y={h.p[1] - 1}
                    fill="white"
                    stroke="#142338"
                    strokeWidth=".3"
                    paintOrder="stroke"
                    fontSize="3"
                  >
                    {h.label}
                  </text>
                </g>
              ))}
            </svg>
          </>
        )}
      </div>
      {error && (
        <p className="inline-error" role="alert">
          {error}
        </p>
      )}
      <p className="footnote">
        {captured ? `ภาพนิ่งเวลา ${captured} · ` : ""}นับเฉพาะจุดล่างกึ่งกลางรถที่ข้ามช่วง
        A–B ภายใน ROI · ลูกศรคือทิศเข้า
      </p>
      <fieldset disabled={disabled}>
        <legend>ตำแหน่งจุดเส้นเฉียง (%)</legend>
        <div className="segment-coordinates">
          {[
            { id: "a", p: a, label: "A" },
            { id: "b", p: b, label: "B" },
          ].map((h) => (
            <div key={h.id}>
              <button
                type="button"
                className="button button-small"
                aria-pressed={active === h.id}
                onClick={() => setActive(h.id)}
              >
                เลือกจุด {h.label}
              </button>
              {([0, 1] as const).map((axis) => (
                <label className="field" key={axis}>
                  จุด {h.label} {axis === 0 ? "X" : "Y"} (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.1}
                    value={h.p[axis]}
                    onChange={(e) => {
                      if (e.target.value === "") return;
                      const p = [...h.p] as Point;
                      p[axis] = clamp(Number(e.target.value));
                      update(h.id, p);
                    }}
                  />
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="counting-directions">
          <button
            type="button"
            aria-pressed={value.in_direction === "NEGATIVE_TO_POSITIVE"}
            className={
              value.in_direction === "NEGATIVE_TO_POSITIVE" ? "selected" : ""
            }
            onClick={() =>
              onChange({ ...value, in_direction: "NEGATIVE_TO_POSITIVE" })
            }
          >
            IN ไปฝั่ง +
          </button>
          <button
            type="button"
            aria-pressed={value.in_direction === "POSITIVE_TO_NEGATIVE"}
            className={
              value.in_direction === "POSITIVE_TO_NEGATIVE" ? "selected" : ""
            }
            onClick={() =>
              onChange({ ...value, in_direction: "POSITIVE_TO_NEGATIVE" })
            }
          >
            กลับทิศ IN
          </button>
        </div>
      </fieldset>
      <fieldset disabled={disabled}>
        <legend>กรอบพื้นที่ตรวจจับ ROI</legend>
        {roi.length > 0 && coverage < 0.999 && (
          <p className="inline-error" role="alert">
            {coverage < 0.000001
              ? "เส้นนับอยู่นอก ROI ทั้งเส้น รถผ่านจะไม่ถูกนับ กรุณาขยายกรอบสีเขียวให้ครอบเส้น A–B"
              : `เส้นนับอยู่ใน ROI ${Math.round(coverage * 100)}% ส่วนที่อยู่นอกกรอบจะไม่นับรถ`}
          </p>
        )}
        <p className="footnote">
          ลากจุดสีเขียวให้ล้อมเฉพาะพื้นที่นับรถ เส้น A–B ต้องอยู่ในกรอบหรือบนขอบกรอบ
        </p>
        <div className="segment-roi-actions">
          {!roi.length ? (
            <button
              type="button"
              className="button button-small"
              onClick={() =>
                onChange({
                  ...value,
                  roi_polygon: [
                    [5, 5],
                    [95, 5],
                    [95, 95],
                    [5, 95],
                  ],
                })
              }
            >
              เพิ่มกรอบ ROI
            </button>
          ) : (
            <>
              <label className="field">
                จุด ROI ที่แก้ไข
                <select
                  value={active.startsWith("roi-") ? active : ""}
                  onChange={(e) => setActive(e.target.value)}
                >
                  <option value="" disabled>
                    เลือกจุด
                  </option>
                  {roi.map((_, i) => (
                    <option key={i} value={`roi-${i}`}>
                      จุด {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="button button-small"
                disabled={roi.length >= 16}
                onClick={() => {
                  const p = roi[roi.length - 1],
                    q = roi[0];
                  onChange({
                    ...value,
                    roi_polygon: [
                      ...roi,
                      [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2],
                    ],
                  });
                }}
              >
                เพิ่มจุด ROI
              </button>
              <button
                type="button"
                className="button button-small"
                onClick={() => {
                  setActive("a");
                  onChange({ ...value, roi_polygon: [] });
                }}
              >
                ล้างกรอบ ROI
              </button>
            </>
          )}
        </div>
        {active.startsWith("roi-") && roi[Number(active.slice(4))] && (
          <div className="two-fields">
            {([0, 1] as const).map((axis) => (
              <label className="field" key={axis}>
                ROI {axis === 0 ? "X" : "Y"} (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  value={selected[axis]}
                  onChange={(e) => {
                    if (e.target.value === "") return;
                    const p = [...selected] as Point;
                    p[axis] = clamp(Number(e.target.value));
                    update(active, p);
                  }}
                />
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={value.enabled}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        <span>เปิดงานนับรถของกล้องนี้</span>
      </label>
    </section>
  );
}
