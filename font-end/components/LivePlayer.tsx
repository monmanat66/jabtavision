"use client";
import { useEffect, useRef, useState } from "react";
import Hls from "hls.js";
import { requestJson, errorMessage, REQUEST_CANCELLED } from "@/lib/client-api";
import { LoaderCircle, Video, RefreshCw } from "./Icons";
export default function LivePlayer({ cameraId }: { cameraId: string }) {
  const video = useRef<HTMLVideoElement>(null),
    [source, setSource] = useState(""),
    [error, setError] = useState(""),
    [version, setVersion] = useState(0),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const start = Date.now();
    setError("");
    setSource("");
    setPlaying(false);
    async function poll() {
      try {
        const response = await requestJson(
          `/api/stream?id=${encodeURIComponent(cameraId)}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted || response === REQUEST_CANCELLED) return;
        const result = response as {
          ready: boolean;
          playlist: string;
          error?: string;
        };
        if (result.ready && result.playlist) {
          setSource(result.playlist);
          timer = setTimeout(poll, 30000);
          return;
        }
        if (Date.now() - start > 40000)
          throw Error("กล้องยังไม่พร้อมแสดงภาพ กรุณาตรวจสอบการเชื่อมต่อของกล้อง");
        timer = setTimeout(poll, 2000);
      } catch (e) {
        if (!controller.signal.aborted) setError(errorMessage(e));
      }
    }
    timer = setTimeout(() => {
      void poll();
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cameraId, version]);
  useEffect(() => {
    const element = video.current;
    if (!source || !element) return;
    let hls: Hls | undefined;
    if (element.canPlayType("application/vnd.apple.mpegurl"))
      element.src = source;
    else if (Hls.isSupported()) {
      hls = new Hls({ maxBufferLength: 15 });
      hls.loadSource(source);
      hls.attachMedia(element);
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (data.fatal) setError("เล่นภาพจากกล้องไม่ได้ กรุณาลองเชื่อมต่ออีกครั้ง");
      });
    } else setError("เบราว์เซอร์นี้ไม่รองรับวิดีโอ กรุณาใช้ Chrome, Edge หรือ Safari");
    return () => {
      hls?.destroy();
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [source]);
  return (
    <div>
      <div className="video-container">
        <video
          ref={video}
          controls
          autoPlay
          muted
          playsInline
          onPlaying={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setError("โหลดภาพจากกล้องไม่ได้")}
          aria-label="ภาพสดจากกล้อง"
        />
        {playing && !error && <span className="stream-live-badge">LIVE</span>}
        {!playing && !error && (
          <div className="video-overlay">
            <LoaderCircle className="spin" size={28} />
            <p>กำลังเชื่อมต่อกล้อง…</p>
            <small>การเริ่มสตรีมอาจใช้เวลาสักครู่</small>
          </div>
        )}
        {error && (
          <div className="video-overlay">
            <Video size={30} />
            <p role="alert">{error}</p>
            <button
              className="button button-white"
              onClick={() => setVersion((v) => v + 1)}
            >
              <RefreshCw size={15} />
              เชื่อมต่ออีกครั้ง
            </button>
          </div>
        )}
      </div>
      <p className="footnote">ภาพถ่ายทอดสดอาจช้ากว่าเวลาจริงเล็กน้อย · ปิดเสียงเริ่มต้น</p>
    </div>
  );
}
