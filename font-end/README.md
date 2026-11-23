# JabtaVision

Next.js App Router + React + TypeScript สำหรับติดตามเหตุการณ์จากกล้อง
สถาปัตยกรรม: Browser → Next.js API gateway → API service → MariaDB

## เริ่มใช้งาน

ต้องมี Node.js 20.9 ขึ้นไป

```sh
npm install
```

คัดลอก `.env.example` เป็น `.env.local` หากยังไม่มีไฟล์ แล้วตั้ง
`DATA_API_BASE_URL` ให้ตรงกับ backend และ `DATA_API_KEY` หากใช้งาน
ห้ามนำรหัสฐานข้อมูลหรือ service key ไปไว้ใน `NEXT_PUBLIC_*`

```sh
npm run dev
```

เปิด http://localhost:3000

```sh
npm run typecheck
npm run build
npm start
```

## ฟังก์ชัน

- ภาพรวม / นับรถ / บุคคล / รุ่น / สี / ทะเบียน: สถิติ กราฟ สัดส่วน
  ตัวกรองกล้อง/เวลา/ทิศทาง ค้นหาและแบ่งหน้าเหตุการณ์ อัปเดตทุก 30 วินาที
- จัดการกล้อง: ค้นหา เพิ่ม แก้ไข ลบพร้อมยืนยัน เปิด/ปิดใช้งาน
  และกำหนดงาน AI พร้อม JSON configuration แยกแต่ละงาน
- ภาพสด: RTSP → FFmpeg → HLS รองรับ Chrome/Edge/Safari
  เซิร์ฟเวอร์ต้องมี `ffmpeg` ใน PATH; เปิดพร้อมกันได้สูงสุด 8 สตรีม
  เมื่อไม่มีการใช้งานจะหยุดสตรีมอัตโนมัติ HLS อยู่ใน `data/hls`
- รายงาน: ตัวกรองประเภท/กล้อง/วันที่/เวลา/ทิศทาง เลือกหัวข้อ
  CSV ข้อมูลดิบ, XLSX แยกชีต, PDF ผ่านหน้าต่างพิมพ์รายงานเต็ม
  (เลือก Save as PDF) พรีวิวจำกัด 6 แถว แต่ไฟล์ใช้ข้อมูลทั้งหมดที่ API ส่งมา
- รองรับมือถือ, keyboard navigation, focus ใน dialog, loading/error/empty state
  และแสดงข้อมูลเก่าพร้อมแจ้งเตือนเมื่อรีเฟรชไม่สำเร็จ

แดชบอร์ดขอรายการล่าสุดสูงสุด 1,000 แถว รายงานขอสูงสุด 100,000 แถว
หาก backend ส่งไม่ครบจำนวนรวม หน้ารายงานจะแจ้งจำนวนจริงที่ส่งออกได้
API ล้มเหลวจะไม่แสดงผลเป็นศูนย์หรืออนุญาตให้ส่งออกรายงานเก่า

## ตรวจสอบ

```sh
npx playwright install chromium --only-shell
npm test
```

ทดสอบเบราว์เซอร์ใช้ mocked API (ดู tests/fixtures.ts) เพื่อทดสอบ UI,
API payload, race condition, offline/retry, CRUD, CSV/XLSX/PDF และมือถือ
รูปทดสอบอยู่ artifacts/; traces เมื่อทดสอบไม่ผ่านอยู่ test-results/
การทดสอบนี้ไม่ใช่การยืนยัน MariaDB หรือกล้องจริง

## การเชื่อมต่อจริง

ดู MARIADB_INTEGRATION.md สำหรับ API contract ที่ต้องมี
backend อยู่ที่ `../back-end` ใช้ FastAPI + PyMySQL เชื่อม `100.118.200.55:3306/vehicle_ai`
ดู [คู่มือ backend](../back-end/README.md) สำหรับการตั้งรหัสผ่าน ตรวจ schema และเริ่ม API
ตั้ง `DATA_API_BASE_URL=http://127.0.0.1:8000/api` และ `DATA_API_KEY` ให้ตรงทั้งสองฝั่ง
ตรวจการเชื่อมต่อและ GET รายงานกับฐานข้อมูลจริงแล้ว โดยไม่เปลี่ยนตารางหรือข้อมูล
backend map camera_name/branch_name และทิศทาง IN/OUT ให้ตรงกับหน้าจอ
เมนู/รายงานปรับตาม /api/capabilities: ปัจจุบันรองรับรถ บุคคล และป้ายทะเบียน
รุ่นรถ/สีรถยังตั้งค่างาน AI ได้ แต่ไม่มีรายงานจนกว่าจะมีแหล่งข้อมูลรองรับ
ไม่มีข้อมูลจำลองหรือการบันทึกกล้องจำลองในตัวแอปใช้งานจริง

