# Meechok Plaza: 3D layout assumptions

Route: `/parking-3d`, via **โมเดล 3 มิติ** in the existing authenticated sidebar. Roles retain their existing login and API permissions. This feature does not write to the database or modify occupancy accounting.

The supplied root-level `meechok-parking-reference.png` is used as a concept reference during development. It is not served as a public texture, embedded in the scene, or copied into public assets. The model is genuine procedural geometry built with Three.js, React Three Fiber 9 and Drei, loaded only on the client. Before publishing the reference image separately, confirm its ownership/usage rights. No new building or Meechok brand logos are used.

## Confirmed capacity metadata

Capacity numbers are shared with backend occupancy via `shared/parking-capacity.json`; include this directory when deploying the repository.

P1 QUICK PARK 51; P2 7-11–ลำแม่ยอ 54; P3 หลังริมปิง 62; P4 ธ.ออมสิน–Digital Photo 104; P5 480. Total car capacity: **751**. P5 floors: **48 / 87 / 84 / 87 / 87 / 87**. These are capacities, not present occupancy. The 321 motorcycle spaces are a separate metadata category and are not drawn or added to the car total. The subname of P2 still needs confirmation.

The existing `parking_layout_extracted.md` mentions Big C Hat Yai, conflicting with the Meechok concept/implementation brief. This prototype follows the explicit Meechok brief and does not import those conflicting place names, motorcycle sub-locations, accessibility positions or survey claims into the scene/database. A verified original plan is needed to resolve that conflict.

## Approximate geometry

All coordinates are local scene units, **not metres, GPS, CAD or surveyed dimensions**. They live in `features/parking-3d/data/siteLayout.ts`. Front road curves around the southern edge and turns up the east side. Main building is central, shop buildings are behind/alongside it. P5 is upper-left, P3 below it, P2 behind the main building, P1 right of the main building, and P4 along the front/right perimeter.

There are 751 selectable **conceptual** bay geometries so the floor/zone capacities can be explored; their numbers/coordinates are generated demonstration identifiers, not real stall IDs. They are instanced with trees and optional demonstration cars. Building footprints, floor heights, access aisles, ramps and roof details are visual approximations. Ring details on P5 are roof/ramp cues rather than an engineered navigable ramp. Exploded floors are a visual aid, not actual heights. No traffic simulation, online-camera totals or live occupancy is fabricated. Cars are hidden by default; enabling them displays a persistent DEMO badge.

## Run and edit

From `font-end`: `npm install`, `npm run dev -- --hostname 0.0.0.0`; existing backend/auth configuration is still required. Production checks: `npm run typecheck`, `npm run build`, `npm test -- tests/parking-3d.spec.ts`. No separate lint script exists in this repository. Existing app tokens, Prompt fonts, buttons, panels and day/night selector are reused. Scene theme observes the same `data-theme` attribute. Reduced-motion disables control damping and decorative animation.

Edit `siteLayout` buildings/ground/roads/polygons to change geometry without changing renderers. Update `parkingZones.ts` for verified capacities; adjust the conceptual bay generation and its consistency test at the same time. Floor elevations are centralized in `floorY()`.

## Controls and lifecycle

Mouse drag or one-finger drag orbits; scroll/pinch zooms; right drag/two-finger gestures pan. Focus the canvas and use arrow keys to rotate, +/− to zoom. Toolbar reset restores the initial isometric view; fit frames the site while preserving current direction. Zone/floor buttons and checkboxes work with the keyboard and without WebGL. On screens up to 900px, details open in a compact bottom sheet using the existing accessible Modal (focus return, Escape and backdrop close). P5 supports All/1–6, visible floors only and optional exploded view. Canvas uses demand rendering, DPR capped at 1.5 and no realtime shadows or external textures. Repeated geometry is instanced. Resources are owned/disposed by React Three Fiber; listeners/observers are cleaned up on unmount. HTML labels stay in the application's single React root and are projected from the scene, avoiding nested-root teardown races. WebGL2 failure, context loss and rendering errors show a readable fallback while keeping capacity controls available.

## CCTV and future data integration

`CameraMarker` and `ParkingZone` interfaces are exported from `features/parking-3d`. `cameraMarkers` defaults to an **empty** config array. The page deliberately does not guess coordinates from camera names. To integrate, provide surveyed positions, optional floor/rotation/FOV and actual status through `Parking3DViewer` props or configuration; filter any backend-provided camera list by the signed-in account's scope before rendering. Unknown status stays unknown. Bind `onZoneSelect`, `onParkingSpaceSelect` and `onCameraSelect` to application actions. Incoming props can update markers after events/polling; an update transport is not supplied by this MVP.

The marker callback is the integration point for a future authorized media player. Do not expose RTSP credentials to the browser; use the existing protected backend HLS/snapshot paths or a future MediaMTX/WebRTC gateway. Selecting a marker currently identifies it only, never claims an active live stream. Per-zone occupancy needs a real data source and verified camera/zone mapping. The centre-wide count cannot be distributed to individual bays or floors by assumption.

Needed for production accuracy: verified original site plan, surveyed building/polygon dimensions, actual stall IDs, floor elevations/ramps, verified camera positions/coverage, and an authorized per-zone/per-space occupancy API. This prototype is not a construction, navigation or emergency-evacuation plan.

## Local validation sample

Headless Chromium on the development machine: scene ready in about 1.7 s, 63 draw calls and 48,905 triangles for the default view. A short automated orbit sampled 31 rendered frames in 1,509 ms (~21 FPS including automation overhead). This is a local headless sample, not a hardware/mobile performance guarantee or a 60 FPS claim. Recheck on the actual display devices before production.
