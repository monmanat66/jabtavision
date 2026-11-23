"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { useCapabilities } from "@/lib/capabilities";
import { apiType, type DomainConfig } from "@/lib/domains";
import { normalizeCameras, normalizeSummary } from "@/lib/normalize";
import { useApi } from "@/lib/use-api";
import { dateTime, number, todayBangkok, yesterdayBangkok } from "@/lib/format";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  Download,
  RefreshCw,
  Pause,
  Play,
  SlidersHorizontal,
  ChevronRight,
} from "./Icons";
import { ActivityChart, Breakdown } from "./Charts";
import SoftMintHome from "./SoftMintHome";
import OccupancyPanel, { type Balance } from "./OccupancyPanel";
import EventTable from "./EventTable";
import { EmptyState, ErrorNotice } from "./ui/Feedback";
export default function DashboardView({ domain }: { domain: DomainConfig }) {
  const capabilities = useCapabilities();
  const auth = useAuth();
  const supported =
    domain.key === "summary" ||
    !!capabilities.data?.eventTypes.includes(domain.key);
  const supportsDirection =
    domain.key === "summary" ||
    !!capabilities.data?.directionTypes.includes(domain.key);
  const [range, setRange] = useState("day"),
    [camera, setCamera] = useState(""),
    [dir, setDir] = useState(""),
    [live, setLive] = useState(true),
    [custom, setCustom] = useState(todayBangkok()),
    [customTo, setCustomTo] = useState(todayBangkok());
  const [occupancy, setOccupancy] = useState<{
    data: Balance | null;
    error: string;
  }>({ data: null, error: "" });
  const [occupancyOpen, setOccupancyOpen] = useState(false);
  const [occupancyRefresh, setOccupancyRefresh] = useState(0);
  const validCustom =
    !!custom && !!customTo && custom <= customTo && customTo <= todayBangkok();
  const cameras = useApi("/api/cameras", normalizeCameras, 60000);
  const activeCameras = (cameras.data ?? []).filter((item) => item.enabled);
  const selectedCamera =
    cameras.data && !activeCameras.some((item) => item.name === camera)
      ? ""
      : camera;
  useEffect(() => {
    if (!cameras.data) return;
    if (
      camera &&
      !cameras.data.some((item) => item.enabled && item.name === camera)
    )
      setCamera("");
  }, [cameras.data, camera]);
  const yesterday = yesterdayBangkok();
  const query = new URLSearchParams({
    type: apiType(domain.key),
    range: range === "custom" || range === "yesterday" ? "day" : range,
    recent: "1000",
  });
  if (selectedCamera) query.set("cameras", selectedCamera);
  if (dir && supportsDirection) query.set("dir", dir);
  if (range === "custom" && validCustom) {
    query.set("from", custom);
    query.set("to", customTo);
  }
  if (range === "yesterday") {
    query.set("from", yesterday);
    query.set("to", yesterday);
  }
  const summary = useApi(
    !supported || (range === "custom" && !validCustom)
      ? null
      : `/api/summary?${query}`,
    normalizeSummary,
    live ? 30000 : 0,
  );
  const data = summary.data,
    firstLoading = summary.loading && !data;
  const metrics = [
    {
      label: domain.totalLabel,
      value: data?.total,
      icon: Activity,
      tone: "purple",
      hint: "เหตุการณ์ในช่วงเวลาที่เลือก",
    },
    {
      label: "ตรวจจับขาเข้า",
      value: data?.inCount,
      icon: ArrowDownLeft,
      tone: "green",
      hint: "ทิศทางเข้าในพื้นที่",
    },
    {
      label: "ตรวจจับขาออก",
      value: data?.outCount,
      icon: ArrowUpRight,
      tone: "orange",
      hint: "ทิศทางออกจากพื้นที่",
    },
    {
      label: "ไม่ระบุทิศทาง",
      value: data?.neutral,
      icon: Camera,
      tone: "blue",
      hint: "เหตุการณ์ที่ไม่มีทิศทาง",
    },
  ];
  const exportQuery = new URLSearchParams({
    type: domain.key,
    range: range === "yesterday" ? "custom" : range,
  });
  if (selectedCamera) exportQuery.set("cameras", selectedCamera);
  if (dir && supportsDirection) exportQuery.set("dir", dir);
  if (range === "custom") {
    exportQuery.set("from", custom);
    exportQuery.set("to", customTo);
  }
  if (range === "yesterday") {
    exportQuery.set("from", yesterday);
    exportQuery.set("to", yesterday);
  }
  const actions = (
    <div className="heading-actions">
      <button
        className="button"
        onClick={() => {
          summary.retry();
          cameras.retry();
          setOccupancyRefresh((value) => value + 1);
        }}
        disabled={summary.loading}
        aria-label="รีเฟรชข้อมูล"
      >
        <RefreshCw size={16} className={summary.loading ? "spin" : ""} />
        <span>รีเฟรช</span>
      </button>
      {auth.can("reports.export") && (
        <Link className="button button-primary" href={`/export?${exportQuery}`}>
          <Download size={16} />
          ส่งออกรายงาน
        </Link>
      )}
    </div>
  );
  if (!supported)
    return (
      <div className="page">
        <div className="page-heading">
          <h1>{domain.title}</h1>
        </div>
        <section className="panel">
          <EmptyState
            title="ยังไม่รองรับรายงานประเภทนี้"
            description="ดูรายงานนับรถ บุคคล และป้ายทะเบียนได้จากเมนูด้านข้าง"
            action={
              <Link className="button button-primary" href="/summary">
                ดูภาพรวม
              </Link>
            }
          />
        </section>
      </div>
    );
  return (
    <div className={`page ${domain.key === "summary" ? "soft-mint-home" : ""}`}>
      {domain.key === "summary" ? (
        <h1 className="sr-only">หน้าหลัก</h1>
      ) : (
        <div className="page-heading">
          <div>
            <div className="eyebrow">MONITORING OVERVIEW</div>
            <h1>{domain.title}</h1>
            <p>{domain.description}</p>
          </div>
          {actions}
        </div>
      )}
      <div className="filter-bar">
        <div className="filter-fields">
          <label className="filter-select">
            <Camera size={16} />
            <select
              aria-label="เลือกกล้อง"
              value={selectedCamera}
              onChange={(e) => setCamera(e.target.value)}
            >
              <option value="">กล้องทั้งหมด</option>
              {activeCameras.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-select">
            <SlidersHorizontal size={15} />
            <select
              aria-label="เลือกทิศทาง"
              disabled={!supportsDirection}
              title={
                !supportsDirection ? "ข้อมูลประเภทนี้ไม่มีการระบุทิศทาง" : undefined
              }
              value={supportsDirection ? dir : ""}
              onChange={(e) => setDir(e.target.value)}
            >
              <option value="">ทุกทิศทาง</option>
              <option value="in">ขาเข้า</option>
              <option value="out">ขาออก</option>
            </select>
          </label>
        </div>
        <div className="range-group" role="group" aria-label="ช่วงเวลารายงาน">
          {[
            ["hour", "1 ชั่วโมง"],
            ["day", "วันนี้"],
            ["yesterday", "เมื่อวาน"],
            ["7d", "7 วัน"],
            ["1m", "30 วัน"],
            ["3m", "90 วัน"],
            ["year", "1 ปี"],
            ["all", "ข้อมูลทั้งหมด"],
            ["custom", "เลือกช่วงวันที่"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={range === key ? "selected" : ""}
              aria-pressed={range === key}
              onClick={() => setRange(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {domain.key === "summary" && actions}
        {range === "custom" && (
          <div className="dashboard-date-range">
            <label>
              จากวันที่
              <input
                type="date"
                aria-label="วันที่เริ่มตรวจจับ"
                value={custom}
                max={todayBangkok()}
                onChange={(e) => setCustom(e.target.value)}
              />
            </label>
            <span>ถึง</span>
            <label>
              ถึงวันที่
              <input
                type="date"
                aria-label="วันที่สิ้นสุดตรวจจับ"
                value={customTo}
                min={custom}
                max={todayBangkok()}
                onChange={(e) => setCustomTo(e.target.value)}
              />
            </label>
            {!validCustom && (
              <p role="alert">เลือกช่วงวันที่ให้ถูกต้อง โดยวันเริ่มต้องไม่เกินวันสิ้นสุดหรือวันนี้</p>
            )}
          </div>
        )}
      </div>
      <div className="data-status">
        <span
          className={`status-dot ${summary.error ? "offline" : data ? "online" : ""}`}
        />
        <span>
          {summary.error
            ? "การเชื่อมต่อขัดข้อง"
            : summary.loading
              ? "กำลังอัปเดตข้อมูล"
              : data
                ? "เชื่อมต่อบริการข้อมูลแล้ว"
                : "รอข้อมูล"}
        </span>
        {summary.updated > 0 && (
          <span className="updated-time">
            อัปเดต{" "}
            {dateTime(new Date(summary.updated).toISOString(), {
              day: undefined,
              month: undefined,
              second: "2-digit",
            })}
          </span>
        )}
        <button
          className="live-toggle"
          onClick={() => setLive((v) => !v)}
          aria-pressed={live}
        >
          {live ? <Pause size={12} /> : <Play size={12} />}{" "}
          {live ? "อัปเดตทุก 30 วินาที" : "หยุดอัปเดตชั่วคราว"}
        </button>
      </div>
      {summary.error && (
        <ErrorNotice
          message={summary.error}
          onRetry={summary.retry}
          stale={!!data}
        />
      )}
      {data?.dataRange?.from && data.dataRange.to && (
        <div
          className={`source-date-notice ${data.total === 0 ? "empty-period" : ""}`}
        >
          <div>
            <strong>
              {data.total === 0
                ? "ไม่พบเหตุการณ์ในช่วงเวลาที่เลือก"
                : "ช่วงข้อมูลที่มีในระบบ"}
            </strong>
            <span>
              มีข้อมูลตั้งแต่{" "}
              {dateTime(data.dataRange.from, {
                year: "numeric",
                hour: undefined,
                minute: undefined,
              })}{" "}
              ถึง{" "}
              {dateTime(data.dataRange.to, {
                year: "numeric",
                hour: undefined,
                minute: undefined,
              })}
            </span>
          </div>
          {range !== "all" && (
            <button
              className="button button-small"
              onClick={() => setRange("all")}
            >
              ดูข้อมูลทั้งหมด
            </button>
          )}
        </div>
      )}
      {domain.key !== "summary" && (
        <div className="metrics-grid">
          {metrics.map(({ label, value, icon: Icon, tone, hint }) => (
            <section className="metric-card" key={label}>
              <div className="metric-top">
                <span>{label}</span>
                <span className={`metric-icon ${tone}`}>
                  <Icon size={19} />
                </span>
              </div>
              <div
                className={`metric-number ${firstLoading ? "skeleton" : ""}`}
              >
                {value == null ? "—" : number(value)}
              </div>
              <span className="metric-hint">{hint}</span>
            </section>
          ))}
        </div>
      )}
      {domain.key === "summary" && (
        <SoftMintHome
          valid={
            !!capabilities.data?.eventTypes.includes("vehicle_count") &&
            !(range === "custom" && !validCustom)
          }
          cameras={cameras.data ?? []}
          cameraLoading={cameras.loading}
          cameraError={cameras.error ?? ""}
          onRetryCameras={cameras.retry}
          query={query.toString()}
          cameraFilter={selectedCamera}
          interval={live ? 30000 : 0}
          retryKey={occupancyRefresh}
          occupancy={occupancy}
          onConfigureOccupancy={() => setOccupancyOpen(true)}
        />
      )}
      {(domain.key === "summary" || domain.key === "vehicle_count") && (
        <OccupancyPanel
          cameras={cameras.data ?? []}
          interval={live ? 30000 : 0}
          refreshKey={occupancyRefresh}
          onSnapshot={setOccupancy}
          compact={domain.key === "summary"}
          requestedOpen={occupancyOpen}
          onDismiss={() => setOccupancyOpen(false)}
        />
      )}
      {domain.key !== "summary" && (
        <div className="analytics-grid">
          <ActivityChart data={data} />
          <Breakdown
            data={data}
            combineTrucks={domain.key === "vehicle_count"}
          />
        </div>
      )}
      <div className="section-heading">
        <h2>สำรวจข้อมูลเชิงลึก</h2>
        <span>ข้อมูลตามตัวกรองที่เลือก</span>
      </div>
      <div className="insight-strip">
        <div>
          <span className="insight-icon">
            <Camera size={20} />
          </span>
          <div>
            <small>กล้องที่มีเหตุการณ์</small>
            <strong>
              {data ? number(data.perCamera.length) : "—"} <span>กล้อง</span>
            </strong>
          </div>
        </div>
        <div>
          <span className="insight-icon green">
            <Activity size={20} />
          </span>
          <div>
            <small>ประเภทที่ตรวจพบ</small>
            <strong>
              {data ? number(data.byType.length) : "—"} <span>ประเภท</span>
            </strong>
          </div>
        </div>
        <div>
          <span className="insight-icon orange">
            <ArrowDownLeft size={20} />
          </span>
          <div>
            <small>กล้องที่พบเหตุการณ์มากที่สุด</small>
            <strong className="insight-camera">
              {data?.perCamera.slice().sort((a, b) => b.total - a.total)[0]
                ?.cameraName || "—"}
            </strong>
          </div>
        </div>
        {auth.can("cameras.manage") && <Link href="/cameras">
          จัดการกล้อง
          <ChevronRight size={16} />
        </Link>}
      </div>
      {firstLoading ? (
        <section className="panel">
          <div className="panel-heading">
            <h2>เหตุการณ์ที่ตรวจพบ</h2>
            <span className="muted">กำลังโหลด…</span>
          </div>
          <div className="skeleton-table" aria-label="กำลังโหลดเหตุการณ์">
            {[1, 2, 3, 4].map((i) => (
              <div className="skeleton" key={i} />
            ))}
          </div>
        </section>
      ) : data ? (
        <>
          <EventTable events={data.recent} domain={domain.key} />
          {data.total > data.recent.length && (
            <p className="footnote">
              แสดงเหตุการณ์ล่าสุดสูงสุด 1,000 รายการจาก {number(data.total)} เหตุการณ์
              ใช้ส่งออกรายงานเพื่อดาวน์โหลดข้อมูลเพิ่มเติม
            </p>
          )}
        </>
      ) : (
        <section className="panel">
          <EmptyState
            title="รอข้อมูลจากบริการตรวจจับ"
            description="ตรวจสอบการเชื่อมต่อ แล้วกดลองอีกครั้งเพื่อแสดงข้อมูลจริง"
            action={
              <button className="button" onClick={summary.retry}>
                <RefreshCw size={15} />
                โหลดข้อมูลอีกครั้ง
              </button>
            }
          />
        </section>
      )}
      {cameras.error && (
        <p className="footnote">
          ยังโหลดตัวเลือกกล้องไม่ได้{" "}
          <button className="text-button" onClick={cameras.retry}>
            ลองอีกครั้ง
          </button>
        </p>
      )}
    </div>
  );
}
