"use client";
import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useCapabilities } from "@/lib/capabilities";
import { DOMAINS, DETECTION_TYPES, type DomainKey } from "@/lib/domains";
import { normalizeCameras, normalizeSummary } from "@/lib/normalize";
import { useApi } from "@/lib/use-api";
import { todayBangkok, number } from "@/lib/format";
import { errorMessage } from "@/lib/client-api";
import {
  buildSheetsKeyed,
  buildAnalysisSheets,
  buildRawEvents,
  downloadReportCSV,
  downloadReportXLSX,
  exportPDF,
  exportFilename,
  SECTION_LABELS,
  type SectionKey,
  type Dir,
} from "@/lib/exporters";
import {
  Download,
  FileSpreadsheet,
  FileText,
  Check,
  LoaderCircle,
  SlidersHorizontal,
  Clock,
  RefreshCw,
} from "@/components/Icons";
import {
  ErrorNotice,
  LoadingState,
  EmptyState,
} from "@/components/ui/Feedback";
const SECTION_KEYS = Object.keys(SECTION_LABELS) as SectionKey[];
function initialFrom(range: string | null) {
  const date = todayBangkok();
  if (!range || range === "day" || range === "custom" || range === "hour")
    return date;
  const days =
    range === "7d"
      ? 7
      : range === "14d"
        ? 14
        : range === "3m"
          ? 90
          : range === "year"
            ? 365
            : 30;
  return new Date(
    new Date(date + "T00:00:00Z").getTime() - (days - 1) * 86400000,
  )
    .toISOString()
    .slice(0, 10);
}
const PRESETS: Record<string, string> = {
  hour: "1 ชั่วโมงล่าสุด",
  day: "วันนี้",
  "7d": "7 วันล่าสุด",
  "14d": "14 วันล่าสุด",
  "1m": "30 วันล่าสุด",
  "3m": "90 วันล่าสุด",
  year: "1 ปีล่าสุด",
  all: "ข้อมูลทั้งหมด",
  custom: "กำหนดช่วงวันที่",
};
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
function ExportContent() {
  const capabilities = useCapabilities();
  const detectionTypes = DETECTION_TYPES.filter((d) =>
    capabilities.data?.eventTypes.includes(d.key),
  );
  const unavailableTypes = DETECTION_TYPES.filter(
    (d) => !capabilities.data?.eventTypes.includes(d.key),
  );
  const params = useSearchParams(),
    initial = params.get("type") || "summary";
  const [period, setPeriod] = useState(
    params.get("from")
      ? "custom"
      : params.get("range") && Object.hasOwn(PRESETS, params.get("range")!)
        ? params.get("range")!
        : "custom",
  );
  const [selection, setSelected] = useState<string[]>(
    initial === "summary"
      ? detectionTypes.map((d) => d.key)
      : detectionTypes.some((d) => d.key === initial)
        ? [initial]
        : [],
  );
  const [from, setFrom] = useState(
      params.get("from") || initialFrom(params.get("range")),
    ),
    [to, setTo] = useState(
      params.get("to") || params.get("from") || todayBangkok(),
    ),
    [start, setStart] = useState(
      /^([01]\d|2[0-3]):[0-5]\d$/.test(params.get("tfrom") || "")
        ? params.get("tfrom")!
        : "00:00",
    ),
    [end, setEnd] = useState(
      /^([01]\d|2[0-3]):[0-5]\d$/.test(params.get("tto") || "")
        ? params.get("tto")!
        : "23:59",
    );
  const [direction, setDirection] = useState(
      ["in", "out"].includes(params.get("dir") || "") ? params.get("dir")! : "",
    ),
    [camera, setCamera] = useState(params.get("cameras") || ""),
    [sections, setSections] = useState<SectionKey[]>(SECTION_KEYS),
    [format, setFormat] = useState("xlsx"),
    [busy, setBusy] = useState(false),
    [exportError, setExportError] = useState(""),
    [success, setSuccess] = useState("");
  const selected = selection.filter((kind) =>
    detectionTypes.some((d) => d.key === kind),
  );
  const supportsDirection = selected.some((kind) =>
    capabilities.data?.directionTypes.includes(kind),
  );
  const activeDirection = supportsDirection ? direction : "";
  const feedbackKey = JSON.stringify([
    selected,
    period,
    from,
    to,
    start,
    end,
    direction,
    camera,
    sections,
    format,
  ]);
  useEffect(() => {
    setSuccess("");
    setExportError("");
  }, [feedbackKey]);
  const cameras = useApi("/api/cameras", normalizeCameras);
  const validDates =
    validDate(from) && validDate(to) && from <= to && to <= todayBangkok();
  const validation = !selected.length
    ? "เลือกประเภทข้อมูลอย่างน้อย 1 ประเภท"
    : period === "custom" && !validDates
      ? "เลือกช่วงวันที่ให้ถูกต้อง โดยวันเริ่มต้องไม่เกินวันสิ้นสุด"
      : !start || !end
        ? "กรุณาระบุเวลาเริ่มและเวลาสิ้นสุด"
        : "";
  const query = new URLSearchParams({
    recent: "100000",
    tfrom: start,
    tto: end,
  });
  if (period === "custom") {
    query.set("from", from);
    query.set("to", to);
  } else query.set("range", period);
  if (selected.length === detectionTypes.length) query.set("type", "all");
  else if (selected.length === 1) query.set("type", selected[0]);
  else query.set("types", selected.join(","));
  if (camera) query.set("cameras", camera);
  if (activeDirection) query.set("dir", activeDirection);
  const report = useApi(
    validation ? null : `/api/summary?${query}`,
    normalizeSummary,
  );
  const data = report.data,
    dirs: Dir[] = activeDirection ? [activeDirection as Dir] : ["in", "out"];
  const sourceFrom = data?.dataRange?.from,
    sourceTo = data?.dataRange?.to;
  useEffect(() => {
    if (period !== "all" || !sourceFrom || !sourceTo) return;
    const localDate = (value: string) =>
      new Date(new Date(value).getTime() + 7 * 3600000)
        .toISOString()
        .slice(0, 10);
    setFrom(localDate(sourceFrom));
    setTo(localDate(sourceTo));
  }, [period, sourceFrom, sourceTo]);
  const cfg =
    selected.length === 1
      ? DOMAINS[selected[0] as DomainKey]
      : { ...DOMAINS.summary, nav: "รายงานรวมการตรวจจับ" };
  const rangeLabel = `${period === "custom" ? from + " ถึง " + to : PRESETS[period]} · ${start}–${end} · ${camera || "กล้องทั้งหมด"} · ${activeDirection === "in" ? "ขาเข้า" : activeDirection === "out" ? "ขาออก" : "ทุกทิศทาง"}`;
  const keyed = data
    ? buildSheetsKeyed(data, cfg, rangeLabel, { directions: dirs }).filter(
        (k) =>
          format === "csv" ? k.key === "events" : sections.includes(k.key),
      )
    : [];
  const ready =
    !!data &&
    !report.loading &&
    !report.error &&
    !validation &&
    (format === "csv" || sections.length > 0) &&
    !busy;
  async function run() {
    if (!ready || !data) return;
    setBusy(true);
    setExportError("");
    setSuccess("");
    try {
      const filename = exportFilename(cfg, `${from}_${to}`);
      if (format === "xlsx")
        await downloadReportXLSX(
          buildAnalysisSheets(data, cfg, rangeLabel, sections, {
            directions: dirs,
          }),
          filename,
        );
      else if (format === "csv")
        downloadReportCSV(buildRawEvents(data, cfg), filename);
      else
        await exportPDF(data, cfg, rangeLabel, sections, { directions: dirs });
      setSuccess(
        format === "pdf"
          ? "เปิดหน้าต่างพิมพ์แล้ว เลือก “บันทึกเป็น PDF” เพื่อบันทึกรายงาน"
          : "สร้างไฟล์รายงานแล้ว ตรวจสอบโฟลเดอร์ดาวน์โหลดของคุณ",
      );
    } catch (e) {
      setExportError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">REPORT CENTER</div>
          <h1>ข้อมูลพร้อมใช้ ในรายงานเดียว</h1>
          <p>เลือกข้อมูล ตรวจสอบตัวอย่าง และส่งออกในรูปแบบที่เหมาะกับงานของคุณ</p>
        </div>
        <span className="soft-badge">
          <Clock size={14} />
          รายงานใช้เวลาไทย · UTC+7
        </span>
      </div>
      <div className="report-layout">
        <section className="panel report-settings">
          <div className="panel-heading">
            <h2>
              <SlidersHorizontal size={18} />
              ตั้งค่ารายงาน
            </h2>
          </div>
          <div className="report-form">
            <fieldset>
              <legend>01 · ประเภทข้อมูล</legend>
              <div className="report-types">
                {detectionTypes.map((d) => (
                  <label
                    className={`select-tile ${selected.includes(d.key) ? "selected" : ""}`}
                    key={d.key}
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(d.key)}
                      onChange={() => {
                        setSuccess("");
                        setSelected((s) =>
                          s.includes(d.key)
                            ? s.filter((v) => v !== d.key)
                            : [...s, d.key],
                        );
                      }}
                    />
                    <span>{d.nav}</span>
                    {selected.includes(d.key) && <Check size={14} />}
                  </label>
                ))}
              </div>
              {!!unavailableTypes.length && (
                <p className="form-intro">
                  ยังไม่รองรับรายงาน:{" "}
                  {unavailableTypes.map((d) => d.nav).join(" · ")}
                </p>
              )}
            </fieldset>
            <fieldset>
              <legend>02 · ช่วงเวลาและกล้อง</legend>
              <label className="field">
                ช่วงรายงาน
                <select
                  aria-label="ช่วงรายงาน"
                  value={period}
                  onChange={(e) => {
                    const value = e.target.value;
                    setPeriod(value);
                    if (value !== "custom") {
                      setFrom(initialFrom(value));
                      setTo(todayBangkok());
                    }
                  }}
                >
                  {Object.entries(PRESETS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="two-fields">
                <label className="field">
                  จากวันที่
                  <input
                    aria-label="จากวันที่"
                    type="date"
                    value={from}
                    max={to}
                    onChange={(e) => {
                      setPeriod("custom");
                      setFrom(e.target.value);
                    }}
                  />
                </label>
                <label className="field">
                  ถึงวันที่
                  <input
                    aria-label="ถึงวันที่"
                    type="date"
                    value={to}
                    min={from}
                    max={todayBangkok()}
                    onChange={(e) => {
                      setPeriod("custom");
                      setTo(e.target.value);
                    }}
                  />
                </label>
                <label className="field">
                  เวลาเริ่ม
                  <input
                    aria-label="เวลาเริ่ม"
                    type="time"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </label>
                <label className="field">
                  เวลาสิ้นสุด
                  <input
                    aria-label="เวลาสิ้นสุด"
                    type="time"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              </div>
              {start > end && (
                <p className="footnote">
                  ช่วงเวลาข้ามเที่ยงคืน: {start}–23:59 และ 00:00–{end} ของแต่ละวันที่เลือก
                </p>
              )}
              <label className="field">
                กล้อง
                <select
                  aria-label="กล้องในรายงาน"
                  value={camera}
                  onChange={(e) => setCamera(e.target.value)}
                >
                  <option value="">กล้องทั้งหมด</option>
                  {camera && !cameras.data?.some((c) => c.name === camera) && (
                    <option value={camera}>{camera}</option>
                  )}
                  {cameras.data?.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {cameras.error && (
                <p className="inline-error">
                  โหลดตัวเลือกกล้องไม่ได้{" "}
                  <button className="text-button" onClick={cameras.retry}>
                    ลองอีกครั้ง
                  </button>
                </p>
              )}
              <label className="field">
                ทิศทาง
                <select
                  aria-label="ทิศทางในรายงาน"
                  value={activeDirection}
                  disabled={!supportsDirection}
                  onChange={(e) => setDirection(e.target.value)}
                >
                  <option value="">ทุกทิศทาง (รวมไม่ระบุ)</option>
                  <option value="in">ขาเข้า</option>
                  <option value="out">ขาออก</option>
                </select>
              </label>
            </fieldset>
            <fieldset>
              <legend>03 · หัวข้อในรายงาน</legend>
              <div className="section-checks">
                {SECTION_KEYS.map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={sections.includes(k)}
                      onChange={() =>
                        setSections((s) =>
                          s.includes(k) ? s.filter((v) => v !== k) : [...s, k],
                        )
                      }
                    />
                    {SECTION_LABELS[k]}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>04 · รูปแบบไฟล์</legend>
              <div className="format-options">
                {[
                  ["xlsx", "Excel", FileSpreadsheet],
                  ["csv", "CSV", FileText],
                  ["pdf", "PDF", FileText],
                ].map(([key, label, Icon]) => {
                  const Component = Icon as typeof FileText;
                  return (
                    <label
                      className={`format-option ${format === key ? "selected" : ""}`}
                      key={String(key)}
                    >
                      <input
                        type="radio"
                        name="format"
                        value={String(key)}
                        checked={format === key}
                        onChange={() => setFormat(String(key))}
                      />
                      <Component size={22} />
                      <strong>{String(label)}</strong>
                    </label>
                  );
                })}
              </div>
              <p className="footnote">
                {format === "csv"
                  ? "CSV ส่งออกรายการเหตุการณ์ดิบทุกคอลัมน์ โดยไม่ขึ้นกับหัวข้อที่เลือก"
                  : format === "pdf"
                    ? "PDF เปิดหน้าต่างพิมพ์รายงานเต็ม เลือก “บันทึกเป็น PDF” ในเบราว์เซอร์"
                    : "Excel แยกชีตตามหัวข้อที่คุณเลือก พร้อมนำไปวิเคราะห์ต่อ"}
              </p>
            </fieldset>
            {validation && (
              <p className="inline-error" role="alert">
                {validation}
              </p>
            )}
            {!sections.length && format !== "csv" && (
              <p className="inline-error">เลือกหัวข้ออย่างน้อย 1 หัวข้อ</p>
            )}
            {exportError && <ErrorNotice message={exportError} />}
            <button
              className="button button-primary export-submit"
              disabled={!ready}
              onClick={run}
            >
              {busy ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <Download size={17} />
              )}{" "}
              {busy ? "กำลังสร้างรายงาน…" : "ส่งออกรายงาน"}
            </button>
            {success && (
              <p className="success-message" role="status">
                {success}
              </p>
            )}
          </div>
        </section>
        <section className="report-preview">
          <div className="preview-heading">
            <div>
              <span className="status-dot online" />
              ตัวอย่างรายงาน
            </div>
            <span>
              {report.loading
                ? "กำลังอัปเดต…"
                : data
                  ? `${number(data.total)} เหตุการณ์`
                  : "รอข้อมูล"}
            </span>
          </div>
          {report.error && (
            <ErrorNotice message={report.error} onRetry={report.retry} />
          )}
          <div className="paper">
            <div className="paper-brand">
              Jabta<span>Vision</span>
              <small>DETECTION REPORT</small>
            </div>
            <h2>{cfg.nav}</h2>
            <p className="paper-meta">{rangeLabel}</p>
            {report.loading ? (
              <LoadingState label="กำลังเตรียมรายงาน…" />
            ) : !data ? (
              <EmptyState
                title="รายงานของคุณจะแสดงที่นี่"
                description={
                  validation || "เลือกข้อมูลและตรวจสอบการเชื่อมต่อเพื่อสร้างรายงาน"
                }
              />
            ) : (
              <>
                <div className="report-kpis">
                  <div>
                    <span>เหตุการณ์ทั้งหมด</span>
                    <strong>{number(data.total)}</strong>
                  </div>
                  <div>
                    <span>เข้า</span>
                    <strong>{number(data.inCount)}</strong>
                  </div>
                  <div>
                    <span>ออก</span>
                    <strong>{number(data.outCount)}</strong>
                  </div>
                </div>
                {data.total > data.recent.length && (
                  <p className="report-warning">
                    บริการส่งรายการเหตุการณ์มา {number(data.recent.length)} จาก{" "}
                    {number(data.total)} รายการ รายการดิบในไฟล์จะมีเท่าที่บริการส่งมา
                  </p>
                )}
                {keyed.map(({ key, sheet }) => (
                  <div className="paper-section" key={key}>
                    <h3>{sheet.name}</h3>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            {sheet.aoa[0]?.map((cell, i) => (
                              <th key={i}>{cell}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sheet.aoa.slice(1, 7).map((r, i) => (
                            <tr key={i}>
                              {r.map((cell, j) => (
                                <td key={j}>{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {sheet.aoa.length > 7 && (
                      <p className="paper-note">
                        แสดงตัวอย่าง 6 แถว · ไฟล์ที่ส่งออกมี{" "}
                        {number(sheet.aoa.length - 1)} แถว
                      </p>
                    )}
                  </div>
                ))}
                {!sections.length && format !== "csv" && (
                  <EmptyState
                    title="ยังไม่ได้เลือกหัวข้อ"
                    description="เลือกหัวข้อทางซ้ายเพื่อจัดรูปแบบรายงาน"
                  />
                )}
              </>
            )}
            <footer className="paper-footer">
              JabtaVision · ข้อมูลช่วยให้คุณตัดสินใจได้ดียิ่งขึ้น
            </footer>
          </div>
        </section>
      </div>
    </div>
  );
}
function ExportRoute() {
  const params = useSearchParams();
  return <ExportContent key={params.toString()} />;
}
export default function ExportPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ExportRoute />
    </Suspense>
  );
}
