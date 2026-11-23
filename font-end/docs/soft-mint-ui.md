# Soft Mint dashboard implementation

Implemented from `JABTA_VISION_SOFT_MINT_UI_CODEX.md` and the reference screenshot attached in the conversation. The reference is lavender; the implementation uses mint and cream.

## Components and behavior

- `AppShell.tsx`: 280px sidebar (260px at intermediate desktop widths), six primary navigation entries in reference order, existing detection routes retained below. Tablet/mobile drawer uses Escape and focus restoration. Header help, notification information, settings and user context are functional, without inventing user privileges or unread notifications.
- `SoftMintHome.tsx`: vehicle-only summary request through the existing API, four KPI cards, four enabled camera previews in a 2×2 grid, charts on the right. Camera filtering and the default today period remain available. Occupancy, event tables and exports remain below the main composition.
- `Charts.tsx`: mint area/line trend with monotone interpolation between actual samples, keyboard/touch tooltip and category donut from the same vehicle dataset. Aggregate events remain separate from the vehicle KPIs.
- `globals.css`: supplied design tokens, cream surfaces, mint gradient, 26px cards, rounded controls, sidebar wave decoration, responsive layout and night theme. Selected navigation and small secondary text use darker mint tones for readability. Primary actions use dark text on mint.
- `LivePlayer.tsx`: LIVE badge appears only after actual video playback starts, and disappears when paused, buffering or errored. Thumbnail images remain explicitly labeled as periodically updated previews.
- Camera configuration retains the four-step wizard, vendor-specific URLs, explicit Main/Sub selection, masked previews and existing save API. No schema or production configuration changes.

## Data integration limits

The current API supplies events, camera configuration and occupancy. It does not supply AI Worker health/count, CPU/system utilization, yesterday comparison, user identity/roles, notifications or detection box coordinates. Those values are not simulated. Missing telemetry is shown as unavailable; camera `enabled` is never treated as evidence of being online. Unknown camera statuses are identified explicitly. No artificial detection boxes or LIVE thumbnail states are drawn.

Additional camera streams are accessible through “ดูทั้งหมด” and camera management. Existing authenticated RTSP values are still resolved on the server. Snapshot requests and HLS use the saved URL exactly; credentials do not appear in new page links or logs.

## Typography

Prompt 400/500/600/700 is served locally from `public/fonts/prompt`, with `font-display: swap` and system fallbacks. This avoids requiring Google Fonts access on viewer machines. [Upstream SIL Open Font License](https://github.com/google/fonts/blob/main/ofl/prompt/OFL.txt) is included alongside the font files.

## Verification

- `npm run typecheck`
- `npm test`: full suite passed (72 tests at implementation verification).
- `npm run build`
- Desktop 1672px, tablet 900px, mobile 390px and night screenshots inspected; no page horizontal overflow.
- Real running API check: four camera preview images loaded, no browser page errors. Read-only check; no camera/database settings were saved.
- Actual dashboard screenshot: `artifacts/soft-mint-home-live.png`.
- Visual fixture tests are isolated in Playwright and never used as application data.

There is no lint script configured in package.json; TypeScript, browser tests and the production build are the available project checks.

## Glassy refresh

The subsequent Glassy Dashboard request is implemented in `app/glassy.css`, imported after the base stylesheet. It adds brighter mint accents, translucent surfaces, diffuse highlights, and backdrop blur. Day/night themes, opaque browser fallback, reduced-transparency preference, mobile blur limits, and clean print backgrounds are included. The layout, camera picker and data APIs stay the same. TypeScript, 11 focused browser tests, and the production build passed.

## Vehicle KPI update

The home KPIs now show daily average, inbound vehicles, outbound vehicles, and current occupancy. The average selector defaults to 7 days and supports 3 days, 7 days, one calendar month, or one calendar year, using completed Bangkok dates through yesterday and including zero-event days. The selected camera applies to the average; report date/direction filters do not change its independent lookback window. Historical averages refresh every five minutes or with the dashboard refresh button.

Inbound/outbound and bar chart use the selected report interval and filters. Occupancy shares the existing OccupancyPanel response, including its baseline, camera boundary, reversals and review flags, rather than making a duplicate API call or subtracting filtered-day totals. Missing/invalid balances remain unavailable.

Truck and pickup labels (including common Thai spellings) combine into “รถบรรทุก / กระบะ” for vehicle category charts, preserving total/in/out counts and recomputing percentages. This is presentation grouping only; source events and database records are unchanged. Category colors are brighter and distinct.

## Occupancy midnight reset

Occupancy settings now support `reset_daily`. When enabled, the backend calculates zero + IN − OUT from 00:00 Asia/Bangkok inclusive, independent of report filters. It computes the correct day on each request, so no midnight scheduler or history deletion is needed. The response includes the effective period start, zero baseline, and next reset timestamp. Manual calibration and cumulative mode remain available by disabling the option.

Daily net balance does not include overnight parked vehicles and does not remove false detections outside the site. Boundary camera selection and per-camera reversal settings are preserved. The option was enabled on the current installation through the existing API, with the earlier settings backed up locally. Backend tests cover exact midnight inclusion, next-day rollover, retained event history and backwards compatibility (26 passed); 6 related browser tests and build passed.
