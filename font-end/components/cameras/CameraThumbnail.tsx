"use client";
import { useEffect, useRef, useState } from "react";
import { REQUEST_CANCELLED } from "@/lib/client-api";
import { cameraThumbnail } from "@/lib/camera-thumbnails";
import { Camera, LoaderCircle, RefreshCw } from "../Icons";

export default function CameraThumbnail({
  id,
  name,
  enabled,
}: {
  id: string;
  name: string;
  enabled: boolean;
}) {
  const [src, setSrc] = useState(""),
    [loading, setLoading] = useState(enabled),
    [error, setError] = useState(false),
    [version, setVersion] = useState(0);
  const url = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>,
      busy = false;
    async function load(force = false) {
      if (controller.signal.aborted || busy) return;
      if (document.visibilityState === "hidden") {
        timer = setTimeout(() => void load(), 60000);
        return;
      }
      busy = true;
      setLoading(true);
      try {
        const blob = await cameraThumbnail(id, controller.signal, force);
        if (controller.signal.aborted || blob === REQUEST_CANCELLED) return;
        const next = URL.createObjectURL(blob),
          previous = url.current;
        url.current = next;
        setSrc(next);
        setError(false);
        if (previous) URL.revokeObjectURL(previous);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        busy = false;
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = setTimeout(() => void load(), 60000);
        }
      }
    }
    if (enabled)
      timer = setTimeout(() => {
        void load(version > 0);
      }, 0);
    else {
      setLoading(false);
      setError(false);
      setSrc("");
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
      if (url.current) {
        URL.revokeObjectURL(url.current);
        url.current = "";
      }
    };
  }, [id, enabled, version]);
  return (
    <>
      {src ? (
        <>
          <img
            className="camera-preview-image"
            src={src}
            alt={`พรีวิว ${name}`}
            onError={() => {
              setSrc("");
              setError(true);
            }}
          />
          <div className="camera-preview-shade" />
        </>
      ) : (
        <>
          <div className="camera-grid-pattern" />
          <Camera size={38} strokeWidth={1.2} />
        </>
      )}
      {enabled && (
        <span className="camera-thumb-state" aria-live="polite">
          {loading ? (
            <>
              <LoaderCircle className="spin" size={11} />
              กำลังโหลดภาพ
            </>
          ) : error ? (
            <>
              <span>{src ? "ภาพก่อนหน้า" : "โหลดภาพไม่ได้"}</span>
              <button
                type="button"
                aria-label={`ลองโหลดพรีวิว ${name} อีกครั้ง`}
                onClick={() => setVersion((v) => v + 1)}
              >
                <RefreshCw size={11} />
                ลองใหม่
              </button>
            </>
          ) : src ? (
            "ภาพพรีวิว · อัปเดตทุก 1 นาที"
          ) : null}
        </span>
      )}
    </>
  );
}
