"use client";
import { useState } from "react";
import {
  ArrowLeftRight,
  RefreshCw,
  Download,
  ChartNoAxesCombined,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import { normalizeCameras, normalizeSummary } from "@/lib/normalize";
import { number, todayBangkok, dateTime } from "@/lib/format";
import { ErrorNotice, LoadingState } from "@/components/ui/Feedback";
import { downloadReportCSV } from "@/lib/exporters";
import {
  comparisonRows,
  comparisonStats,
  dateRange,
  monthPeriod,
  periodLabel,
  previousMonth,
  shiftDate,
  type Mode,
  type Period,
  type Metric,
} from "./model";
import ComparisonChart from "./ComparisonChart";

type Config = {
  mode: Mode;
  monthA: string;
  monthB: string;
  a: Period;
  b: Period;
  category: string;
  camera: string;
  metric: Metric;
};
function initial(): Config {
  const today = todayBangkok(),
    month = today.slice(0, 7);
  return {
    mode: "month",
    monthA: previousMonth(month),
    monthB: month,
    a: { from: shiftDate(today, -1), to: shiftDate(today, -1) },
    b: { from: today, to: today },
    category: "cars",
    camera: "",
    metric: "in",
  };
}
function periods(config: Config) {
  const a = config.mode === "month" ? monthPeriod(config.monthA) : config.a,
    b = config.mode === "month" ? monthPeriod(config.monthB) : config.b;
  dateRange(a);
  dateRange(b);
  return { a, b };
}
const percent = (n: number | null) =>
  n == null
    ? "—"
    : `${n > 0 ? "+" : ""}${n.toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`;
const amount = (n: number | null) => (n == null ? "—" : number(n));
const weekday = (date: string | null) =>
  date
    ? new Date(date + "T00:00:00Z").toLocaleDateString("th-TH", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        weekday: "short",
      })
    : "—";
