"use client";
import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from "react";
import {
  Box,
  Expand,
  RotateCcw,
  Eye,
  Layers3,
  Car,
  MapPin,
  Video,
  Info,
} from "lucide-react";
import { number } from "@/lib/format";
import Modal from "@/components/ui/Modal";
import {
  parkingZones,
  carCapacity,
  motorcycleCapacity,
} from "../data/parkingZones";
import {
  cameraMarkers as configuredMarkers,
  parkingSpaces,
} from "../data/siteLayout";
import { useSceneTheme } from "../hooks/useSceneTheme";
import ZoneLabels from "./ZoneLabels";
import type {
  CameraMarker,
  ParkingSpace,
  ParkingViewerProps,
  ZoneId,
} from "../types";
const Scene = dynamic(() => import("./ParkingScene"), {
  ssr: false,
  loading: () => (
    <div className="parking-loading" role="status">
      กำลังโหลดตัวแสดงผล 3 มิติ…
    </div>
  ),
});
class SceneBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="parking-fallback" role="alert">
        <Box size={36} />
        <h2>เปิดโมเดล 3 มิติไม่สำเร็จ</h2>
        <p>ข้อมูลโซนยังดูได้จากรายการด้านข้าง</p>
        <button className="button" onClick={this.props.onRetry}>
          ลองเปิดใหม่
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export default function Parking3DViewer({
  cameraMarkers = configuredMarkers,
  onCameraSelect,
  onZoneSelect,
  onParkingSpaceSelect,
}: ParkingViewerProps) {
  const theme = useSceneTheme();
  const [compact, setCompact] = useState(false),
    [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    const media = matchMedia("(max-width: 900px)");
    const sync = () => {
      setCompact(media.matches);
      if (!media.matches) setDrawerOpen(false);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const overlayRoot = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<ZoneId>("P5"),
    [visible, setVisible] = useState<ZoneId[]>(["P1", "P2", "P3", "P4", "P5"]),
    [floor, setFloor] = useState<number | null>(null),
    [exploded, setExploded] = useState(false),
    [labels, setLabels] = useState(true),
    [outlines, setOutlines] = useState(true),
    [cars, setCars] = useState(false),
    [space, setSpace] = useState<ParkingSpace | null>(null),
    [camera, setCamera] = useState<CameraMarker | null>(null);
  const [webgl, setWebgl] = useState<boolean | null>(null),
    [ready, setReady] = useState(false),
    [lost, setLost] = useState(false),
    [resetKey, setResetKey] = useState(0),
    [fitKey, setFitKey] = useState(0),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const canvas = document.createElement("canvas");
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2");
      setWebgl(!!gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      setWebgl(false);
    }
    return () => {
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [attempt]);
  const onReady = useCallback(() => setReady(true), []),
    onLost = useCallback(() => setLost(true), []);
  const pickZone = useCallback(
    (id: ZoneId) => {
      setSelected(id);
      setSpace(null);
      setCamera(null);
      onZoneSelect?.(parkingZones.find((z) => z.id === id)!);
    },
    [onZoneSelect],
  );
  function chooseZone(id: ZoneId) {
    if (!visible.includes(id)) setVisible((v) => [...v, id]);
    pickZone(id);
  }
  const pickSpace = useCallback(
    (value: ParkingSpace) => {
      setSelected(value.zoneId);
      setSpace(value);
      setCamera(null);
      onParkingSpaceSelect?.(value);
      onZoneSelect?.(parkingZones.find((z) => z.id === value.zoneId)!);
    },
    [onParkingSpaceSelect, onZoneSelect],
  );
  const pickCamera = useCallback(
    (value: CameraMarker) => {
      setCamera(value);
      setSpace(null);
      setSelected(value.zoneId);
      onCameraSelect?.(value);
    },
    [onCameraSelect],
  );
  const zone = parkingZones.find((z) => z.id === selected)!,
    selectedCapacity =
      zone.id === "P5" && floor != null
        ? zone.floorCapacities![floor]
        : zone.capacity;
  function retry() {
    setReady(false);
    setLost(false);
    setWebgl(null);
    setAttempt((v) => v + 1);
  }
  const sidebar = (
    <aside className="parking-sidebar" aria-label="ข้อมูลโซนจอดรถ">
      <section className="panel parking-zone-picker">
        <div className="panel-heading">
          <h2>พื้นที่จอดรถ</h2>
          <span>5 โซน</span>
        </div>
        {parkingZones.map((z) => (
          <div
            className={`parking-zone-row ${selected === z.id ? "selected" : ""}`}
            key={z.id}
            style={{ "--zone-color": z.color } as React.CSSProperties}
          >
            <button
              className="parking-zone-choice"
              onClick={() => chooseZone(z.id)}
              aria-pressed={selected === z.id}
              aria-label={`ดูโซน ${z.id}`}
            >
              <span className="parking-zone-code">{z.id}</span>
              <span>
                <strong>{z.label}</strong>
                <small>
                  {z.id === "P5" ? "อาคารจอดรถ 6 ชั้น" : "ลานจอดรถกลางแจ้ง"}
                </small>
              </span>
              <b>
                {z.capacity}
                <small>ช่อง</small>
              </b>
            </button>
            <input
              type="checkbox"
              aria-label={`แสดงโซน ${z.id}`}
              checked={visible.includes(z.id)}
              onChange={(e) =>
                setVisible((v) =>
                  e.target.checked
                    ? [...v, z.id]
                    : v.filter((id) => id !== z.id),
                )
              }
            />
          </div>
        ))}
      </section>
      <section
        className="panel parking-zone-details"
        aria-label={`รายละเอียดโซน ${zone.id}`}
        style={{ "--zone-color": zone.color } as React.CSSProperties}
      >
        <div className="parking-selected-zone">
          <span>{zone.id}</span>
          <div>
            <h2>{zone.label}</h2>
            <small>
              {zone.id === "P2" ? "ชื่อย่อยรอยืนยันจากผังต้นฉบับ" : "ข้อมูลความจุตามผัง"}
            </small>
          </div>
        </div>
        <div className="parking-selected-capacity">
          <strong>{selectedCapacity}</strong>
          <span>
            ช่องรถยนต์
            {zone.id === "P5" && floor != null ? ` · ชั้น ${floor}` : ""}
          </span>
        </div>
        {zone.id === "P5" && (
          <>
            <label className="field">
              ชั้นอาคาร P5
              <select
                aria-label="เลือกชั้นอาคาร P5"
                value={floor ?? "all"}
                onChange={(e) => {
                  setFloor(
                    e.target.value === "all" ? null : Number(e.target.value),
                  );
                  setSpace(null);
                }}
              >
                <option value="all">ทุกชั้น · 480 ช่อง</option>
                {Object.entries(zone.floorCapacities!).map(([f, n]) => (
                  <option key={f} value={f}>
                    ชั้น {f} · {n} ช่อง
                  </option>
                ))}
              </select>
            </label>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={exploded}
                onChange={(e) => setExploded(e.target.checked)}
              />
              <span>แยกชั้นอาคาร</span>
            </label>
            <div className="parking-floor-list">
              {Object.entries(zone.floorCapacities!).map(([f, n]) => (
                <button
                  key={f}
                  aria-label={`เลือกชั้น ${f}`}
                  aria-pressed={floor === Number(f)}
                  onClick={() => {
                    setFloor(Number(f));
                    setSpace(null);
                  }}
                >
                  ชั้น {f}
                  <strong>{n}</strong>
                </button>
              ))}
            </div>
          </>
        )}
        <div className="parking-data-note">
          <Info size={16} />
          <span>ยังไม่มีข้อมูลรถจอดจริงรายโซน</span>
        </div>
        {space && (
          <p className="parking-selection" aria-live="polite">
            เลือกช่องจำลอง {space.id} · ตำแหน่งยังไม่ผ่านการสำรวจ
          </p>
        )}
        {camera && (
          <p className="parking-selection" aria-live="polite">
            {camera.name} ·{" "}
            {camera.status === "online"
              ? "ออนไลน์"
              : camera.status === "offline"
                ? "ออฟไลน์"
                : "ยังไม่ทราบสถานะ"}{" "}
            · ยังไม่เชื่อมภาพสด
          </p>
        )}
      </section>
      <section className="panel parking-display">
        <h2>การแสดงผล</h2>
        {[
          [labels, setLabels, "แสดงชื่อโซน", Eye],
          [outlines, setOutlines, "แสดงเส้นขอบโซน", MapPin],
          [cars, setCars, "แสดงรถตัวอย่าง (DEMO)", Car],
        ].map(([checked, set, label, Icon], i) => {
          const Symbol = Icon as typeof Eye;
          return (
            <label className="parking-toggle" key={i}>
              <Symbol size={17} />
              <span>{label as string}</span>
              <input
                type="checkbox"
                checked={checked as boolean}
                onChange={(e) =>
                  (set as (v: boolean) => void)(e.target.checked)
                }
              />
            </label>
          );
        })}
      </section>
      <section className="panel parking-cctv">
        <h2>
          <Video size={18} />
          กล้อง CCTV
        </h2>
        <p>
          {cameraMarkers.length
            ? `${cameraMarkers.filter((c) => c.zoneId === zone.id).length} กล้องที่ผูกพิกัดในโซน ${zone.id}`
            : "ยังไม่มีพิกัดกล้องที่ผูกกับโมเดล"}
        </p>
        <small>เพิ่มพิกัดและชั้นของกล้องก่อนแสดงบนแผนผัง</small>
      </section>
    </aside>
  );
  return (
    <div className="page parking-page">
      <div className="page-heading">
        <div>
          <p className="parking-eyebrow">
            <Box size={16} /> SITE EXPLORER
          </p>
          <h1>โมเดล 3 มิติ</h1>
          <p>มีโชคพลาซ่า เชียงใหม่ · สำรวจอาคารและพื้นที่จอดรถ</p>
        </div>
        <span className="parking-model-badge">โมเดลประมาณการ</span>
      </div>
      <div className="parking-capacity-bar" aria-label="ความจุตามผัง">
        <span>
          <Car size={19} />
          <strong>{number(carCapacity)}</strong> ช่องรถยนต์
        </span>
        <span>
          <Layers3 size={18} />5 โซน · P5 จำนวน 6 ชั้น
        </span>
        <span>รถจักรยานยนต์ {motorcycleCapacity} ช่อง · แยกจากรถยนต์</span>
        <small>ความจุตามผัง ไม่ใช่ยอดรถจอดปัจจุบัน</small>
      </div>
      <div className="parking-workspace">
        <section
          className="parking-stage panel"
          aria-label="ตัวแสดงโมเดลที่จอดรถ 3 มิติ"
          data-scene-theme={theme.dark ? "dark" : "light"}
        >
          <div className="parking-toolbar">
            <div className="parking-toolbar-title">
              <span className="parking-dot" />
              มุมมองพื้นที่
            </div>
            <div>
              <button
                className="icon-button"
                title="กลับมุมมองเริ่มต้น"
                aria-label="กลับมุมมองเริ่มต้น"
                onClick={() => setResetKey((k) => k + 1)}
              >
                <RotateCcw size={17} />
              </button>
              <button
                className="icon-button"
                title="แสดงพื้นที่ทั้งหมด"
                aria-label="แสดงพื้นที่ทั้งหมด"
                onClick={() => setFitKey((k) => k + 1)}
              >
                <Expand size={17} />
              </button>
            </div>
          </div>
          <div className="parking-canvas" key={attempt}>
            {webgl === false || lost ? (
              <div className="parking-fallback" role="status">
                <Box size={42} />
                <h2>{lost ? "การแสดงผล 3 มิติถูกพัก" : "อุปกรณ์นี้ไม่รองรับ WebGL 2"}</h2>
                <p>
                  เปิดการเร่งกราฟิกในเบราว์เซอร์เพื่อหมุนดูโมเดลได้
                  ข้อมูลความจุยังดูได้จากรายการโซน
                </p>
                <button className="button" onClick={retry}>
                  ลองเปิดใหม่
                </button>
              </div>
            ) : webgl === true ? (
              <SceneBoundary key={attempt} onRetry={retry}>
                <Scene
                  overlayRoot={overlayRoot}
                  theme={theme}
                  visible={visible}
                  selected={selected}
                  selectedSpace={space?.id ?? null}
                  floor={floor}
                  exploded={exploded}
                  labels={labels}
                  outlines={outlines}
                  cars={cars}
                  resetKey={resetKey}
                  fitKey={fitKey}
                  cameraMarkers={cameraMarkers}
                  onZoneSelect={pickZone}
                  onSpaceSelect={pickSpace}
                  onCameraSelect={pickCamera}
                  onReady={onReady}
                  onContextLost={onLost}
                />
                {!ready && (
                  <div className="parking-loading" role="status">
                    <div className="skeleton" />
                    กำลังสร้างพื้นที่ 3 มิติ…
                  </div>
                )}
              </SceneBoundary>
            ) : (
              <div className="parking-loading" role="status">
                กำลังตรวจสอบการแสดงผล…
              </div>
            )}
            {webgl === true && !lost && (
              <ZoneLabels
                root={overlayRoot}
                visible={visible}
                selected={selected}
                floor={floor}
                exploded={exploded}
                labels={labels}
                cameras={cameraMarkers}
                onZoneSelect={pickZone}
                onFloorSelect={(f) => {
                  setFloor(f);
                  setSpace(null);
                }}
                onCameraSelect={pickCamera}
              />
            )}
          </div>
          <div className="parking-stage-footer">
            <span>ลากเพื่อหมุน · เลื่อนเพื่อซูม · คลิกขวาแพน · ปุ่มลูกศร / + −</span>
            <span>ตำแหน่งช่องจอดเป็นภาพจำลอง</span>
          </div>
          {cars && (
            <span className="parking-demo-label">
              DEMO · รถประกอบโมเดล ไม่ใช่รถจอดจริง
            </span>
          )}
        </section>
        {compact ? (
          <>
            <button
              className="button parking-mobile-details"
              onClick={() => setDrawerOpen(true)}
              aria-expanded={drawerOpen}
            >
              <Layers3 size={18} />
              ดูรายละเอียดพื้นที่ · {zone.id} · {selectedCapacity} ช่อง
            </button>
            <div className="parking-mobile-drawer">
              <Modal
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
                title="ข้อมูลพื้นที่จอดรถ"
                width={520}
              >
                {sidebar}
              </Modal>
            </div>
          </>
        ) : (
          sidebar
        )}
      </div>
      <p className="parking-disclaimer">
        โมเดลอ้างอิงภาพแนวคิด · ไม่ใช่แบบสำรวจหรือผังก่อสร้าง ·
        ตำแหน่งอาคารและช่องจอดต้องยืนยันหน้างาน
      </p>
    </div>
  );
}
