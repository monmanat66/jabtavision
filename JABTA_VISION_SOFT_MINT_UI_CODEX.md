# JabTa Vision — Soft Mint Dashboard UI Specification for Codex

## Objective
Implement the **JabTa Vision** dashboard UI to closely match the **user-provided reference screenshot** (`image(20261119-092122).png`), while adapting its purple/lavender accents into a **Soft Mint + Cream** theme. The screenshot is the primary reference for layout, spacing, hierarchy, cards, navigation, camera grid, charts, and overall soft rounded appearance. **Do not redesign the information architecture.**

> Important: The screenshot itself is predominantly lavender/purple, although the requested theme is Soft Mint. Preserve the screenshot's composition and softness, but use the mint palette below for the primary accents. Do not claim that the screenshot is already mint-colored.

## Instructions to Codex
1. Inspect the existing repository, framework, routing, components, state management, API integrations, and styling conventions before changing anything.
2. Use the screenshot as a visual reference. If the image is not present in the repository, request it from the developer rather than inventing a different layout.
3. Reuse existing components, camera APIs, vehicle analytics, and authentication. Avoid unnecessary framework migrations.
4. Implement responsive desktop/tablet/mobile layouts and accessible interactions.
5. Preserve existing functional routes and real data; use clearly labeled demo/mock data only where integrations do not exist.
6. Do not hardcode RTSP credentials or expose raw RTSP URLs to the browser.

## Visual direction
- Style: soft, friendly, premium SaaS, slightly neumorphic, spacious and rounded.
- Main background: warm off-white with a very subtle mint gradient.
- Cards: creamy white, soft diffuse shadows, thin translucent borders, rounded 22–28 px.
- Sidebar: pale mint/cream, approximately 260–290 px wide on desktop, with subtle bottom wave decoration (CSS/SVG, no heavy illustration dependency).
- Typography: Thai-friendly **LINE Seed Sans TH** or **Prompt**, with sensible system fallbacks. Ensure font licensing and availability.
- Icons: consistent rounded-outline set (e.g. Lucide).
- Avoid neon, harsh dark backgrounds, thick outlines, aggressive glass effects, or excessive gradients.

## Design tokens
```css
:root {
  --app-bg: #F6FBF8;
  --sidebar-bg: #F1FAF5;
  --surface: #FFFEFB;
  --surface-muted: #EAF7F0;
  --primary: #55BFA2;
  --primary-hover: #3DA98B;
  --primary-soft: #DDF5EA;
  --secondary: #93CDBD;
  --text-primary: #203B35;
  --text-secondary: #718B82;
  --border-soft: #E1EFE7;
  --online: #28BF83;
  --warning: #E7B76A;
  --danger: #EB777C;
  --chart-mint: #67CDB3;
  --chart-teal: #48B5B7;
  --chart-peach: #F4B79B;
  --chart-lilac: #B5A7E9;
  --radius-card: 26px;
  --radius-control: 14px;
  --radius-camera: 18px;
  --shadow-card: 0 10px 30px rgba(57, 116, 92, .075);
}
```
Use a clear 8px spacing system; 16–24px card padding; subtle hover/active transitions (150–220ms); respect `prefers-reduced-motion`.

## Screenshot-matched desktop structure

### A. Fixed/sticky left sidebar
- Top logo block: rounded mint camera icon, title **JabTa Vision**, subtitle **AI Vehicle Detection**.
- Navigation in this order, each with an outline icon:
  1. หน้าหลัก (Home)
  2. แสดงภาพสด (Live Monitoring)
  3. กล้อง / NVR (Camera Management)
  4. ตรวจจับรถ (Vehicle Detection)
  5. รายงาน (Reports)
  6. ตั้งค่า (Settings)
- Active navigation item: mint filled pill with white text/icon, rounded ~18px.
- Lower sidebar: subtle decorative waves and a system health tile with online indicator and AI Worker count.
- Mobile: collapsible drawer with accessible open/close behavior.

### B. Top header
- Left: heading **หน้าหลัก**, subtitle **ภาพรวมระบบ JabTa Vision**.
- Right: notification icon with unread dot, help icon, rounded user dropdown **ผู้ดูแลระบบ**.
- All controls must have accessible labels and visible keyboard focus states.

### C. Four summary KPI cards (single row on wide screens)
1. **รถที่ตรวจจับวันนี้** — large number, trend chip vs yesterday, car icon.
2. **กล้องออนไลน์** — connected / total, online chip, camera icon.
3. **AI Worker** — running / total, healthy status, chip icon.
4. **อัตราการใช้งานระบบ** — percentage and mint progress bar, server icon.
- Each card uses a softly tinted icon tile, rounded corners, and clear hierarchy.
- KPI values must be sourced from existing APIs when available; demo values such as 1,248, 6/6, 2/2, and 34% are **placeholder examples only**, not live measurements.

