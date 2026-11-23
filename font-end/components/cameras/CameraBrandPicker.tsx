"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import { rtspBrands, type BrandId } from "@/lib/rtsp";
const logos: Partial<Record<BrandId, string>> = {
  hikvision: "/brands/hikvision.svg",
  hilook: "/brands/hilook.svg",
  dahua: "/brands/dahua.png",
  imou: "/brands/imou.png",
  uniview: "/brands/uniview.svg",
  reolink: "/brands/reolink.svg",
  tvt: "/brands/tvt.png",
  xm: "/brands/xm.png",
};
function BrandLogo({ brand }: { brand: BrandId }) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={`camera-brand-logo ${["reolink", "xm", "imou"].includes(brand) ? "brand-logo-dark" : ""}`}
      aria-hidden="true"
    >
      {logos[brand] && !failed ? (
        <img src={logos[brand]} alt="" onError={() => setFailed(true)} />
      ) : brand === "other" ? (
        <SlidersHorizontal size={28} />
      ) : (
        <span className="camera-brand-fallback">{rtspBrands[brand].label}</span>
      )}
    </span>
  );
}
export default function CameraBrandPicker({
  brand,
  chosen,
  onSelect,
  children,
}: {
  brand: BrandId;
  chosen: boolean;
  onSelect: (brand: BrandId) => void;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(!chosen);
  const id = useId();
  const changeButton = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    if (expanded)
      grid.current
        ?.querySelector<HTMLButtonElement>(`[data-brand="${brand}"]`)
        ?.focus();
    else changeButton.current?.focus();
  }, [expanded, brand]);
  function toggle() {
    moved.current = true;
    setExpanded((v) => !v);
  }
  return (
    <>
      <div className="camera-brand-picker">
        <div className="camera-brand-heading">
          <span id={`${id}-label`}>แบรนด์กล้อง / NVR</span>
          {chosen && expanded && (
            <button type="button" className="text-button" onClick={toggle}>
              ใช้ยี่ห้อเดิม
            </button>
          )}
        </div>
        {expanded ? (
          <div
            ref={grid}
            id={id}
            className="camera-brand-grid"
            role="group"
            aria-labelledby={`${id}-label`}
          >
            {(Object.keys(rtspBrands) as BrandId[]).map((key) => (
              <button
                key={key}
                data-brand={key}
                type="button"
                className={`camera-brand-option ${chosen && key === brand ? "is-selected" : ""}`}
                aria-label={`เลือกยี่ห้อ ${rtspBrands[key].label}`}
                aria-pressed={chosen && key === brand}
                onClick={() => {
                  moved.current = true;
                  onSelect(key);
                  setExpanded(false);
                }}
              >
                <BrandLogo brand={key} />
                <span>{rtspBrands[key].label}</span>
                {chosen && key === brand && (
                  <Check size={16} className="camera-brand-check" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <div
            className="camera-brand-selected"
            role="group"
            aria-labelledby={`${id}-label`}
          >
            <div>
              <BrandLogo brand={brand} />
              <span>
                <strong>{rtspBrands[brand].label}</strong>
                <small>
                  <Check size={12} />
                  ยี่ห้อที่เลือก
                </small>
              </span>
            </div>
            <button
              ref={changeButton}
              type="button"
              className="button"
              aria-expanded={expanded}
              onClick={toggle}
            >
              เปลี่ยนยี่ห้อ <ChevronDown size={15} />
            </button>
          </div>
        )}
        {expanded && <p className="footnote">เลือกยี่ห้อเพื่อแสดงการตั้งค่าการเชื่อมต่อ</p>}
      </div>
      {!expanded && children}
    </>
  );
}
