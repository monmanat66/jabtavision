import type { Counts, Summary } from "@/lib/types";
export type Period = { from: string; to: string };
export type Mode = "month" | "day" | "custom";
export type Metric = "in" | "out" | "total";
export type CompareRow = {
  index: number;
  label: string;
  dateA: string | null;
  dateB: string | null;
  a: number | null;
  b: number | null;
  difference: number | null;
  percent: number | null;
  partial: boolean;
};
export function dateRange(period: Period) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(period.from) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(period.to)
  )
    throw Error("เลือกวันที่ให้ครบทั้งสองช่วง");
  const start = Date.parse(`${period.from}T00:00:00Z`),
    end = Date.parse(`${period.to}T00:00:00Z`),
    days = (end - start) / 86400000 + 1;
  if (
    new Date(start).toISOString().slice(0, 10) !== period.from ||
    new Date(end).toISOString().slice(0, 10) !== period.to ||
    !Number.isFinite(days) ||
    days < 1 ||
    days > 366
  )
    throw Error("แต่ละช่วงต้องมี 1–366 วัน และวันสิ้นสุดต้องไม่ก่อนวันเริ่มต้น");
  return Array.from({ length: days }, (_, i) =>
    new Date(start + i * 86400000).toISOString().slice(0, 10),
  );
}
export function monthPeriod(month: string): Period {
  if (
    !/^\d{4}-\d{2}$/.test(month) ||
    Number(month.slice(5)) < 1 ||
    Number(month.slice(5)) > 12
  )
    throw Error("เลือกเดือนให้ถูกต้อง");
  const [year, m] = month.split("-").map(Number);
  return {
    from: month + "-01",
    to: new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10),
  };
}
export function previousMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000)
    .toISOString()
    .slice(0, 10);
}
export function periodLabel(p: Period) {
  const fmt = (d: string) =>
    new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  return p.from === p.to ? fmt(p.from) : `${fmt(p.from)} – ${fmt(p.to)}`;
}
export function comparisonRows(
  a: Pick<Summary, "series" | "dataRange">,
  b: Pick<Summary, "series" | "dataRange">,
  pa: Period,
  pb: Period,
  metric: Metric,
  hourly: boolean,
  today: string,
): CompareRow[] {
  const daysA = dateRange(pa),
    daysB = dateRange(pb),
    seriesA = new Map(a.series.map((s) => [s.label, s])),
    seriesB = new Map(b.series.map((s) => [s.label, s]));
  function value(
    data: Pick<Summary, "series" | "dataRange">,
    series: Map<string, Counts>,
    date: string | null,
    label: string,
  ) {
    if (!date || date > today) return null;
    const first = data.dataRange?.from?.slice(0, 10),
      last = data.dataRange?.to?.slice(0, 10);
    // Convert source UTC extent to Bangkok dates before deciding coverage.
    const local = (stamp: string) =>
      new Date(Date.parse(stamp) + 7 * 3600000).toISOString().slice(0, 10);
    if (
      data.dataRange &&
      (!first ||
        !last ||
        date < local(data.dataRange.from!) ||
        date > local(data.dataRange.to!))
    )
      return null;
    if (
      date === today &&
      hourly &&
      Number(label.slice(0, 2)) >
        new Date(Date.now() + 7 * 3600000).getUTCHours()
    )
      return null;
    return series.get(label)?.[metric] ?? 0;
  }
  return Array.from(
    { length: hourly ? 24 : Math.max(daysA.length, daysB.length) },
    (_, i) => {
      const da = daysA[hourly ? 0 : i] ?? null,
        db = daysB[hourly ? 0 : i] ?? null,
        hour = String(i).padStart(2, "0") + ":00";
      const av = value(a, seriesA, da, hourly ? hour : (da ?? "")),
        bv = value(b, seriesB, db, hourly ? hour : (db ?? ""));
      return {
        index: i,
        label: hourly ? hour : String(i + 1),
        dateA: da,
        dateB: db,
        a: av,
        b: bv,
        difference: av == null || bv == null ? null : bv - av,
        percent:
          av == null || bv == null || av === 0 ? null : ((bv - av) / av) * 100,
        partial:
          (da === today || db === today) &&
          (!hourly || i >= new Date(Date.now() + 7 * 3600000).getUTCHours()),
      };
    },
  );
}
export function comparisonStats(rows: CompareRow[]) {
  const present = (key: "a" | "b") =>
    rows.map((r) => r[key]).filter((n): n is number => n != null);
  const a = present("a"),
    b = present("b"),
    sumA = a.reduce((s, n) => s + n, 0),
    sumB = b.reduce((s, n) => s + n, 0),
    paired = rows.filter((r) => r.a != null && r.b != null && !r.partial);
  const pairedA = paired.reduce((s, r) => s + r.a!, 0),
    pairedB = paired.reduce((s, r) => s + r.b!, 0);
  return {
    sumA: a.length ? sumA : null,
    sumB: b.length ? sumB : null,
    averageA: a.length ? sumA / a.length : null,
    averageB: b.length ? sumB / b.length : null,
    countA: a.length,
    countB: b.length,
    paired: paired.length,
    difference: paired.length ? pairedB - pairedA : null,
    percent:
      paired.length && pairedA !== 0
        ? ((pairedB - pairedA) / pairedA) * 100
        : null,
    peakA: a.length ? Math.max(...a) : null,
    peakB: b.length ? Math.max(...b) : null,
  };
}
