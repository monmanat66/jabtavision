export const number = (value: number) =>
  new Intl.NumberFormat("th-TH").format(value);
export const todayBangkok = () =>
  new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
export function yesterdayBangkok(today = todayBangkok()) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
export function dateTime(value: string, options?: Intl.DateTimeFormatOptions) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        ...options,
      });
}
export const directionLabel = (value: string | null) =>
  value === "in" ? "เข้า" : value === "out" ? "ออก" : "ไม่ระบุ";
