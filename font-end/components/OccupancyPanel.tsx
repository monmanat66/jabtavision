"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth";
import { useApi } from "@/lib/use-api";
import { requestJson, errorMessage } from "@/lib/client-api";
import { number, dateTime } from "@/lib/format";
import type { Camera } from "@/lib/types";
import Modal from "./ui/Modal";
import { ErrorNotice } from "./ui/Feedback";
import { Car, Settings2 } from "./Icons";
import ParkingOccupancyCounts, {
  type CategoryBalances,
} from "./ParkingOccupancyCounts";
import { parkingCapacity } from "@/lib/parking-capacity";

type Settings = {
  baseline_count: number;
  baseline_motorcycle_count?: number;
  baseline_at: string;
  camera_ids: string[];
  reversed_camera_ids: string[];
  confirmed: boolean;
  reset_daily?: boolean;
  calibrations?: {
    category: "cars" | "motorcycles";
    at: string;
    adjustment: number;
    observed_count: number;
  }[];
};
export type Balance = {
  configured: boolean;
  byCategory?: CategoryBalances;
  unclassifiedCount?: number;
  restricted?: boolean;
  accountingMode?: "continuous" | "daily_net";
  deficitCount?: number;
  perCamera?: {
    cameraId: string;
    cameraName: string;
    enabled: boolean;
    inCount: number;
    outCount: number;
    unknownCount: number;
    netCount: number;
    lastEventAt: string | null;
    reversed: boolean;
  }[];
  resetDaily?: boolean;
  periodStart?: string;
  nextResetAt?: string | null;
  baselineUsed?: number;
  estimatedCount?: number;
  netCount?: number;
  inCount?: number;
  outCount?: number;
  unknownCount?: number;
  needsReview?: boolean;
  missingCameras?: boolean;
  lastEventAt?: string | null;
  updatedAt: string;
  settings?: Settings;
};
function normalize(value: unknown): Balance {
  if (!value || typeof value !== "object")
    throw Error("รูปแบบยอดรถคงเหลือไม่ถูกต้อง");
  const v = value as Balance;
  if (typeof v.configured !== "boolean") throw Error("รูปแบบยอดรถคงเหลือไม่ถูกต้อง");
  if (!v.configured)
    return {
      configured: false,
      restricted: v.restricted,
      updatedAt: v.updatedAt,
    };
  if (
    !v.settings ||
    !Array.isArray(v.settings.camera_ids) ||
    !Array.isArray(v.settings.reversed_camera_ids) ||
    !v.settings.baseline_at ||
    !Number.isInteger(v.settings.baseline_count)
  )
    throw Error("รูปแบบค่าเริ่มต้นรถคงเหลือไม่ถูกต้อง");
  for (const field of [
    "estimatedCount",
    "inCount",
    "outCount",
    "unknownCount",
  ] as const)
    if (!Number.isInteger(v[field]) || v[field]! < 0)
      throw Error("รูปแบบยอดรถคงเหลือไม่ถูกต้อง");
  if (!Number.isInteger(v.netCount)) throw Error("รูปแบบยอดรถคงเหลือไม่ถูกต้อง");
  if (v.byCategory) {
    for (const key of ["cars", "motorcycles"] as const) {
      const item = v.byCategory[key];
      if (
        !item ||
        item.capacity !== parkingCapacity[key] ||
        !Number.isInteger(item.netCount) ||
        !Number.isInteger(item.estimatedCount) ||
        item.estimatedCount < 0 ||
        item.estimatedCount > item.capacity
      )
        throw Error("รูปแบบยอดรถแยกประเภทไม่ถูกต้อง");
    }
  }
  return v;
}
export default function OccupancyPanel({
  cameras,
  interval,
  refreshKey,
  onSnapshot,
  compact = false,
  requestedOpen = false,
  onDismiss,
}: {
  compact?: boolean;
  requestedOpen?: boolean;
  onDismiss?: () => void;
  cameras: Camera[];
  interval: number;
  refreshKey: number;
  onSnapshot?: (state: { data: Balance | null; error: string }) => void;
}) {
  const auth = useAuth();
  const balance = useApi("/api/occupancy", normalize, interval),
    [open, setOpen] = useState(false),
    [saving, setSaving] = useState(false),
    lastRefresh = useRef(refreshKey);
  useEffect(() => {
    if (lastRefresh.current !== refreshKey) {
      lastRefresh.current = refreshKey;
      balance.retry();
    }
  }, [refreshKey, balance.retry]);
  useEffect(() => {
    onSnapshot?.({ data: balance.data, error: balance.error });
  }, [balance.data, balance.error, onSnapshot]);
  const modalOpen = open || requestedOpen;
  function close() {
    if (!saving) {
      setOpen(false);
      onDismiss?.();
    }
  }
  const data = balance.data,
    settings = data?.settings,
    invalid = !!data?.missingCameras || (data?.netCount ?? 0) < 0;
  return (
    <>
      {!compact && (
        <section className="occupancy-panel" aria-label="ยอดรถคงอยู่ในศูนย์การค้า">
          <div className="occupancy-main">
            <div className="occupancy-title">
              <span className="metric-icon purple">
                <Car size={22} />
              </span>
              <div>
                <h2>รถคงอยู่ในศูนย์การค้า</h2>
                <p>
                  {settings?.reset_daily
                    ? "ยอดรายวันจากรถเข้า − รถออก · เริ่ม 0 เวลา 00:00"
                    : "ยอดประมาณการจากรถเข้า − รถออก"}
                </p>
              </div>
            </div>
            {data?.byCategory ? (
              <ParkingOccupancyCounts
                data={data.byCategory}
                missing={data.missingCameras}
              />
            ) : (
              <div className="occupancy-number">
                {data?.configured && !invalid
                  ? number(data.estimatedCount!)
                  : "—"}
                <small>คัน</small>
              </div>
            )}
            <span
              className={`occupancy-badge ${!settings?.confirmed || data?.needsReview ? "unconfirmed" : ""}`}
            >
              {!data?.configured
                ? "ยังไม่ได้ตั้งค่ายอดเริ่มต้น"
                : invalid
                  ? "ต้องตรวจสอบยอด"
                  : settings?.reset_daily
                    ? "ยอดรายวัน · รีเซ็ต 00:00 เวลาไทย"
                    : !settings?.confirmed
                      ? "ประมาณการ · ยังไม่ยืนยันยอดเริ่มต้น"
                      : "ประมาณการจากยอดเริ่มต้นที่ยืนยันแล้ว"}
            </span>
          </div>
          <div className="occupancy-details">
            {data?.configured && settings && (
              <>
                <div className="occupancy-equation">
                  <span>
                    เริ่มต้น{" "}
                    <strong>
                      {number(
                        data.baselineUsed ??
                          (settings.reset_daily ? 0 : settings.baseline_count),
                      )}
                    </strong>
                  </span>
                  <span>
                    + เข้า <strong>{number(data.inCount!)}</strong>
                  </span>
                  <span>
                    − ออก <strong>{number(data.outCount!)}</strong>
                  </span>
                </div>
                <p>
                  ตั้งแต่{" "}
                  {dateTime(data.periodStart ?? settings.baseline_at, {
                    year: "numeric",
                    second: "2-digit",
                  })}{" "}
                  · กล้องขอบเขต {settings.camera_ids.length} ตัว
                </p>
                <p>
                  {settings.reset_daily
                    ? "เริ่มนับจาก 0 ใหม่ทุกวัน เวลา 00:00 (Asia/Bangkok) · ไม่นับรถจอดค้างคืน"
                    : "ยอดนี้ไม่เปลี่ยนตามตัวกรองรายงาน และไม่รีเซ็ตตอนเที่ยงคืน"}
                </p>
                {settings.reset_daily && data.nextResetAt && (
                  <p>
                    รีเซ็ตครั้งถัดไป{" "}
                    {dateTime(data.nextResetAt, {
                      year: "numeric",
                      second: "2-digit",
                    })}
                  </p>
                )}
                {data.lastEventAt && (
                  <p>
                    เหตุการณ์ล่าสุด{" "}
                    {dateTime(data.lastEventAt, {
                      year: "numeric",
                      second: "2-digit",
                    })}
                  </p>
                )}
              </>
            )}
            {!settings?.confirmed && !settings?.reset_daily && (
              <p className="occupancy-warning">
                ควรตั้งจำนวนรถจริงเริ่มต้น และตรวจว่าทิศของกล้องตรงกับการเข้า–ออกศูนย์
              </p>
            )}
            {(data?.netCount ?? 0) < 0 && (
              <p className="occupancy-warning">
                ยอดคำนวณติดลบ ({number(data!.netCount!)} คัน)
                กรุณาตรวจทิศกล้องหรือปรับยอดเริ่มต้น
              </p>
            )}
            {!!data?.unknownCount && (
              <p className="occupancy-warning">
                มี {number(data.unknownCount)} เหตุการณ์ไม่ระบุทิศทาง ซึ่งยังไม่นำมาคิดยอด
              </p>
            )}
            {data?.missingCameras && (
              <p className="occupancy-warning">
                ไม่พบกล้องที่ตั้งค่าไว้บางตัว กรุณาตรวจรายการกล้องขอบเขต
              </p>
            )}
            {auth.can("occupancy.manage") && (
              <button
                type="button"
                className="button button-small"
                onClick={() => setOpen(true)}
              >
                <Settings2 size={15} />
                ตั้งค่ายอดรถคงเหลือ
              </button>
            )}
            {balance.error && (
              <ErrorNotice
                message={balance.error}
                onRetry={balance.retry}
                stale={!!data}
              />
            )}
          </div>
        </section>
      )}
      <Modal
        open={modalOpen && auth.can("occupancy.manage")}
        title="ตั้งค่ายอดรถคงเหลือในศูนย์"
        width={740}
        onClose={close}
      >
        {modalOpen && auth.can("occupancy.manage") && (
          <>
            <OccupancyAudit data={data} />
            <OccupancyForm
              cameras={cameras}
              settings={settings}
              onBusy={setSaving}
              onCancel={close}
              onSaved={() => {
                setOpen(false);
                onDismiss?.();
                balance.retry();
              }}
            />
          </>
        )}
      </Modal>
    </>
  );
}
function OccupancyAudit({ data }: { data: Balance | null }) {
  if (!data?.configured || !data.settings) return null;
  return (
    <details className="occupancy-audit" open={data.needsReview}>
      <summary>ตรวจสอบยอดจากแต่ละกล้อง</summary>
      <p>
        ตั้งต้น {number(data.baselineUsed ?? data.settings.baseline_count)} + เข้า{" "}
        {number(data.inCount ?? 0)} − ออก {number(data.outCount ?? 0)} ={" "}
        {number(data.netCount ?? 0)} คัน
      </p>
      <p>
        ตั้งแต่{" "}
        {dateTime(data.periodStart ?? data.settings.baseline_at, {
          second: "2-digit",
          year: "numeric",
        })}{" "}
        ถึง {dateTime(data.updatedAt, { second: "2-digit" })} ·
        ไม่เปลี่ยนตามตัวกรองรายงาน
      </p>
      {data.byCategory && (
        <div className="table-scroll">
          <table aria-label="การคำนวณแยกประเภทรถ">
            <thead>
              <tr>
                <th>ประเภท</th>
                <th>ตั้งต้น</th>
                <th>เข้า</th>
                <th>ออก</th>
                <th>ยอดดิบ</th>
                <th>ความจุ</th>
              </tr>
            </thead>
            <tbody>
              {(["cars", "motorcycles"] as const).map((key) => (
                <tr key={key}>
                  <td>{key === "cars" ? "รถยนต์" : "มอเตอร์ไซค์"}</td>
                  <td>{data.byCategory![key].baselineUsed}</td>
                  <td>{data.byCategory![key].inCount}</td>
                  <td>{data.byCategory![key].outCount}</td>
                  <td>{data.byCategory![key].netCount}</td>
                  <td>{data.byCategory![key].capacity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!data.unclassifiedCount && (
        <p className="occupancy-warning">
          ไม่ทราบประเภทรถ {number(data.unclassifiedCount)} รายการ ·
          ยังไม่รวมในช่องจอดทั้งสองประเภท
        </p>
      )}
      {!!data.settings.calibrations?.length && (
        <div className="footnote">
          {data.settings.calibrations.map((c, i) => (
            <p key={i}>
              ปรับเทียบ{c.category === "cars" ? "รถยนต์" : "มอเตอร์ไซค์"}เป็น{" "}
              {number(c.observed_count)} คัน ณ{" "}
              {dateTime(c.at, { second: "2-digit" })} · ชดเชย{" "}
              {c.adjustment > 0 ? "+" : ""}
              {number(c.adjustment)} คัน
            </p>
          ))}
        </div>
      )}
      {!!data.deficitCount && (
        <p className="occupancy-warning">
          รถออกเกินยอดที่มี {number(data.deficitCount)} คัน ·
          ตรวจการตรวจจับขาเข้าและขาออก
        </p>
      )}
      {!!data.perCamera?.length && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>กล้อง</th>
                <th>เข้า</th>
                <th>ออก</th>
                <th>สุทธิ</th>
                <th>ล่าสุด</th>
              </tr>
            </thead>
            <tbody>
              {data.perCamera.map((c) => (
                <tr key={c.cameraId}>
                  <td>
                    {c.cameraName}
                    {c.reversed ? " · กลับทิศ" : ""}
                    {!c.enabled ? " · ปิดใช้งาน" : ""}
                  </td>
                  <td>{number(c.inCount)}</td>
                  <td>{number(c.outCount)}</td>
                  <td>{number(c.netCount)}</td>
                  <td>
                    {c.lastEventAt ? dateTime(c.lastEventAt) : "ยังไม่มีเหตุการณ์"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="footnote">
        สุทธิรายกล้องเป็นส่วนที่เพิ่มหรือลดยอดทั้งศูนย์ กล้องทางออกอาจติดลบได้ตามปกติ
      </p>
    </details>
  );
}
const localTime = (value?: string) =>
  new Date((value ? new Date(value).getTime() : Date.now()) + 7 * 3600000)
    .toISOString()
    .slice(0, 19);
function OccupancyForm({
  cameras,
  settings,
  onBusy,
  onCancel,
  onSaved,
}: {
  cameras: Camera[];
  settings?: Settings;
  onBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [count, setCount] = useState(String(settings?.baseline_count ?? 0)),
    [motorcycleCount, setMotorcycleCount] = useState(
      String(settings?.baseline_motorcycle_count ?? 0),
    ),
    [at, setAt] = useState(localTime(settings?.baseline_at)),
    [ids, setIds] = useState(settings?.camera_ids ?? []),
    [reversed, setReversed] = useState(settings?.reversed_camera_ids ?? []),
    [confirmed, setConfirmed] = useState(settings?.confirmed ?? false),
    [resetDaily, setResetDaily] = useState(settings?.reset_daily ?? false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const quantity = Number(count),
      motorcycleQuantity = Number(motorcycleCount),
      stamp = new Date(`${at}+07:00`);
    if (
      (!resetDaily &&
        (!count.trim() ||
          !Number.isInteger(quantity) ||
          quantity < 0 ||
          quantity > parkingCapacity.cars ||
          !motorcycleCount.trim() ||
          !Number.isInteger(motorcycleQuantity) ||
          motorcycleQuantity < 0 ||
          motorcycleQuantity > parkingCapacity.motorcycles ||
          !Number.isFinite(stamp.getTime()) ||
          stamp.getTime() > Date.now())) ||
      !ids.length
    ) {
      setError("ระบุยอดเริ่มต้น เวลาไม่เกินปัจจุบัน และเลือกกล้องอย่างน้อย 1 ตัว");
      return;
    }
    setBusy(true);
    onBusy(true);
    try {
      await requestJson("/api/occupancy", {
        method: "POST",
        body: JSON.stringify({
          baseline_count:
            Number.isInteger(quantity) && quantity >= 0 && quantity <= 1000000
              ? quantity
              : 0,
          baseline_motorcycle_count:
            Number.isInteger(motorcycleQuantity) &&
            motorcycleQuantity >= 0 &&
            motorcycleQuantity <= parkingCapacity.motorcycles
              ? motorcycleQuantity
              : 0,
          calibrations:
            settings &&
            quantity === settings.baseline_count &&
            motorcycleQuantity === (settings.baseline_motorcycle_count ?? 0) &&
            resetDaily === !!settings.reset_daily &&
            Math.abs(stamp.getTime() - Date.parse(settings.baseline_at)) <
              1000 &&
            JSON.stringify(ids) === JSON.stringify(settings.camera_ids) &&
            JSON.stringify(reversed.filter((id) => ids.includes(id))) ===
              JSON.stringify(settings.reversed_camera_ids)
              ? (settings.calibrations ?? [])
              : [],
          baseline_at: Number.isFinite(stamp.getTime())
            ? stamp.toISOString()
            : new Date().toISOString(),
          camera_ids: ids,
          reversed_camera_ids: reversed.filter((id) => ids.includes(id)),
          confirmed,
          reset_daily: resetDaily,
        }),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <form className="form-stack" onSubmit={save}>
      <p className="form-intro">
        {resetDaily
          ? "ยอดรายวัน = รถเข้าตั้งแต่ 00:00 − รถออกตั้งแต่ 00:00 เริ่มจาก 0 ทุกวันตามเวลาไทย ไม่นับรถที่จอดค้างคืน"
          : "ยอดคงเหลือ = รถที่มีอยู่จริง ณ เวลาเริ่มต้น + รถเข้าหลังเวลานั้น − รถออกหลังเวลานั้น ยอดสะสมต่อเนื่องข้ามวัน"}
      </p>
      {error && <ErrorNotice message={error} />}
      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={resetDaily}
          disabled={busy}
          onChange={(e) => setResetDaily(e.target.checked)}
        />
        <span>
          <strong>รีเซ็ตยอดทุกวัน เวลา 00:00 (เวลาไทย)</strong>
          <small>โหมดยอดสุทธิรายวันเท่านั้น · แนะนำปิดเพื่อเก็บยอดรถจอดสะสมข้ามคืน</small>
        </span>
      </label>
      {!resetDaily && (
        <>
          <div className="two-fields">
            <label className="field">
              รถยนต์เริ่มต้น (ไม่เกิน 751 คัน)
              <input
                type="number"
                required
                min={0}
                max={parkingCapacity.cars}
                step={1}
                value={count}
                disabled={busy}
                onChange={(e) => setCount(e.target.value)}
              />
            </label>
            <label className="field">
              มอเตอร์ไซค์เริ่มต้น (ไม่เกิน 321 คัน)
              <input
                type="number"
                required
                min={0}
                max={parkingCapacity.motorcycles}
                step={1}
                value={motorcycleCount}
                disabled={busy}
                onChange={(e) => setMotorcycleCount(e.target.value)}
              />
            </label>
            <label className="field">
              เวลาอ้างอิง (เวลาไทย)
              <input
                type="datetime-local"
                step={1}
                required
                value={at}
                disabled={busy}
                onChange={(e) => setAt(e.target.value)}
              />
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => setAt(localTime())}
              >
                ใช้เวลาปัจจุบัน
              </button>
            </label>
          </div>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>ยืนยันยอดตั้งต้นจากจำนวนรถจริง ณ เวลาที่ระบุ</span>
          </label>
        </>
      )}
      <fieldset className="occupancy-camera-choices">
        <legend>กล้องขอบเขตศูนย์และการแปลทิศทาง</legend>
        <p className="form-intro">
          เลือกเฉพาะทางเข้า–ออกศูนย์ ไม่รวมกล้องระหว่างอาคารหรือชั้นจอดรถซ้ำ ต้องกำหนด
          IN/OUT ให้หมายถึงการเข้า–ออกศูนย์จริง
        </p>
        {cameras.map((camera) => (
          <div className="occupancy-camera-choice" key={camera.id}>
            <label className="checkbox-field">
              <input
                type="checkbox"
                disabled={busy}
                checked={ids.includes(camera.id)}
                onChange={(e) =>
                  setIds((current) =>
                    e.target.checked
                      ? [...current, camera.id]
                      : current.filter((id) => id !== camera.id),
                  )
                }
              />
              <span>
                {camera.name}
                {!camera.enabled ? " (ปิดใช้งาน)" : ""}
              </span>
            </label>
            <label className="field">
              การนับ {camera.name}
              <select
                disabled={busy || !ids.includes(camera.id)}
                value={reversed.includes(camera.id) ? "reverse" : "normal"}
                onChange={(e) =>
                  setReversed((current) =>
                    e.target.value === "reverse"
                      ? [...new Set([...current, camera.id])]
                      : current.filter((id) => id !== camera.id),
                  )
                }
              >
                <option value="normal">IN = เข้าศูนย์ · OUT = ออกศูนย์</option>
                <option value="reverse">IN = ออกศูนย์ · OUT = เข้าศูนย์</option>
              </select>
            </label>
          </div>
        ))}
      </fieldset>
      <p className="footnote">
        กล้องที่ปิดแล้วก็ต้องเก็บเหตุการณ์เดิมมาคิดยอด จนกว่าจะปรับยอดตั้งต้นใหม่
        การตั้งค่านี้ไม่เปลี่ยนเส้นนับหรือข้อมูลตรวจจับเดิม
      </p>
      <div className="form-actions">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={onCancel}
        >
          ยกเลิก
        </button>
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? "กำลังบันทึก…" : "บันทึกยอดเริ่มต้น"}
        </button>
      </div>
    </form>
  );
}
