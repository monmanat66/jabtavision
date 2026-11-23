"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Car,
  ArrowDownLeft,
  ArrowUpRight,
  ParkingCircle,
  Settings2,
  ArrowRight,
  Play,
  Video,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import { normalizeSummary } from "@/lib/normalize";
import { number, dateTime, todayBangkok, yesterdayBangkok } from "@/lib/format";
import { averageWindow, type AveragePeriod } from "@/lib/vehicle-analytics";
import VehiclePassageCounts from "./VehiclePassageCounts";
import ParkingOccupancyCounts from "./ParkingOccupancyCounts";
import type { Balance } from "./OccupancyPanel";
import type { Camera as CameraType } from "@/lib/types";
import CameraThumbnail from "./cameras/CameraThumbnail";
import Modal from "./ui/Modal";
import LivePlayer from "./LivePlayer";
import { EmptyState, ErrorNotice } from "./ui/Feedback";
import { VehicleTrend, Breakdown } from "./Charts";

export default function SoftMintHome({
  cameras,
  query,
  interval,
  retryKey,
  cameraFilter,
  cameraLoading,
  cameraError,
  onRetryCameras,
  valid,
  occupancy,
  onConfigureOccupancy,
}: {
  onConfigureOccupancy: () => void;
  occupancy: { data: Balance | null; error: string };
  valid: boolean;
  cameras: CameraType[];
  query: string;
  interval: number;
  retryKey: number;
  cameraFilter: string;
  cameraLoading: boolean;
  cameraError: string;
  onRetryCameras: () => void;
}) {
  const auth = useAuth();
  const params = new URLSearchParams(query);
  params.set("type", "vehicle_count");
  const vehicles = useApi(
    valid ? `/api/summary?${params}` : null,
    normalizeSummary,
    interval,
  );
  const breakdownParams = new URLSearchParams(params);
  breakdownParams.delete("dir");
  breakdownParams.set("recent", "0");
  const separateBreakdown = !!params.get("dir");
  const breakdown = useApi(
    valid && separateBreakdown ? `/api/summary?${breakdownParams}` : null,
    normalizeSummary,
    interval,
  );
  const [averagePeriod, setAveragePeriod] = useState<AveragePeriod>("7d");
  const window = averageWindow(averagePeriod, todayBangkok());
  const averageQuery = new URLSearchParams({
    type: "vehicle_count",
    range: "day",
    from: window.from,
    to: window.to,
    recent: "0",
  });
  if (cameraFilter) averageQuery.set("cameras", cameraFilter);
  const average = useApi(
    valid ? `/api/summary?${averageQuery}` : null,
    normalizeSummary,
    interval ? Math.max(interval, 300000) : 0,
  );
  const balance = occupancy.data;
  const invalidBalance =
    !!balance?.missingCameras || (balance?.netCount ?? 0) < 0;
  const parked =
    !occupancy.error && balance?.configured && !invalidBalance
      ? balance.estimatedCount
      : null;
  const [preview, setPreview] = useState<CameraType | null>(null);
  useEffect(() => {
    if (retryKey) {
      vehicles.retry();
      average.retry();
      breakdown.retry();
    }
  }, [retryKey, vehicles.retry, average.retry, breakdown.retry]); // Explicit dashboard refresh.
  useEffect(() => {
    if (preview && !cameras.some((c) => c.id === preview.id && c.enabled))
      setPreview(null);
  }, [cameras, preview]);
  const active = cameras.filter((c) => c.enabled);
  const day = params.get("range") === "day" && !params.has("from");
  const periodLabel = day
    ? "วันนี้"
    : params.get("from") === yesterdayBangkok() &&
        params.get("to") === yesterdayBangkok()
      ? "เมื่อวาน"
      : "ช่วงเวลาที่เลือก";
  const visible = active
    .filter((c) => !cameraFilter || c.name === cameraFilter)
    .slice(0, 4);
  return (
    <>
      {vehicles.error && (
        <ErrorNotice
          message={vehicles.error}
          onRetry={vehicles.retry}
          stale={!!vehicles.data}
        />
      )}
      {cameraError && (
        <ErrorNotice message={cameraError} onRetry={onRetryCameras} />
      )}
      {average.error && (
        <ErrorNotice
          message={`โหลดค่าเฉลี่ยไม่ได้: ${average.error}`}
          onRetry={average.retry}
          stale={!!average.data}
        />
      )}
      <div className="metrics-grid home-kpis">
        <section className="metric-card home-kpi">
          <span className="home-kpi-icon">
            <Car size={30} />
          </span>
          <div>
            <h2>จำนวนรถเฉลี่ยต่อวัน</h2>
            <select
              className="average-period"
              aria-label="ช่วงเวลาค่าเฉลี่ย"
              value={averagePeriod}
              onChange={(e) =>
                setAveragePeriod(e.target.value as AveragePeriod)
              }
            >
              <option value="3d">3 วัน</option>
              <option value="7d">7 วัน</option>
              <option value="1m">1 เดือน</option>
              <option value="year">1 ปี</option>
            </select>
            <strong
              className={`metric-number ${average.loading && !average.data ? "skeleton" : ""}`}
            >
              {average.data
                ? number(
                    Math.round((average.data.total / window.days) * 10) / 10,
                  )
                : "—"}{" "}
              <small>คัน/วัน</small>
            </strong>
            <span
              className="home-chip"
              title={`${window.from} ถึง ${window.to}`}
            >
              ย้อนหลัง {window.days} วันเต็ม · ไม่รวมวันนี้
            </span>
          </div>
        </section>
        <section className="metric-card home-kpi">
          <span className="home-kpi-icon teal">
            <ArrowDownLeft size={30} />
          </span>
          <div>
            <h2>รถเข้า</h2>
            <VehiclePassageCounts data={vehicles.data} direction="in" />
            <span className="home-chip">{periodLabel} · ตามตัวกรอง</span>
          </div>
        </section>
        <section className="metric-card home-kpi">
          <span className="home-kpi-icon peach">
            <ArrowUpRight size={30} />
          </span>
          <div>
            <h2>รถออก</h2>
            <VehiclePassageCounts data={vehicles.data} direction="out" />
            <span className="home-chip">{periodLabel} · ตามตัวกรอง</span>
          </div>
        </section>
        <section className="metric-card home-kpi">
          <span className="home-kpi-icon">
            <ParkingCircle size={30} />
          </span>
          <div>
            <h2>รถที่ยังจอดอยู่</h2>
            {balance?.byCategory ? (
              <ParkingOccupancyCounts
                data={balance.byCategory}
                missing={balance.missingCameras}
              />
            ) : (
              <strong className="metric-number">
                {parked == null ? "—" : number(parked)} <small>คัน</small>
              </strong>
            )}
            <span
              className={`home-chip ${parked == null || !balance?.settings?.confirmed || balance?.needsReview ? "neutral" : ""}`}
            >
              {occupancy.error
                ? "โหลดยอดไม่สำเร็จ"
                : !balance
                  ? "กำลังโหลดยอด"
                  : balance.restricted
                    ? "ไม่มีสิทธิ์ดูยอดรวมทุกกล้อง"
                    : !balance.configured
                      ? "ยังไม่ได้ตั้งค่ายอดเริ่มต้น"
                      : invalidBalance
                        ? "ต้องตรวจสอบยอดคงเหลือ"
                        : balance.settings?.reset_daily
                          ? "ยอดรายวัน · รีเซ็ต 00:00"
                          : balance.needsReview
                            ? "ยอดประมาณการ · ควรตรวจสอบ"
                            : !balance.settings?.confirmed
                              ? "ยอดประมาณการ · ยังไม่ยืนยัน"
                              : "ยอดสะสมทั้งศูนย์ฯ"}
            </span>
            {!balance?.byCategory && (balance?.netCount ?? 0) < 0 && (
              <p className="occupancy-warning">
                ยอดคำนวณติดลบ ({number(balance!.netCount!)} คัน)
              </p>
            )}
            {!!balance?.unclassifiedCount && (
              <p className="occupancy-warning">
                ยังไม่ทราบประเภทรถ {number(balance.unclassifiedCount)} รายการ
              </p>
            )}
            {balance?.missingCameras && (
              <p className="occupancy-warning">ไม่พบกล้องขอบเขตบางตัว</p>
            )}
            {!!balance?.unknownCount && (
              <p className="occupancy-warning">
                ไม่ระบุทิศทาง {number(balance.unknownCount)} เหตุการณ์
              </p>
            )}
            {balance?.configured &&
              !balance.settings?.reset_daily &&
              balance.settings && (
                <p className="occupancy-anchor">
                  ตั้งต้น{" "}
                  {number(
                    balance.baselineUsed ?? balance.settings.baseline_count,
                  )}{" "}
                  คัน ·{" "}
                  {dateTime(
                    balance.periodStart ?? balance.settings.baseline_at,
                  )}
                  <br />
                  สะสมข้ามวัน · ไม่เปลี่ยนตามตัวกรอง
                </p>
              )}
            {auth.can("occupancy.manage") && (
              <button
                type="button"
                className="button button-small occupancy-kpi-settings"
                onClick={onConfigureOccupancy}
              >
                <Settings2 size={14} />
                ตั้งค่ายอดรถคงเหลือ
              </button>
            )}
          </div>
        </section>
      </div>
      <div className="home-main-grid">
        <section
          id="live-cameras"
          className="overview-cameras home-camera-panel"
          aria-label="กล้องในหน้าภาพรวม"
        >
          <div className="section-heading">
            <h2>
              <Video size={25} />
              แสดงภาพสด
            </h2>
            <Link
              className="text-button"
              href={
                auth.can("cameras.manage")
                  ? "/cameras"
                  : "/summary#live-cameras"
              }
            >
              ดูทั้งหมด <ArrowRight size={17} />
            </Link>
          </div>
          <div className="camera-grid overview-camera-grid">
            {visible.map((item) => (
              <article className="camera-card home-camera" key={item.id}>
                <div className="camera-thumbnail">
                  <CameraThumbnail
                    id={item.id}
                    name={item.name}
                    enabled={item.enabled}
                  />
                  <button
                    type="button"
                    className="preview-play"
                    aria-label={`ดูภาพสด ${item.name}`}
                    onClick={() => setPreview(item)}
                  >
                    <Play size={24} fill="currentColor" />
                  </button>
                  <div className="home-camera-name">
                    <h3>{item.name}</h3>
                    <span>พรีวิว</span>
                  </div>
                </div>
              </article>
            ))}
            {cameraLoading &&
              !cameras.length &&
              [1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="home-camera-skeleton skeleton"
                  aria-label="กำลังโหลดกล้อง"
                />
              ))}
          </div>
          {!cameraLoading && !cameraError && !visible.length && (
            <EmptyState
              title={active.length ? "ไม่พบกล้องตามตัวกรอง" : "ยังไม่มีกล้องที่เปิดใช้งาน"}
              kind="camera"
              description={
                auth.can("cameras.manage")
                  ? "เปิดใช้งานกล้องที่หน้าจัดการกล้องเพื่อเปิดดูภาพสด"
                  : "ติดต่อผู้ดูแลเพื่อเปิดใช้งานหรือมอบหมายกล้อง"
              }
              action={
                auth.can("cameras.manage") ? (
                  <Link
                    className="button"
                    href={
                      auth.can("cameras.manage")
                        ? "/cameras"
                        : "/summary#live-cameras"
                    }
                  >
                    จัดการกล้อง
                  </Link>
                ) : undefined
              }
            />
          )}
          <p className="home-preview-note">
            ภาพพรีวิวอัปเดตทุก 1 นาที · กดกล้องเพื่อเปิดภาพสด
          </p>
        </section>
        <div className="home-analytics">
          <VehicleTrend
            data={vehicles.data}
            title={`สรุปการตรวจจับรถ (${periodLabel})`}
          />
          {separateBreakdown && breakdown.error && (
            <ErrorNotice message={breakdown.error} onRetry={breakdown.retry} />
          )}
          <Breakdown
            data={separateBreakdown ? breakdown.data : vehicles.data}
            title="ประเภทรถ"
            combineTrucks
            directionFilter
          />
        </div>
      </div>
      <Modal
        open={!!preview}
        title={`ภาพสด · ${preview?.name ?? ""}`}
        width={920}
        onClose={() => setPreview(null)}
      >
        {preview && <LivePlayer cameraId={preview.id} />}
      </Modal>
    </>
  );
}