### D. Main content (approximately 60–65% left / 35–40% right)
**Left: Live Camera card**
- Header: camera icon, **แสดงภาพสด**, and **ดูทั้งหมด** link.
- 2 × 2 camera preview grid on desktop, 1 column on narrow viewports.
- Each tile: video/image preview, top-left green online dot + camera name, top-right coral **LIVE** badge.
- If AI detection overlays exist, draw green vehicle bounding boxes on the preview without changing aspect ratio or coordinates.
- Offline/loading/error states must be clearly visible; never fake a LIVE state for disconnected streams.
- Camera previews should preserve a consistent aspect ratio (prefer 16:9 or match available streams), with object-fit behavior and no stretching.

**Right top: Daily vehicle trend**
- Heading: **สรุปการตรวจจับรถ (วันนี้)**.
- Soft mint line/area chart with time labels (00:00–20:00 or actual series timestamps), light grid lines, rounded tooltip, accessible summary.

**Right bottom: Vehicle categories**
- Heading: **ประเภทรถ**.
- Donut chart with center total, alongside a legend for รถยนต์, รถบรรทุก, รถโดยสาร, อื่น ๆ.
- Use mint/teal/peach/lilac palette; percentages and counts must be computed from the same dataset.

## Camera/NVR connection flow (retain existing requirements)
- Brand picker: Hikvision, HiLook, Dahua, IMOU, Uniview, Reolink, TVT, XM/XMEye, Other / Custom.
- For supported brands, allow **Form** or **RTSP URL** mode.
- For **Other / Custom**, show **RTSP URL only**; hide form generator.
- Form fields: camera name, host/IP, RTSP port, username, password, channel, Main/Sub Stream, optional path override.
- Templates vary by device model/firmware; do not assume every camera supports substream or that all substreams end in `02`.
- Provide test connection, stream metadata, preview, safe save, and masked credentials when backend supports them.
- Keep the Camera/NVR setup screens visually consistent with Soft Mint design tokens.

## Responsive behavior
- ≥1440px: full sidebar, 4 KPIs, main split view, 2×2 camera tiles.
- 1024–1439px: sidebar + responsive KPI 2×2 or 4-across depending on width; right analytics may stack below cameras.
- 768–1023px: collapsible sidebar, KPI 2×2, content stacks.
- <768px: single-column KPIs, single-column camera previews, charts stacked; no horizontal overflow.
- All touch targets approximately 44×44px minimum.

## States & behavior
- Loading: soft skeletons in cards and camera tiles.
- Empty: friendly neutral illustration/icon and action to add a camera.
- Offline: clear status, retry action, no misleading green dot or LIVE badge.
- Error: concise message and recoverable retry.
- Success: understated mint toast, not intrusive modal.
- Charts: empty state and tooltip support; avoid inventing analytics data.
- Use semantic HTML, good contrast (especially text on mint backgrounds), keyboard navigation, and responsive font sizing.

## Implementation checklist
- [ ] Screenshot-matched sidebar, header, KPI row, 2×2 camera section, trend chart, donut chart.
- [ ] Soft Mint + Cream tokens consistently applied.
- [ ] Responsive layouts and mobile navigation.
- [ ] Existing route/navigation links work.
- [ ] Camera states and overlays work with existing backend data.
- [ ] Real APIs preserved; placeholders clearly isolated.
- [ ] Accessible labels, contrast, focus, and reduced motion.
- [ ] No RTSP passwords or authenticated RTSP URLs in client logs/HTML.
- [ ] Lint/typecheck/tests/build run and results summarized.
- [ ] Screenshot comparison at desktop and mobile widths; fix visible spacing/layout mismatches.

## Definition of done
The implemented dashboard looks recognizably like the provided reference image in **structure, density, rounding, navigation, cards, and chart placement**, but uses a **soft mint-and-cream color system**. The existing app remains functional, the UI adapts to smaller screens, and camera/security behavior is not regressed.

## Copy/paste Codex command
```text
Read JabTa_VISION_SOFT_MINT_UI_CODEX.md and inspect the attached reference screenshot image(20261119-092122).png. Implement the dashboard to match the screenshot's layout closely, using the Soft Mint + Cream palette defined in the specification. Inspect the existing project first, preserve functional APIs/routes, implement responsive and accessible components, and run build/tests. Report changed files and remaining integration gaps.
```
