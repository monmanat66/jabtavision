import vehicleCategories from "../../shared/vehicle-categories.json";
import type { Counts } from "./types";
export type AveragePeriod = "3d" | "7d" | "1m" | "year";
export function averageWindow(period: AveragePeriod, today: string) {
  const end = new Date(`${today}T00:00:00Z`);
  if (Number.isNaN(end.getTime())) throw Error("วันที่คำนวณไม่ถูกต้อง");
  const start = new Date(end);
  if (period === "3d" || period === "7d")
    start.setUTCDate(start.getUTCDate() - (period === "3d" ? 3 : 7));
  else {
    const day = start.getUTCDate();
    start.setUTCDate(1);
    if (period === "1m") start.setUTCMonth(start.getUTCMonth() - 1);
    else start.setUTCFullYear(start.getUTCFullYear() - 1);
    const lastDay = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
    ).getUTCDate();
    start.setUTCDate(Math.min(day, lastDay));
  }
  const days = Math.round((end.getTime() - start.getTime()) / 86400000);
  end.setUTCDate(end.getUTCDate() - 1);
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    days,
  };
}
export function mergeTruckPickup(items: (Counts & { type: string })[]) {
  const combined = new Map<string, Counts & { type: string }>();
  for (const item of items) {
    const truck =
      /^(truck|pickup|pick[-_ ]?up(?:[-_ ]?truck)?|รถบรรทุก|รถกระบะ|กระบะ|ปิกอัพ|ปิคอัพ)$/i.test(
        item.type.trim(),
      );
    const type = truck ? "รถบรรทุก / กระบะ" : item.type;
    const current = combined.get(type) ?? { type, in: 0, out: 0, total: 0 };
    combined.set(type, {
      type,
      in: current.in + item.in,
      out: current.out + item.out,
      total: current.total + item.total,
    });
  }
  return [...combined.values()];
}

export function vehicleCategoryCounts(items: (Counts & { type: string })[]) {
  const result = {
    cars: { in: 0, out: 0, total: 0 },
    motorcycles: { in: 0, out: 0, total: 0 },
    unclassified: { in: 0, out: 0, total: 0 },
  };
  for (const item of items) {
    const value = item.type
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, "");
    const key = vehicleCategories.cars.includes(value)
      ? "cars"
      : vehicleCategories.motorcycles.includes(value)
        ? "motorcycles"
        : "unclassified";
    result[key].in += item.in;
    result[key].out += item.out;
    result[key].total += item.total;
  }
  return result;
}
