"use client";
import { Car, Bike } from "lucide-react";
import { number } from "@/lib/format";
import { parkingCapacity } from "@/lib/parking-capacity";
export type CategoryBalance = {
  capacity: number;
  baselineUsed: number;
  inCount: number;
  outCount: number;
  unknownCount: number;
  netCount: number;
  estimatedCount: number;
  availableCount: number | null;
  deficitCount: number;
  overCapacityCount: number;
  needsReview: boolean;
};
export type CategoryBalances = {
  cars: CategoryBalance;
  motorcycles: CategoryBalance;
  unclassified: { inCount: number; outCount: number; unknownCount: number };
};
export default function ParkingOccupancyCounts({
  data,
  missing = false,
}: {
  data: CategoryBalances;
  missing?: boolean;
}) {
  return (
    <div className="parking-occupancy-split">
      {(["cars", "motorcycles"] as const).map((key) => {
        const item = data[key],
          label = key === "cars" ? "รถยนต์" : "มอเตอร์ไซค์",
          Icon = key === "cars" ? Car : Bike;
        const capacity = parkingCapacity[key],
          value = Math.min(capacity, Math.max(0, item.estimatedCount));
        const invalid = missing || item.netCount < 0;
        return (
          <section
            key={key}
            className={`parking-occupancy-category ${item.needsReview ? "needs-review" : ""}`}
            aria-label={`รถที่ยังจอดอยู่ ${label}`}
          >
            <h3>
              <Icon size={16} />
              {label}
            </h3>
            <p className="parking-occupancy-number">
              <strong>{invalid ? "—" : number(value)}</strong>
              <span>/ {number(capacity)}</span>
            </p>
            <div
              role="progressbar"
              aria-label={`สัดส่วนช่องจอด ${label}`}
              aria-valuemin={0}
              aria-valuemax={capacity}
              aria-valuenow={invalid ? undefined : value}
              aria-valuetext={
                invalid ? "ต้องตรวจสอบยอด" : `${value} จาก ${capacity} ช่อง`
              }
              className="parking-occupancy-meter"
            >
              <i
                style={{ width: `${invalid ? 0 : (value / capacity) * 100}%` }}
              />
            </div>
            <small>
              {invalid || item.availableCount == null
                ? "ต้องตรวจสอบยอด"
                : `ว่างประมาณ ${number(Math.max(0, capacity - value))} ช่อง`}
            </small>
            {item.overCapacityCount > 0 && (
              <p className="occupancy-warning">
                ยอดตรวจจับเกินความจุ {number(item.overCapacityCount)} คัน
              </p>
            )}
            {item.deficitCount > 0 && (
              <p className="occupancy-warning">
                ยอดคำนวณติดลบ ({number(item.netCount)} คัน)
              </p>
            )}
            {item.unknownCount > 0 && (
              <p className="occupancy-warning">
                ไม่ระบุทิศทาง {number(item.unknownCount)} รายการ
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
