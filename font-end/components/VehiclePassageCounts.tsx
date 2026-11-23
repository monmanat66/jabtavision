"use client";
import { Car, Bike } from "lucide-react";
import { number } from "@/lib/format";
import { vehicleCategoryCounts } from "@/lib/vehicle-analytics";
import type { Summary } from "@/lib/types";
export default function VehiclePassageCounts({
  data,
  direction,
}: {
  data: Summary | null;
  direction: "in" | "out";
}) {
  const counts = data ? vehicleCategoryCounts(data.byType) : null;
  const label = direction === "in" ? "รถเข้า" : "รถออก";
  return (
    <>
      <div className="traffic-split">
        {(["cars", "motorcycles"] as const).map((key) => {
          const name = key === "cars" ? "รถยนต์" : "มอเตอร์ไซค์",
            Icon = key === "cars" ? Car : Bike;
          return (
            <section
              className="traffic-category"
              key={key}
              aria-label={`${label} ${name}`}
            >
              <h3>
                <Icon size={16} />
                {name}
              </h3>
              <p className="traffic-number">
                <strong>{counts ? number(counts[key][direction]) : "—"}</strong>
                <small>คัน</small>
              </p>
            </section>
          );
        })}
      </div>
      {!!counts?.unclassified[direction] && (
        <p className="occupancy-warning">
          ไม่ทราบประเภทรถ {number(counts.unclassified[direction])} คัน
        </p>
      )}
      <p className="traffic-total">
        รวม{" "}
        {data ? number(direction === "in" ? data.inCount : data.outCount) : "—"}{" "}
        คัน
      </p>
    </>
  );
}
