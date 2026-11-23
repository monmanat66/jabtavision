# Codex Implementation Brief — Meechok Plaza 3D Parking Digital Twin

> **คำสั่ง:** อ่านเอกสารนี้ทั้งหมดก่อนเริ่มงาน จากนั้นตรวจสอบ repository ที่เปิดอยู่และลงมือพัฒนาในโปรเจกต์จริง โดยใช้ภาพอ้างอิง `references/meechok-parking-reference.png` (หากยังไม่มีไฟล์ ให้แจ้งผู้ใช้ให้นำภาพแนบไปวางก่อน) และผังจอดรถต้นฉบับเมื่อมีให้ใช้ ห้ามนำภาพ 2D ไปวางเป็น texture เพียงอย่างเดียวแล้วเรียกว่า 3D

## 1. เป้าหมาย
สร้าง **interactive, real-time-ready 3D site model** ของมีโชคพลาซ่า เชียงใหม่ สำหรับฝังในเว็บไซต์ที่มีอยู่ รองรับหมุน/ซูม/แพน เลือกโซนจอดรถ ดูอาคาร P5 แยกชั้น และเตรียมพิกัดกล้อง CCTV ในอนาคต **ต้องใช้ mood & tone, typography, color tokens, border radius, shadows และ dark/light mode ตามเว็บไซต์ปัจจุบัน** ไม่สร้างธีมใหม่เอง

## 2. ขั้นตอนแรก: ตรวจสอบ repository ก่อนแก้ไข
1. ตรวจสอบ framework, routing, package manager, TypeScript, component library, state management, CSS/Tailwind/theme tokens, responsive breakpoints, dark mode, testing, lint และ build scripts
2. อ่าน README, package.json, config, theme files และหน้าที่เหมาะสมสำหรับวาง 3D Viewer
3. สรุปแผนสั้น ๆ ว่าจะ reuse อะไรบ้าง แล้วลงมือ implement; **ไม่ rewrite ทั้งเว็บไซต์**
4. หากเว็บเป็น React ให้ใช้ Three.js + React Three Fiber + @react-three/drei; ถ้าไม่ใช่ React ให้เลือก Three.js native หรือสร้าง isolated React island ตามโครงสร้างเดิมโดยอธิบายเหตุผล
5. ตรวจสอบการใช้ภาพอ้างอิงและสิทธิ์ก่อนนำขึ้น production; ไม่ใช้ Google Maps screenshot เป็น texture ที่เผยแพร่โดยไม่ตรวจข้อกำหนด

## 3. ข้อมูลจากผังที่ยืนยันสำหรับโมเดลรถยนต์
| Zone | Description | Car spaces | Color identifier |
|---|---|---:|---|
| P1 | QUICK PARK | 51 | orange |
| P2 | 7-11 – ลำแม่ยอ (ชื่อย่อยต้องยืนยัน) | 54 | green |
| P3 | หลังริมปิง | 62 | red |
| P4 | ธ.ออมสิน – Digital Photo | 104 | purple |
| P5 | อาคารจอดรถ 6 ชั้น | 480 | blue |
| **TOTAL** | | **751** | |

P5 floors: floor 1 = 48, floor 2 = 87, floor 3 = 84, floor 4 = 87, floor 5 = 87, floor 6 = 87 (รวม 480)

ข้อมูลรถจักรยานยนต์: 321 ช่อง — **เก็บเป็น separate data category เท่านั้น**; ห้ามนำมาบวกกับ 751 ช่องของรถยนต์ ห้ามสร้างช่องมอเตอร์ไซค์บนโมเดลใน MVP เว้นแต่มีคำสั่งใหม่

> จำนวนข้างต้นเป็น **capacity metadata** ไม่ใช่จำนวนรถที่จอดอยู่จริง ห้ามแสดงเป็น real-time occupancy โดยไม่มี API จริง

