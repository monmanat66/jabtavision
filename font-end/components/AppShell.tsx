"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCapabilities } from "@/lib/capabilities";
import { ErrorNotice, LoadingState } from "./ui/Feedback";
import ThemeToggle from "./ThemeToggle";
import PageMascot from "./PageMascot";
import Modal from "./ui/Modal";
import RtspNotificationList, {
  useRtspNotifications,
} from "./RtspNotifications";
import {
  Bell,
  CircleHelp,
  ChevronDown,
  Settings,
  UserRound,
  Home,
  Car,
  Activity,
  Box,
  ChartNoAxesCombined,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { NAV_ITEMS } from "@/lib/domains";
import {
  domainIcons,
  Camera,
  Download,
  Menu,
  X,
  ShieldCheck,
  Video,
  ChevronRight,
} from "./Icons";
export default function AppShell({ children }: { children: React.ReactNode }) {
  const capabilities = useCapabilities();
  const auth = useAuth();
  const rtspFeed = useRtspNotifications(
    !!auth.user && auth.can("cameras.manage"),
  );
  const path = usePathname(),
    [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<
    "help" | "notifications" | "settings" | null
  >(null);
  const [authError, setAuthError] = useState("");
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", key);
    const timer = requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".sidebar .brand")?.focus(),
    );
    return () => {
      document.removeEventListener("keydown", key);
      cancelAnimationFrame(timer);
      menuButton.current?.focus();
    };
  }, [open]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const close = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);
  const active =
    NAV_ITEMS.find((d) => d.href === path)?.nav ||
    (path === "/compare"
      ? "เปรียบเทียบกราฟ"
      : path === "/parking-3d"
        ? "โมเดล 3 มิติ"
        : path === "/cameras"
          ? "จัดการกล้อง"
          : path === "/users"
            ? "ผู้ใช้และสิทธิ์"
            : path === "/export"
              ? "ส่งออกรายงาน"
              : "แดชบอร์ด");
  if (path === "/login" || path === "/change-password") return <>{children}</>;
  if (auth.loading || !auth.user)
    return <LoadingState label="กำลังตรวจสอบการเข้าสู่ระบบ…" />;
  const denied =
    (path === "/users" && !auth.can("users.manage")) ||
    (path === "/cameras" && !auth.can("cameras.manage")) ||
    (path === "/export" && !auth.can("reports.export"));
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        ข้ามไปยังเนื้อหา
      </a>
      {open && (
        <button
          className="sidebar-backdrop"
          onClick={() => setOpen(false)}
          aria-label="ปิดเมนู"
        />
      )}
      <aside className={`sidebar ${open ? "is-open" : ""}`} aria-label="เมนูหลัก">
        <Link href="/summary" className="brand">
          <span className="brand-mark brand-mascot">
            <PageMascot />
          </span>
          <span>
            JabTa Vision
            <small>AI Vehicle Detection</small>
          </span>
        </Link>
        <button
          className="icon-button mobile-close"
          aria-label="ปิดเมนู"
          onClick={() => setOpen(false)}
        >
          <X size={20} />
        </button>
        <nav aria-label="การนำทาง">
          <Link
            href="/summary"
            aria-label="ภาพรวม"
            aria-current={path === "/summary" ? "page" : undefined}
            className={`side-link ${path === "/summary" ? "active" : ""}`}
          >
            <Home size={23} />
            หน้าหลัก
          </Link>
          <Link
            href="/summary#live-cameras"
            onClick={() => setOpen(false)}
            className="side-link"
          >
            <Video size={23} />
            แสดงภาพสด
          </Link>
          <Link
            href="/parking-3d"
            aria-label="โมเดล 3 มิติ"
            aria-current={path === "/parking-3d" ? "page" : undefined}
            className={`side-link ${path === "/parking-3d" ? "active" : ""}`}
          >
            <Box size={23} />
            โมเดล 3 มิติ
          </Link>
          <Link
            href="/compare"
            aria-label="เปรียบเทียบกราฟ"
            aria-current={path === "/compare" ? "page" : undefined}
            className={`side-link ${path === "/compare" ? "active" : ""}`}
          >
            <ChartNoAxesCombined size={23} />
            เปรียบเทียบกราฟ
          </Link>
          {auth.can("cameras.manage") && (
            <Link
              href="/cameras"
              aria-label="จัดการกล้อง"
              aria-current={path === "/cameras" ? "page" : undefined}
              className={`side-link ${path === "/cameras" ? "active" : ""}`}
            >
              <Camera size={23} />
              กล้อง / NVR
            </Link>
          )}
          {capabilities.data?.eventTypes.includes("vehicle_count") && (
            <Link
              href="/"
              aria-label="นับยานพาหนะ"
              aria-current={path === "/" ? "page" : undefined}
              className={`side-link ${path === "/" ? "active" : ""}`}
            >
              <Car size={23} />
              ตรวจจับรถ
            </Link>
          )}
          {auth.can("reports.export") && (
            <Link
              href="/export"
              aria-label="ส่งออกรายงาน"
              aria-current={path === "/export" ? "page" : undefined}
              className={`side-link ${path === "/export" ? "active" : ""}`}
            >
              <Download size={23} />
              รายงาน
            </Link>
          )}
          <button
            className="side-link"
            type="button"
            onClick={() => {
              setOpen(false);
              setPanel("settings");
            }}
          >
            <Settings size={23} />
            ตั้งค่า
          </button>
          {auth.can("users.manage") && (
            <Link
              href="/users"
              className={`side-link ${path === "/users" ? "active" : ""}`}
            >
              <UserRound size={23} />
              ผู้ใช้และสิทธิ์
            </Link>
          )}
          <div className="secondary-nav">
            <p className="nav-heading">การตรวจจับอื่น</p>
            {NAV_ITEMS.filter(
              (d) =>
                !["summary", "vehicle_count"].includes(d.key) &&
                capabilities.data?.eventTypes.includes(d.key),
            ).map((d) => {
              const Icon = domainIcons[d.key];
              return (
                <Link
                  key={d.key}
                  href={d.href}
                  aria-current={path === d.href ? "page" : undefined}
                  className={`side-link ${path === d.href ? "active" : ""}`}
                >
                  <Icon size={18} />
                  {d.nav}
                </Link>
              );
            })}
          </div>
        </nav>
        <div className="sidebar-bottom system-health">
          <Activity size={22} />
          <div>
            <strong>
              {capabilities.error
                ? "เชื่อมต่อบริการข้อมูลไม่ได้"
                : capabilities.data
                  ? "บริการข้อมูลพร้อมใช้งาน"
                  : "กำลังเชื่อมต่อบริการข้อมูล"}
            </strong>
            <small>AI Worker: ยังไม่มีข้อมูลสถานะ</small>
          </div>
        </div>
      </aside>
      <div className="app-body" inert={open}>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              ref={menuButton}
              className="icon-button mobile-menu"
              onClick={() => setOpen(true)}
              aria-label="เปิดเมนู"
              aria-expanded={open}
            >
              <Menu size={21} />
            </button>
            <div className="header-context">
              <strong>{path === "/summary" ? "หน้าหลัก" : active}</strong>
              <span>
                {path === "/summary"
                  ? "ภาพรวมระบบ JabTa Vision"
                  : "JabTa Vision · AI Vehicle Detection"}
              </span>
            </div>
          </div>
          <div className="topbar-right">
            <ThemeToggle />
            {auth.can("cameras.manage") && (
              <button
                className="header-icon"
                type="button"
                aria-label="การแจ้งเตือน"
                onClick={() => setPanel("notifications")}
              >
                <Bell size={24} />
                {!!rtspFeed.data?.activeCount && (
                  <span className="notification-count">
                    {rtspFeed.data.activeCount}
                  </span>
                )}
              </button>
            )}
            <button
              className="header-icon"
              type="button"
              aria-label="วิธีใช้งาน"
              onClick={() => setPanel("help")}
            >
              <CircleHelp size={24} />
            </button>
            <details className="user-menu">
              <summary>
                <span className="user-avatar">
                  <UserRound size={23} />
                </span>
                <span>{auth.user?.name}</span>
                <ChevronDown size={17} />
              </summary>
              <div className="user-popover">
                <strong>{auth.user?.name}</strong>
                <p>{auth.user?.role}</p>
                <p>พื้นที่จัดการระบบกล้อง · เวลาไทย UTC+7</p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setPanel("settings")}
                >
                  ตั้งค่าการแสดงผล
                </button>
                {auth.enabled && (
                  <>
                    <Link href="/change-password" className="text-button">
                      เปลี่ยนรหัสผ่าน
                    </Link>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        void auth
                          .logout()
                          .catch(() =>
                            setAuthError("ออกจากระบบไม่สำเร็จ กรุณาลองอีกครั้ง"),
                          )
                      }
                    >
                      ออกจากระบบ
                    </button>
                  </>
                )}
              </div>
            </details>
          </div>
        </header>
        <main id="main-content" className="main-content">
          {authError && <ErrorNotice message={authError} />}
          {denied ? (
            <ErrorNotice message="คุณไม่มีสิทธิ์เข้าถึงหน้านี้" />
          ) : capabilities.error ? (
            <ErrorNotice
              message={capabilities.error}
              onRetry={capabilities.retry}
            />
          ) : capabilities.data ? (
            children
          ) : (
            <LoadingState />
          )}
        </main>
        <footer className="app-footer">
          <span>© {new Date().getFullYear()} JabtaVision</span>
          <span>Intelligence in every frame.</span>
        </footer>
      </div>
      <Modal
        open={!!panel}
        title={
          panel === "help"
            ? "วิธีใช้งาน"
            : panel === "settings"
              ? "ตั้งค่า"
              : "การแจ้งเตือน"
        }
        onClose={() => setPanel(null)}
      >
        {panel === "help" ? (
          <div className="form-stack">
            <p>
              เลือกช่วงเวลาและกล้องเพื่อดูข้อมูลการตรวจจับ กดภาพกล้องเพื่อเปิดภาพสด
              และส่งออกรายงานจากเมนูรายงาน
            </p>
            <p className="footnote">
              ภาพพรีวิวอัปเดตทุก 1 นาที ป้ายพรีวิวไม่ใช่การยืนยันว่ากล้องกำลังส่งภาพสด
            </p>
            {auth.can("cameras.manage") && (
              <Link
                className="button"
                href="/cameras"
                onClick={() => setPanel(null)}
              >
                ตั้งค่ากล้องและเส้นนับ
              </Link>
            )}
          </div>
        ) : panel === "settings" ? (
          <div className="form-stack">
            <p>เลือกธีมการแสดงผล</p>
            <ThemeToggle />
            {auth.can("cameras.manage") && (
              <Link
                className="button"
                href="/cameras"
                onClick={() => setPanel(null)}
              >
                จัดการกล้องและการประมวลผล
              </Link>
            )}
            {auth.can("occupancy.manage") && (
              <Link
                className="button"
                href="/summary"
                onClick={() => setPanel(null)}
              >
                ตั้งค่ายอดรถคงเหลือที่หน้าหลัก
              </Link>
            )}
          </div>
        ) : (
          <RtspNotificationList
            feed={rtspFeed}
            onClose={() => setPanel(null)}
          />
        )}
      </Modal>
    </div>
  );
}