`/api/admin/subusers` ส่งต่อ backend แล้ว ไม่เขียนรหัสผ่านลง JSONL อีก
ถ้ามี JSONL เดิม ต้องนำเข้าฐานข้อมูลด้วยกระบวนการ migration แยกต่างหาก
backend ตรวจ service API key; ยังไม่มีระบบ login/สิทธิ์รายผู้ใช้
gateway ส่ง Authorization/Cookie ต่อให้เพื่อรองรับระบบยืนยันตัวตนในอนาคต

Dependencies: next, react, react-dom, lucide-react, hls.js, exceljs
Dev: typescript, @types/node/react/react-dom, @playwright/test, prettier
มี override uuid ภายใต้ exceljs เพื่อแก้ advisory ที่ npm audit รายงาน

ตัวกรองแดชบอร์ดเริ่มที่วันนี้ พร้อม 90 วัน, 1 ปี และช่วงวันที่เริ่ม–สิ้นสุด
แสดงช่วงวันที่ของข้อมูลจริงเพื่ออธิบายเมื่อช่วงเวลาที่เลือกไม่มีเหตุการณ์

ปุ่มกลางวัน/กลางคืนอยู่บนแถบด้านขวา จำธีมใน localStorage และใช้ธีมเดิมหลังรีเฟรช
ตัวกรองช่วงเวลาเป็นปุ่มขนาดกระชับและตัดบรรทัดบนหน้าจอแคบ

พรีวิวเส้นนับ: ในหน้าแก้ไข/เพิ่มกล้อง กด “พรีวิวและตั้งเส้นนับรถ” เพื่อดึงภาพนิ่ง RTSP
คลิก/ลากเส้นบนภาพหรือใช้ slider/แป้นลูกศร เลือกทิศทางขาเข้าได้ 4 ทิศ
ขาออกเป็นทิศตรงข้าม ซ้าย/ขวาใช้เส้นตั้ง บน/ล่างใช้เส้นนอน
URL ใหม่ใช้พรีวิวก่อนบันทึกได้ การดึงภาพไม่เขียนฐานข้อมูล
ต้องให้เครื่อง Next.js เข้าถึงกล้อง RTSP ได้และมี FFmpeg ใน PATH
กล้องเดิมไม่ส่ง URL/credentials ไปยัง browser ใช้เฉพาะ id ผ่าน POST /api/camera-snapshot
เมื่อบันทึกกล้องและเส้น backend รวมเป็น transaction และ merge คีย์เส้นเข้ากับงาน vehicle_count
ในงานนับรถเองมีพรีวิวแบบเดียวกัน ค่าเส้นจะเขียน config เมื่อกดบันทึกงาน

การ์ดกล้องโหลดภาพพรีวิว RTSP อัตโนมัติ เบลอเล็กน้อยและอัปเดตทุก 1 นาทีเมื่อหน้าเปิดอยู่
จัดคิวไม่เกิน 3 ภาพพร้อมกัน มี cache ชั่วคราวใน browser และปุ่มลองใหม่เมื่อกล้องไม่ตอบ
กล้องที่ปิดใช้งานไม่ดึงภาพอัตโนมัติ; ปุ่มภาพสดยังเปิด HLS เหมือนเดิม

หน้าภาพรวมมีการ์ดกล้องพร้อมภาพพรีวิวและปุ่มเปิด HLS ในหน้าต่าง ดูได้ตามกล้องที่เลือกในตัวกรอง

หน้าภาพรวมและหน้านับรถมีการ์ด “รถคงอยู่ในศูนย์การค้า” แยกจากตัวกรองรายงาน
ใช้ยอดเริ่มต้น + เข้า - ออก สะสมข้ามวัน เลือกกล้องขอบเขตและกลับทิศต่อกล้องได้
ตั้งยอดรถจริงและเวลาอ้างอิงที่ปุ่ม “ตั้งค่ายอดรถคงเหลือ”
ค่าเริ่มต้นยังไม่ยืนยัน ยอดแสดงเป็นประมาณการพร้อมคำเตือน และแจ้งเมื่อยอดติดลบ