## 4. การวางตำแหน่งตามภาพอ้างอิง
ภาพอ้างอิงเป็น **concept art** ไม่ใช่ CAD, survey, GIS หรือแบบก่อสร้างที่วัดระยะได้ จึงต้องสร้างเป็น **approximate visual model** และทำให้ปรับตำแหน่งภายหลังได้
- มุมกล้องเริ่มต้น: isometric / bird's-eye เห็นทั้งพื้นที่
- ถนนหลักโค้งเลียบด้านหน้าห้าง (ด้านล่างภาพ); ถนนอีกแนวอยู่ด้านขวา
- อาคารศูนย์การค้าหลักอยู่กึ่งกลาง มีอาคารร้านค้ายาวด้านหลัง
- P5: อาคารจอดรถหลายชั้นด้านบนซ้ายของภาพ **ต้องมีอยู่จริงใน scene และมองเห็นชัดเจน**; ไม่ให้ถูกซ่อนโดยอาคารหลัก
- P3: ลานจอดฝั่งซ้าย ใต้ P5
- P2: แถบลานจอดยาวด้านบน/หลังอาคารหลัก
- P1: ลานจอดด้านขวากลาง
- P4: แถบลานจอดโค้งยาวด้านหน้าห้างและด้านขวา
- อาคาร/ถนน/ทางเดิน/แนวต้นไม้/ช่องจอดให้มี geometry 3D จริง (primitive, instancing, procedural geometry หรือ imported GLB)
- **ไม่ใส่โลโก้ Meechok Plaza หรือโลโก้แบรนด์ใดบนอาคารหรือหัวเว็บ** เว้นแต่เว็บเดิมมีโลโก้ที่ผู้ใช้อนุญาตให้ใช้; label เป็น plain text ได้
- ขอบเขตและจำนวนช่องในภาพเป็น reference เท่านั้น; อย่าอ้างว่าตำแหน่งแต่ละช่องตรงกับของจริง

## 5. Visual design: inherit existing website theme
- ใช้ CSS variables / design tokens จากเว็บไซต์ เช่น `--background`, `--foreground`, `--primary`, `--muted`, `--border`, `--radius` หรือ mapping จาก token ที่มีจริง
- UI overlay, panel, tooltip, legend, loading, buttons ต้องใช้ component library เดิม
- แยก **zone semantic colors** (P1 orange / P2 green / P3 red / P4 purple / P5 blue) ออกจาก **theme colors**; ปรับ saturation/contrast ตาม dark/light theme
- Lighting, ground, road, buildings, emissive outlines เปลี่ยนโทนตาม theme; ใช้ neutral material ที่อ่านง่าย
- ไม่ hardcode brand gradients, giant marketing banner, decorative dashboard cards หรือ watermark จากภาพตัวอย่าง
- ใส่ labels แบบ HTML overlay ที่ปรับ scale ได้และไม่ทับกันเกินไป; มี toggle ซ่อน labels
- รองรับ prefers-reduced-motion, keyboard focus, contrast, aria labels

## 6. ฟีเจอร์ MVP ที่ต้องทำจริง
1. `Parking3DViewer` เต็มพื้นที่ container พร้อม OrbitControls (orbit, zoom, pan, reset view, fit to scene)
2. Render ถนน อาคารร้านค้า อาคารหลัก P5 หกชั้น ต้นไม้ และลานจอด 5 โซนด้วย geometry
3. Hover/click zone เพื่อ highlight และเปิด side panel: ชื่อโซน, capacity, ชั้น (ถ้าเป็น P5), สถานะข้อมูล
4. P5 floor selector: All / 1 / 2 / 3 / 4 / 5 / 6 พร้อม hide/show floor และ exploded view optional; floor counts ต้องตรงกับตาราง
5. Zone toggles, show/hide cars, show/hide zone outlines, reset camera
6. Responsive layout: desktop side panel; mobile bottom sheet หรือ compact drawer ตาม UI เดิม
7. Loading skeleton, WebGL unsupported fallback, error boundary, proper cleanup/dispose
8. ใช้ข้อมูล mock เฉพาะที่ติดป้าย **DEMO** อย่างชัดเจน; ไม่สร้างตัวเลขกล้อง online/offline หรือภาพ live สมมติให้ดูเหมือนจริง

## 7. CCTV-ready (เตรียม interface แต่ไม่แอบสร้างข้อมูลจริง)
สร้าง data model และ UI marker รองรับ:
```ts
type CameraMarker = {
  id: string;
  name: string;
  zoneId: 'P1'|'P2'|'P3'|'P4'|'P5';
  floor?: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  fovDegrees?: number;
  status?: 'online'|'offline'|'unknown';
  streamId?: string;
};

type ParkingZone = {
  id: 'P1'|'P2'|'P3'|'P4'|'P5';
  label: string;
  capacity: number;
  polygon?: [number, number][];
  floorCapacities?: Record<number, number>;
};
```
- แยก `cameraMarkers` เป็น config/DB-driven; ไม่ hardcode กล้องสมมติเป็นของจริง
- เมื่อคลิก marker ให้เรียก callback `onCameraSelect(camera)`; integration ภาพสดทำภายหลังผ่าน backend MediaMTX/WebRTC/HLS (browser ไม่เปิด RTSP โดยตรง)
- รองรับ `onZoneSelect`, `onParkingSpaceSelect` และ event update ในอนาคต
- ถ้าไม่มี camera data ให้แสดง empty state ไม่แสดงกล้องปลอม

