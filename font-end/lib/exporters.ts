import type { Summary, DetectionEvent } from "./types";
import type { DomainConfig } from "./domains";
import { dateTime, directionLabel } from "./format";
export type SectionKey = "overview" | "byType" | "series" | "perCam" | "events";
export type Dir = "in" | "out";
export type Cell = string | number;
export type Sheet = { name: string; aoa: Cell[][] };
type Options = { directions: Dir[] };
export const SECTION_LABELS: Record<SectionKey, string> = {
  overview: "ภาพรวม",
  byType: "แยกตามประเภท",
  series: "แนวโน้มตามเวลา",
  perCam: "แยกตามกล้อง",
  events: "รายการเหตุการณ์",
};
export function exportFilename(c: DomainConfig, range: string) {
  return `JabtaVision_${c.key}_${range}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}
export function buildRawEvents(s: Summary, _c?: DomainConfig): Sheet {
  return {
    name: SECTION_LABELS.events,
    aoa: [
      [
        "รหัสเหตุการณ์",
        "เวลา (Asia/Bangkok)",
        "กล้อง",
        "ประเภท",
        "ทิศทาง",
        "ป้ายทะเบียน",
        "จังหวัด",
        "เพศ",
        "รุ่น",
        "สี",
        "ความมั่นใจ (%)",
      ],
      ...s.recent.map((e: DetectionEvent) => [
        e.id,
        dateTime(e.counted_at, { year: "numeric", second: "2-digit" }),
        e.camera_name,
        e.vehicle_type,
        directionLabel(e.direction),
        e.plate_text,
        e.plate_province,
        e.gender,
        e.vehicle_model,
        e.vehicle_color,
        e.confidence === null ? "" : Math.round(e.confidence * 100),
      ]),
    ],
  };
}
export function buildSheetsKeyed(
  s: Summary,
  c: DomainConfig,
  range: string,
  options: Options,
): { key: SectionKey; sheet: Sheet }[] {
  const header = [
    "รายการ",
    ...options.directions.map((d) => (d === "in" ? "เข้า" : "ออก")),
    "ไม่ระบุทิศทาง",
    "ทั้งหมด",
  ];
  const row = (
    label: string,
    r: { in: number; out: number; total: number },
  ): Cell[] => [
    label,
    ...options.directions.map((d) => r[d]),
    Math.max(0, r.total - r.in - r.out),
    r.total,
  ];
  return [
    {
      key: "overview",
      sheet: {
        name: SECTION_LABELS.overview,
        aoa: [
          ["ข้อมูล", "รายละเอียด"],
          ["รายงาน", c.nav],
          ["ช่วงเวลา", range],
          ["เหตุการณ์ทั้งหมด", s.total],
          ...options.directions.map((direction): Cell[] => [
            direction === "in" ? "เข้า" : "ออก",
            direction === "in" ? s.inCount : s.outCount,
          ]),
          ["ไม่ระบุทิศทาง", s.neutral],
        ],
      },
    },
    {
      key: "byType",
      sheet: {
        name: SECTION_LABELS.byType,
        aoa: [header, ...s.byType.map((r) => row(r.type, r))],
      },
    },
    {
      key: "series",
      sheet: {
        name: SECTION_LABELS.series,
        aoa: [header, ...s.series.map((r) => row(r.label, r))],
      },
    },
    {
      key: "perCam",
      sheet: {
        name: SECTION_LABELS.perCam,
        aoa: [header, ...s.perCamera.map((r) => row(r.cameraName, r))],
      },
    },
    { key: "events", sheet: buildRawEvents(s, c) },
  ];
}
export function buildAnalysisSheets(
  s: Summary,
  c: DomainConfig,
  range: string,
  sections: SectionKey[],
  options: Options,
) {
  return buildSheetsKeyed(s, c, range, options)
    .filter((k) => sections.includes(k.key))
    .map((k) => k.sheet);
}
export function csvText(sheet: Sheet) {
  const escape = (v: Cell) =>
    '"' +
    String(v)
      .replace(/^[\s\u0000-\u001f]*[=+@\-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  return "\uFEFF" + sheet.aoa.map((r) => r.map(escape).join(",")).join("\r\n");
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadReportCSV(sheet: Sheet, name: string) {
  download(
    new Blob([csvText(sheet)], { type: "text/csv;charset=utf-8" }),
    `${name}.csv`,
  );
}
export async function downloadReportXLSX(sheets: Sheet[], name: string) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  book.creator = "JabtaVision";
  for (const sheet of sheets) {
    const ws = book.addWorksheet(sheet.name.slice(0, 31));
    ws.addRows(sheet.aoa);
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF5265E9" },
    };
    ws.columns.forEach((column) => {
      column.width = 24;
    });
    ws.views = [{ state: "frozen", ySplit: 1 }];
  }
  const buffer = await book.xlsx.writeBuffer();
  download(
    new Blob([buffer as unknown as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `${name}.xlsx`,
  );
}
const html = (v: Cell) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export function reportHtml(
  s: Summary,
  c: DomainConfig,
  range: string,
  sections: SectionKey[],
  options: Options,
) {
  const sheets = buildAnalysisSheets(s, c, range, sections, options);
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${html(c.nav)} - JabtaVision</title><style>@page{size:A4 landscape;margin:14mm}body{font:11px Tahoma,Arial,sans-serif;color:#24304a}h1{font-size:23px;margin-bottom:5px}h2{font-size:15px;margin-top:24px}p{color:#667085}table{border-collapse:collapse;width:100%;table-layout:auto}th,td{border:1px solid #dce2eb;padding:6px;text-align:left;overflow-wrap:anywhere}th{background:#edf0ff}tr{break-inside:avoid}thead{display:table-header-group}footer{margin-top:20px;color:#667085}</style></head><body><h1>JabtaVision · ${html(c.nav)}</h1><p>${html(range)} · เวลาไทย (UTC+7)</p>${s.total > s.recent.length && sections.includes("events") ? `<p>รายการเหตุการณ์ในรายงาน ${s.recent.length} จาก ${s.total} เหตุการณ์</p>` : ""}${sheets
    .map(
      (sheet) =>
        `<section><h2>${html(sheet.name)}</h2><table><thead><tr>${(sheet.aoa[0] || []).map((v) => `<th>${html(v)}</th>`).join("")}</tr></thead><tbody>${sheet.aoa
          .slice(1)
          .map(
            (r) => `<tr>${r.map((v) => `<td>${html(v)}</td>`).join("")}</tr>`,
          )
          .join("")}</tbody></table></section>`,
    )
    .join(
      "",
    )}<footer>สร้างเมื่อ ${html(dateTime(new Date().toISOString(), { year: "numeric" }))}</footer></body></html>`;
}
export async function exportPDF(
  s: Summary,
  c: DomainConfig,
  range: string,
  sections: SectionKey[],
  options: Options,
) {
  const frame = document.createElement("iframe");
  frame.title = "รายงานพร้อมพิมพ์";
  frame.style.cssText =
    "position:fixed;width:0;height:0;border:0;bottom:0;left:0";
  frame.setAttribute("aria-hidden", "true");
  await new Promise<void>((resolve, reject) => {
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        frame.remove();
        reject(Error("เปิดรายงานไม่สำเร็จ"));
        return;
      }
      win.focus();
      win.print();
      setTimeout(() => frame.remove(), 60000);
      resolve();
    };
    frame.srcdoc = reportHtml(s, c, range, sections, options);
    document.body.appendChild(frame);
  });
}