ฟอร์มเพิ่ม/แก้ไขกล้องแบ่ง 4 ขั้น: ข้อมูลกล้อง → การเชื่อมต่อ → พรีวิวและเส้นนับ → ตรวจสอบและบันทึก
ตรวจข้อมูลแต่ละขั้นก่อนถัดไป ย้อนกลับได้โดยเก็บค่าที่กรอก และส่ง API เฉพาะปุ่มบันทึกในขั้นสุดท้าย
ฟอร์มเลือกแบรนด์และสร้าง RTSP URL เลือก Main/Sub เองได้ (เริ่มต้น Sub)
บันทึกผ่าน API เดิมลง rtsp_url ไม่เพิ่มคอลัมน์ แบรนด์/โหมดไม่ถูกบันทึกแยก
แก้ไขเริ่มในโหมด URL ว่างเพื่อคงค่าเดิม ไม่ดึงรหัสผ่านเดิมมาแสดง
ทั้ง HLS ภาพการ์ดและพรีวิวใช้ URL ที่ระบุตามจริง ไม่มีการแปลง Main เป็น Sub อัตโนมัติ
601 ยังคงเป็น 601 จนกว่าผู้ใช้จะเปลี่ยนเอง TVT/XMEye ต้องใส่ Path ตามคู่มือรุ่น
Path กำหนดเองแทน template ทั้งหมด เปลี่ยนสตรีมหรือแบรนด์จะล้าง Path นี้
URL manual draft คงอยู่เมื่อสลับโหมด/แบรนด์ ไม่เก็บข้อมูลลับใน localStorage
ใช้พรีวิวเส้นนับทดสอบภาพได้ก่อนบันทึก

อ้างอิง:
- [Hikvision Main=1 Sub=2](https://www.hikvision.com/content/dam/hikvision/ca/bulletin/technical-bulletin/technical-article/tb_rtsp_and_http_urls_120915us.pdf)
- [Dahua Main=0 Sub=1](https://materialfile.dahuasecurity.com/uploads/cpq/DOR/PUM0001818/202504/Dahua_Network_Camera_Web_3.0_Operation_Manual_V2.1.8.pdf)
- [Uniview Main=s0 Sub=s1](https://www.uniview.com/res/202310/26/20231026_1890323_How%20to%20Get%20the%20URLs%20for%20Uniview%20IPC%20and%20NVR_975509_168459_0.pdf)
- [Reolink](https://support.reolink.com/articles/900000630706-Introduction-to-RTSP/)

เลือกแบรนด์กล้องด้วยปุ่มโลโก้ในขั้นการเชื่อมต่อ เลือกแล้วรายการยุบเหลือยี่ห้อเดียว
กด “เปลี่ยนยี่ห้อ” เพื่อเปิดรายการใหม่ ข้อมูล Host/บัญชี/URL ที่กรอกยังอยู่
Path กำหนดเองคงอยู่เมื่อเลือกยี่ห้อเดิม และล้างเฉพาะเมื่อเปลี่ยนเป็นยี่ห้ออื่น
โลโก้ให้บริการจาก public/brands ภายในเว็บ ไม่เรียกเว็บไซต์ภายนอกจากเครื่องผู้ชม (ที่มาใน public/brands/SOURCES.md)

## 3D parking explorer

The existing frontend now provides `/parking-3d` under **โมเดล 3 มิติ**. See [layout assumptions and integration guide](docs/parking-3d-layout-assumptions.md) for capacities, geometry editing, camera callbacks, theme behavior and validation commands.

## Graph comparison

Open `/compare` from **เปรียบเทียบกราฟ**. Choose two months, two days (hourly), or two custom periods up to 366 days each; then choose cars/motorcycles/all, IN/OUT/all events and an authorized active camera. Apply the filters with **เปรียบเทียบ**. The line graph aligns by ordinal day (or hour), followed by a detailed table with both dates, counts, B−A difference and percentage. CSV is available only to accounts with report-export permission.

This page reuses the protected summary API (`type=vehicle_count`, `category=cars|motorcycles|all`, `bucket=day|hour`, `recent=0`). Backend classification is shared with occupancy, including the worker's `Motorcyecle` spelling. Default summary grouping remains unchanged. Unknown vehicle labels are included only under all vehicles.

Future dates/hours, absent source coverage, and unmatched days (e.g. day 31 vs February) are gaps rather than fabricated zeros. Zero means no recorded events within source coverage, not proof of camera uptime. Today/current hour is marked partial; the headline difference uses only matched complete periods so a partly finished month is not compared against a complete month. Per-period totals/averages describe the available selected buckets. If A is zero, the percentage is undefined and displayed as —. Counts are passage events, not unique vehicles or parked occupancy, and are not capped by parking capacity. Midnight is Bangkok time.

Implementation: `features/comparison/{ComparisonView,ComparisonChart,model}`, `app/compare/page.tsx`, existing `AppShell` menu and `back-end/events.py`. Run `npm run dev`; validate with `npm run typecheck`, `npm run build`, `npm test -- tests/comparison.spec.ts`. API tests cover category-specific extents, explicit daily/hourly buckets and per-camera permission scope. No database schema/data mutations are needed.

Entry/exit KPI cards now show separate car and motorcycle columns with a combined total and an explicit unknown-category warning when needed. They use the existing filtered summary breakdown, so the date, camera and direction filters apply without additional requests. Classification aliases are shared between the browser and Python backend in `shared/vehicle-categories.json`, including the live worker's `Motorcyecle` label; keep this file alongside `shared/parking-capacity.json` when deploying.