## 8. โครงสร้างโค้ด (ปรับให้ตรงกับ repo)
```text
src/features/parking-3d/
  components/
    Parking3DViewer.tsx
    ParkingScene.tsx
    Buildings.tsx
    ParkingGarageP5.tsx
    ParkingZones.tsx
    Roads.tsx
    ZoneLabels.tsx
    ParkingControls.tsx
    ZoneDetailsPanel.tsx
    CameraMarkers.tsx
  data/
    parkingZones.ts
    siteLayout.ts
  hooks/
    useSceneTheme.ts
  types.ts
  index.ts
```
ถ้าโครงสร้างโปรเจกต์เดิมต่างออกไป ให้ยึด conventions เดิมเป็นหลัก

## 9. Performance
- ใช้ InstancedMesh สำหรับรถ ต้นไม้ เสาไฟ และช่องจอดซ้ำ ๆ
- Geometry/material reuse, frustum culling, demand rendering เมื่อเหมาะสม, limit DPR บน mobile
- จำกัด shadows, draw calls และ texture sizes; lazy-load 3D viewer
- ป้องกัน memory leak และทดสอบเมื่อเปลี่ยน route/theme ซ้ำ ๆ
- ตั้งเป้าให้โต้ตอบลื่นบน desktop ทั่วไป; วัด FPS/โหลดจริง ไม่กล่าวอ้างผลก่อนทดสอบ

## 10. Data accuracy & editable layout
- แยกข้อมูล geometry coordinates จาก UI components ทั้งหมด
- ให้ปรับ `siteLayout.ts` เพื่อขยับ/หมุน/ปรับขนาดอาคาร ถนน และ polygon โซนได้โดยไม่แก้ renderer
- ค่าพิกัดเป็น local scene units ชั่วคราว ไม่ใช่ lat/lon หรือเมตรจริง
- เพิ่มเอกสาร `docs/parking-3d-layout-assumptions.md` อธิบายส่วนที่ตีความจากภาพและข้อมูลที่ต้องวัดภาคสนาม
- ถ้ามีผัง 2D เพิ่มเติม ให้ใช้สำหรับยืนยันความสัมพันธ์ของโซน; ถ้าขัดกับภาพ concept ให้ flag ไว้ไม่เดา

## 11. Acceptance criteria
- [ ] `npm/pnpm/yarn build` และ lint/typecheck/test ที่มีอยู่ผ่าน
- [ ] เว็บเดิมยังทำงานและหน้าตาไม่ถูกเปลี่ยนโดยไม่จำเป็น
- [ ] โมเดลเป็น 3D geometry ที่ orbit/zoom ได้จริง ไม่ใช่ภาพพื้นหลัง
- [ ] มี P1–P5 ถูกตำแหน่งเชิงสัมพันธ์ตาม reference
- [ ] **P5 เป็นอาคารจอดรถ 6 ชั้นที่เห็นชัด** และเลือกดูแต่ละชั้นได้
- [ ] ยอดรถยนต์ 51+54+62+104+480 = 751; P5 floors = 480
- [ ] รถจักรยานยนต์ 321 แยกจากรถยนต์และไม่ปะปนกับ occupancy
- [ ] ไม่มีโลโก้ Meechok Plaza ที่สร้างใหม่บนโมเดล
- [ ] UI และ scene เปลี่ยน mood & tone ตาม theme จริงของเว็บไซต์
- [ ] ไม่มีการอ้างว่าข้อมูล CCTV/occupancy เป็น live หากยังไม่ได้เชื่อม API
- [ ] มี README วิธีเปิดหน้า 3D, ปรับ layout, เพิ่มกล้อง และจุดเชื่อม API

## 12. Deliverables และการรายงานผล
ลงมือแก้โค้ดใน repository ให้เรียบร้อย ไม่หยุดแค่เสนอแผน จากนั้นรายงาน:
1. ไฟล์ที่สร้าง/แก้
2. URL/route สำหรับดูหน้า 3D
3. วิธี run/build
4. ผล lint/typecheck/build/test
5. สิ่งที่ยังเป็น approximate จากภาพและข้อมูลจริงที่ต้องการเพิ่ม

**เริ่มจาก MVP ที่ดูเป็นพื้นที่จริงและ P5 ชัดเจนก่อน** แล้วค่อยเพิ่มรายละเอียดอาคาร/ช่องจอด; อย่าทำ mock dashboard ที่ดูสวยแต่ใช้งาน 3D ไม่ได้