export default function ComparisonView() {
  const auth = useAuth(),
    [draft, setDraft] = useState<Config>(initial),
    [applied, setApplied] = useState<Config>(initial),
    [validation, setValidation] = useState("");
  const cameras = useApi("/api/cameras", normalizeCameras);
  let selected: { a: Period; b: Period } | null = null,
    error = "";
  try {
    selected = periods(applied);
  } catch (e) {
    error = (e as Error).message;
  }
  const hourly = applied.mode === "day";
  const query = (period: Period | null) => {
    if (!period) return null;
    const p = new URLSearchParams({
      type: "vehicle_count",
      range: "custom",
      from: period.from,
      to: period.to,
      recent: "0",
      bucket: hourly ? "hour" : "day",
      category: applied.category,
    });
    if (applied.camera) p.set("cameras", applied.camera);
    return "/api/summary?" + p;
  };
  const a = useApi(query(selected?.a ?? null), normalizeSummary),
    b = useApi(query(selected?.b ?? null), normalizeSummary);
  const ready = !!(
    a.data &&
    b.data &&
    !a.error &&
    !b.error &&
    !a.loading &&
    !b.loading
  );
  const rows =
    a.data && b.data && selected
      ? comparisonRows(
          a.data,
          b.data,
          selected.a,
          selected.b,
          applied.metric,
          hourly,
          todayBangkok(),
        )
      : [];
  const stats = comparisonStats(rows),
    labelA = selected ? periodLabel(selected.a) : "ช่วง A",
    labelB = selected ? periodLabel(selected.b) : "ช่วง B";
  const metric =
    applied.metric === "in"
      ? "รถเข้า"
      : applied.metric === "out"
        ? "รถออก"
        : "เข้า + ออก + ไม่ระบุทิศทาง";
  const category =
    applied.category === "cars"
      ? "รถยนต์"
      : applied.category === "motorcycles"
        ? "มอเตอร์ไซค์"
        : "ยานพาหนะทุกประเภท";
  const formatAverage = (n: number | null) =>
    n == null ? "—" : n.toLocaleString("th-TH", { maximumFractionDigits: 1 });
  function apply(e: React.FormEvent) {
    e.preventDefault();
    try {
      periods(draft);
      setApplied({ ...draft });
      setValidation("");
      a.retry();
      b.retry();
    } catch (e) {
      setValidation((e as Error).message);
    }
  }
  function switchMode(mode: Mode) {
    setDraft((v) => ({
      ...v,
      mode,
      ...(mode === "day"
        ? {
            a: { from: v.a.from, to: v.a.from },
            b: { from: v.b.from, to: v.b.from },
          }
        : {}),
    }));
  }
  function dateChange(side: "a" | "b", field: "from" | "to", value: string) {
    setDraft((v) => ({
      ...v,
      [side]:
        v.mode === "day"
          ? { from: value, to: value }
          : { ...v[side], [field]: value },
    }));
  }
  function exportCSV() {
    if (!ready) return;
    downloadReportCSV(
      {
        name: "เปรียบเทียบปริมาณรถ",
        aoa: [
          ["รายงานเปรียบเทียบ", category, metric],
          ["ช่วง A", labelA],
          ["ช่วง B", labelB],
          ["กล้อง", applied.camera || "กล้องทั้งหมดที่มีสิทธิ์"],
          [
            "หมายเหตุ",
            "ผลต่าง B − A; ไม่คำนวณเปอร์เซ็นต์เมื่อฐาน A เป็น 0; — คือไม่มีข้อมูลหรือยังไม่ถึงเวลา",
          ],
          [
            hourly ? "ชั่วโมง" : "ลำดับวัน",
            "วันที่ A",
            "จำนวน A",
            "วันที่ B",
            "จำนวน B",
            "ผลต่าง B − A",
            "เปลี่ยนแปลง (%)",
            "สถานะ",
          ],
          ...rows.map((r) => [
            r.label,
            r.dateA ?? "",
            r.a ?? "—",
            r.dateB ?? "",
            r.b ?? "—",
            r.difference ?? "—",
            r.percent ?? "—",
            r.partial ? "ยังไม่ครบวัน" : "",
          ]),
        ],
      },
      `vehicle-comparison-${selected!.a.from}-${selected!.b.from}`,
    );
  }
  return (
    <div className="page comparison-page">
      <div className="page-heading">
        <div>
          <h1>เปรียบเทียบกราฟ</h1>
          <p>เปรียบเทียบปริมาณรถสองช่วงเวลา พร้อมรายงานผลต่าง</p>
        </div>
        <button
          className="button"
          onClick={() => {
            a.retry();
            b.retry();
            cameras.retry();
          }}
          aria-label="รีเฟรชข้อมูลเปรียบเทียบ"
        >
          <RefreshCw size={17} />
          รีเฟรช
        </button>
      </div>
      <form className="panel comparison-filters" onSubmit={apply}>
        <div className="comparison-filter-top">
          <div className="range-group" aria-label="รูปแบบการเปรียบเทียบ">
            {(
              [
                ["month", "รายเดือน"],
                ["day", "รายวัน"],
                ["custom", "กำหนดช่วงเอง"],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={draft.mode === value}
                className={draft.mode === value ? "selected" : ""}
                onClick={() => switchMode(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <p>ตั้งค่าแล้วกดเปรียบเทียบ</p>
        </div>
        <div className="comparison-periods">
          {(["a", "b"] as const).map((side) => (
            <fieldset key={side} className={`comparison-period period-${side}`}>
              <legend>
                <i />
                ช่วง {side.toUpperCase()}
              </legend>
              {draft.mode === "month" ? (
                <label className="field">
                  เดือนช่วง {side.toUpperCase()}
                  <input
                    type="month"
                    required
                    value={side === "a" ? draft.monthA : draft.monthB}
                    onChange={(e) =>
                      setDraft((v) => ({
                        ...v,
                        [side === "a" ? "monthA" : "monthB"]: e.target.value,
                      }))
                    }
                  />
                </label>
              ) : (
                <div className="two-fields">
                  <label className="field">
                    {draft.mode === "day" ? "วันที่" : "เริ่มวันที่"}ช่วง{" "}
                    {side.toUpperCase()}
                    <input
                      type="date"
                      required
                      value={draft[side].from}
                      onChange={(e) => dateChange(side, "from", e.target.value)}
                    />
                  </label>
                  {draft.mode === "custom" && (
                    <label className="field">
                      ถึงวันที่ช่วง {side.toUpperCase()}
                      <input
                        type="date"
                        required
                        value={draft[side].to}
                        onChange={(e) => dateChange(side, "to", e.target.value)}
                      />
                    </label>
                  )}
                </div>
              )}
            </fieldset>
          ))}
        </div>
        <div className="comparison-options">
          <label className="field">
            ประเภทรถ
            <select
              aria-label="ประเภทรถ"
              value={draft.category}
              onChange={(e) =>
                setDraft((v) => ({ ...v, category: e.target.value }))
              }
            >
              <option value="cars">รถยนต์ (รวมกระบะ/รถบรรทุก)</option>
              <option value="motorcycles">มอเตอร์ไซค์</option>
              <option value="all">ยานพาหนะทุกประเภท</option>
            </select>
          </label>
          <label className="field">
            ข้อมูลที่เปรียบเทียบ
            <select
              aria-label="ข้อมูลที่เปรียบเทียบ"
              value={draft.metric}
              onChange={(e) =>
                setDraft((v) => ({ ...v, metric: e.target.value as Metric }))
              }
            >
              <option value="in">รถเข้า</option>
              <option value="out">รถออก</option>
              <option value="total">เหตุการณ์ทั้งหมด</option>
            </select>
          </label>
          <label className="field">
            กล้องที่เปรียบเทียบ
            <select
              aria-label="กล้องที่เปรียบเทียบ"
              value={draft.camera}
              onChange={(e) =>
                setDraft((v) => ({ ...v, camera: e.target.value }))
              }
            >
              <option value="">กล้องทั้งหมด</option>
              {cameras.data
                ?.filter((c) => c.enabled)
                .map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <button className="button button-primary" type="submit">
            <ArrowLeftRight size={17} />
            เปรียบเทียบ
          </button>
        </div>
        {validation && (
          <p className="error-notice" role="alert">
            {validation}
          </p>
        )}
      </form>
      {cameras.error && (
        <ErrorNotice message={cameras.error} onRetry={cameras.retry} />
      )}
      {error && <ErrorNotice message={error} />}
      {a.error && (
        <ErrorNotice
          message={`ช่วง A: ${a.error}`}
          onRetry={a.retry}
          stale={!!a.data}
        />
      )}
      {b.error && (
        <ErrorNotice
          message={`ช่วง B: ${b.error}`}
          onRetry={b.retry}
          stale={!!b.data}
        />
      )}
      {(a.loading || b.loading) && (
        <LoadingState label="กำลังเปรียบเทียบข้อมูลสองช่วง…" />
      )}
      {ready && (
        <>
          <div className="comparison-context">
            <ChartNoAxesCombined size={17} />
            {category} · {metric} · {applied.camera || "กล้องทั้งหมด"}
            <span>เวลาไทย UTC+7</span>
          </div>
          <div className="comparison-summary">
            <section className="panel">
              <small>ช่วง A · {labelA}</small>
              <strong>
                {amount(stats.sumA)}
                <span> เหตุการณ์</span>
              </strong>
              <p>
                เฉลี่ย {formatAverage(stats.averageA)} / {hourly ? "ชั่วโมง" : "วัน"}
                ที่มีข้อมูล
              </p>
            </section>
            <section className="panel">
              <small>ช่วง B · {labelB}</small>
              <strong>
                {amount(stats.sumB)}
                <span> เหตุการณ์</span>
              </strong>
              <p>
                เฉลี่ย {formatAverage(stats.averageB)} / {hourly ? "ชั่วโมง" : "วัน"}
                ที่มีข้อมูล
              </p>
            </section>
            <section className="panel">
              <small>ผลต่าง B − A · เทียบเฉพาะช่วงที่จับคู่ได้</small>
              <strong>
                {stats.difference == null
                  ? "—"
                  : `${stats.difference > 0 ? "+" : ""}${number(stats.difference)}`}
                <span> ({percent(stats.percent)})</span>
              </strong>
              <p>
                จับคู่ {stats.paired} {hourly ? "ชั่วโมง" : "วัน"} ·
                ไม่รวมวันนี้ที่ยังไม่ครบวัน
              </p>
            </section>
          </div>
          <ComparisonChart
            rows={rows}
            labelA={labelA}
            labelB={labelB}
            hourly={hourly}
          />
          <section
            className="panel comparison-report"
            aria-label="รายงานข้อมูลเปรียบเทียบ"
          >
            <div className="panel-heading">
              <div>
                <h2>รายงานข้อมูลเปรียบเทียบ</h2>
                <p>
                  {metric} · {category} · ผลต่างเป็น B − A
                </p>
              </div>
              {auth.can("reports.export") && (
                <button
                  className="button"
                  onClick={exportCSV}
                  disabled={
                    !ready || !rows.some((r) => r.a != null || r.b != null)
                  }
                >
                  <Download size={16} />
                  ส่งออก CSV
                </button>
              )}
            </div>
            <div className="comparison-report-notes">
              <p>
                ช่วง A: {labelA} · ช่วง B: {labelB}
              </p>
              <p>
                — หมายถึงไม่มีประวัติในช่วงนั้น ไม่มีวันตรงกัน หรือยังไม่ถึงเวลา · 0
                หมายถึงไม่มีเหตุการณ์ที่บันทึก ไม่ได้ยืนยันว่ากล้องทำงานตลอดช่วง
              </p>
              <p>
                วันนี้ยังเป็นข้อมูลบางส่วน · รถหนึ่งคันอาจมีหลายเหตุการณ์ · ไม่ใช่จำนวนรถไม่ซ้ำ
              </p>
            </div>
            <div className="table-scroll comparison-table">
              <table>
                <thead>
                  <tr>
                    <th>{hourly ? "ชั่วโมง" : "ลำดับวัน"}</th>
                    <th>วันที่ A</th>
                    <th>จำนวน A</th>
                    <th>วันที่ B</th>
                    <th>จำนวน B</th>
                    <th>ผลต่าง</th>
                    <th>เปลี่ยนแปลง</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.index} className={r.partial ? "partial" : ""}>
                      <td>{r.label}</td>
                      <td>
                        {weekday(r.dateA)}
                        {r.partial && r.dateA === todayBangkok() ? " *" : ""}
                      </td>
                      <td>{amount(r.a)}</td>
                      <td>
                        {weekday(r.dateB)}
                        {r.partial && r.dateB === todayBangkok() ? " *" : ""}
                      </td>
                      <td>{amount(r.b)}</td>
                      <td>
                        {r.difference == null
                          ? "—"
                          : `${r.difference > 0 ? "+" : ""}${number(r.difference)}`}
                      </td>
                      <td>{percent(r.percent)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={2}>รวมข้อมูลที่มี</th>
                    <td>{amount(stats.sumA)}</td>
                    <td />
                    <td>{amount(stats.sumB)}</td>
                    <td colSpan={2}>ผลต่างสรุปเฉพาะช่วงที่จับคู่ได้</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="comparison-updated">
              อัปเดต A {dateTime(a.data!.updatedAt)} · B{" "}
              {dateTime(b.data!.updatedAt)}
            </p>
          </section>
        </>
      )}
    </div>
  );
}
