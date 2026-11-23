# JabtaVision Backend

FastAPI + PyMySQL สำหรับฐานข้อมูล `vehicle_ai` เดิม:

`Browser → Next.js /api/* → Backend /api/* → MySQL 100.118.200.55:3306`

Backend ปรับตามโครงสร้างจริง โดยไม่สร้าง/แก้ตารางหรือย้ายข้อมูลเมื่อเริ่มระบบ
การตรวจสอบครั้งนี้ใช้ SELECT/SHOW เท่านั้น ไม่ทดสอบการเขียนบนฐานข้อมูลจริง

## เริ่มใช้งาน

Python 3.9 ขึ้นไป และ Node.js 20.9 ขึ้นไปสำหรับ frontend:

```sh
cd back-end
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

ตั้ง DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, DB_CHARSET ใน `.env`
และ DATA_API_KEY เป็นค่าสุ่มเดียวกับ DATA_API_KEY ใน `../font-end/.env.local`
ใน workspace นี้ตั้งไฟล์ local ทั้งสองฝั่งแล้ว ห้ามส่งรหัสผ่านหรือ key ไปใน NEXT_PUBLIC_*
สำหรับติดตั้งใหม่ใช้ `.env.example` เป็นรายการชื่อตัวแปร และกรอกค่าของเครื่องนั้น

```sh
.venv/bin/python check_db.py
.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

จากอีก terminal:

```sh
cd font-end
npm run dev
```

Frontend ใช้ DATA_API_BASE_URL=http://127.0.0.1:8000/api
หากแยกเครื่อง ใช้ IP ของ backend และ bind ด้วย --host 0.0.0.0
API docs: http://127.0.0.1:8000/docs กรอก X-API-Key ใน endpoint
Health: GET /api/health ตรวจการเชื่อมต่อ; check_db.py ตรวจคอลัมน์ที่ใช้ด้วย

**สำหรับฐานข้อมูลปัจจุบัน ไม่ต้องรัน init_db.py หรือ schema.sql**
สองไฟล์นี้เป็น bootstrap เก่าก่อนตรวจฐานข้อมูลจริง และไม่ใช่ migration สำหรับฐานข้อมูลนี้

## การจับคู่กับข้อมูลจริง

### แจ้งเตือน RTSP

ติดตั้งตาราง `camera_rtsp_health` ด้วย `rtsp_health.sql` หนึ่งครั้ง
worker ใช้ `rtsp_monitor.py` เก็บจำนวนเปิด RTSP/อ่านภาพล้มเหลวติดต่อกัน
แจ้งครั้งแรกเมื่อครบ **11 ครั้ง** (เกิน 10) และไม่สร้างแจ้งเตือนซ้ำทุกครั้งที่ retry
เปิด RTSP สำเร็จแต่ยังอ่านภาพไม่ได้ไม่ถือว่าหาย ต้องอ่าน frame ได้จริงจึงรีเซ็ต streak
สถานะเก็บใน MariaDB จึงอ่านต่อได้เมื่อ worker รีสตาร์ต ไม่เก็บ URL หรือรหัสผ่านในรายการ
เก็บสถานะเหตุขัดข้องล่าสุดต่อกล้อง; รายละเอียดเหตุการณ์ย้อนหลังดู `RTSP_RETRY`,
`RTSP_ALERT`, `RTSP_RECOVERED` ใน journal ของ `vehicle-ai`

`GET /api/notifications` ให้เฉพาะสิทธิ์ `cameras.manage` และกรองตามกล้องที่ได้รับมอบหมาย
กล้องที่ปิดใช้งานไม่แสดงแจ้งเตือน เว็บตรวจทุก 15 วินาที แสดงจำนวนปัญหาที่ยังไม่หายบนกระดิ่ง
คลิกเพื่อดูชื่อกล้อง เวลาเริ่ม/ล้มเหลวล่าสุด และลิงก์ไปหน้าจัดการกล้อง
นี่เป็นการแจ้งเตือนภายในเว็บ ต้องเปิดเว็บไว้เพื่อรับการอัปเดต
ติดตั้งบน `vehicle-ai` แล้ว สำรอง worker ก่อนติดตั้งไว้ที่
`/opt/vehicle-ai/backups/rtsp-notifications-20261122T152632Z/worker_mariadb.py`

### สถานะ Worker บนเว็บ

หน้า **จัดการกล้อง → สถานะ AI Worker** อ่าน `GET /api/workers`
เฉพาะผู้มีสิทธิ์ `cameras.manage` และแสดงรายกล้องตามสิทธิ์ที่ได้รับ
ติดตั้งตาราง `worker_heartbeat` ด้วย `worker_heartbeat.sql` และ helper `worker_heartbeat.py`
manager ส่ง heartbeat ทุก 30 วินาที แยกจากสถานะ RTSP ของแต่ละกล้อง
หากขาดสัญญาณเกิน 90 วินาที เว็บแสดงว่าขาดสัญญาณ ไม่สรุปว่ากล้องออนไลน์จากข้อมูลเก่า
การขาด heartbeat อาจเกิดจากโปรเซสหยุด ค้าง หรือเชื่อมต่อฐานข้อมูลไม่ได้
เมื่อหยุดตามปกติ worker ส่ง `stopped_at`; การถูก kill แบบทันทีตรวจได้หลังครบช่วง timeout
สถานะรายกล้องแยก Thread หยุด/ยังไม่เริ่ม/กำลังเชื่อมต่อ RTSP/อ่านภาพล่าสุดได้
ภาพล่าสุดรายงานทุก 60 วินาที และเขียนทันทีเมื่ออ่านภาพแรกหลัง worker เริ่มใหม่
แผงเว็บอัปเดตทุก 15 วินาที มีปุ่มตรวจสอบด้วยตนเอง ไม่มีคำสั่งสั่ง start/stop จากเว็บ
สำรองก่อนติดตั้งไว้ที่ `/opt/vehicle-ai/backups/worker-heartbeat-20261122T163513Z/worker_mariadb.py`

### เส้นนับเฉียงและ ROI

หน้าแก้ไขกล้อง → พรีวิวและตั้งเส้นนับรถ → **เส้นเฉียง 2 จุด + ROI**
ลากจุด A/B ให้ครอบเฉพาะช่องรถผ่าน และกำหนดกรอบ ROI เพื่อจำกัดบริเวณจุดตัด
ลูกศรบนภาพแสดงทิศ IN; ปุ่มกลับทิศ IN จะสลับ IN/OUT
หากเส้นอยู่นอก ROI เว็บจะแจ้งสัดส่วนที่นับได้ ต้องขยายกรอบให้ครอบช่วงรถผ่าน
API ปฏิเสธค่าที่เส้นอยู่นอก ROI ทั้งเส้น; `CROSS_FILTER reason=outside_roi`
หมายถึงตรวจพบการข้ามเส้น แต่ไม่นับเพราะจุดตัดอยู่นอกกรอบ จึงไม่มี `COUNT`
พิกัดเป็นเปอร์เซ็นต์ของภาพ (X ไปขวา, Y ลงล่าง) บันทึกใน `camera_tasks.config`
ผ่าน API เดิม ไม่เพิ่มคอลัมน์ฐานข้อมูล กล้องแบบเส้นตั้ง/นอนยังใช้ค่าเดิม

ตัวตรวจจับต้องรองรับ `line_orientation=segment` พร้อม `line_start`, `line_end`,
`roi_polygon` และ `in_direction=NEGATIVE_TO_POSITIVE|POSITIVE_TO_NEGATIVE`
ไฟล์ `counting_geometry.py` ใช้จุดกึ่งกลางด้านล่างกรอบรถ ตรวจการข้ามเฉพาะช่วง A–B
และตรวจว่าจุดตัดอยู่ใน ROI มีระยะกันสั่นและช่วงพักต่อ track ID
ROI จำกัดการนับ ไม่ใช่การครอปภาพก่อนตรวจจับ; track ID ที่เปลี่ยนอาจยังทำให้นับซ้ำได้

ติดตั้ง worker ที่ `/opt/vehicle-ai/worker_mariadb.py` บนเครื่องตรวจจับแล้ว
พร้อม helper `/opt/vehicle-ai/counting_geometry.py` และรีสตาร์ต `vehicle-ai`
เมื่อ 22 พ.ย. 2569 สำรอง worker ก่อนแก้ไว้ที่
`/opt/vehicle-ai/backups/counting-geometry-20261122T062409Z/worker_mariadb.py`
เปิดใช้กับกล้องทางออกกลาง (ID 4) เวลา 13:27 น. ตามเวลาไทย
กล้องอื่นยังใช้รูปแบบเดิม ดูการรับค่าด้วย `COUNTING_GEOMETRY_UPDATED`
และการข้ามเส้นด้วย `CROSS_GEOMETRY` ใน `journalctl -u vehicle-ai`
การปรับเส้นมีผลกับเหตุการณ์ใหม่ ไม่แก้ย้อนหลังหรือปรับยอดรถคงเหลืออัตโนมัติ

ทดสอบ geometry ด้วย `.venv/bin/python -m unittest test_counting_geometry.py`

- cameras.camera_name → API name; branch_name → location
- cameras ไม่มีสถานะออนไลน์: API ส่ง status=unknown ไม่คาดเดาจาก enabled
- กล้องตั้งค่า camera_name, branch_name, rtsp_url, enabled, description, line_x_percent,
  line_position_percent, process_every, confidence, imgsz ได้; PATCH เขียนเฉพาะฟิลด์ที่ส่ง
  ค่าที่ไม่แก้ไขและ RTSP ที่เว้นว่างในฟอร์มจะถูกเก็บไว้ตามเดิม
- งาน AI ใช้ camera_tasks คู่ camera_id/task_type; config=NULL อ่านเป็น {}
  รองรับการตั้งค่าทั้ง 5 งาน รวม vehicle_model/vehicle_color แม้ยังไม่มีรายงานสองประเภทนี้
- รายงานปัจจุบันใช้ vehicle_count_events, people_detection_events, license_plate_events
- ทิศทาง IN/OUT และ in/out อ่านเป็น in/out; ป้ายทะเบียนไม่มีทิศทาง ส่งเป็น null
- confidence map จาก confidence, person_confidence, detection_confidence ตามประเภท
- ไม่มี subusers และไม่มีตารางผลรุ่นรถ/สีรถ: endpoint เฉพาะประเภทนั้นตอบ 409 พร้อมคำอธิบาย
- GET /api/capabilities แจ้ง eventTypes, taskTypes, directionTypes, subusers
  frontend ใช้ปรับเมนู/ตัวเลือกรายงาน หน้ารวมใช้เฉพาะผลที่มีตารางรองรับ
  ตารางหลักหาย/SQL ล้มเหลวยังตอบ error ไม่แสดงเป็นยอดศูนย์

## API

| Path หลัง /api | Methods | ใช้งาน |
| --- | --- | --- |
| /health | GET | ตรวจ DB ไม่ต้องใช้ key |
| /capabilities | GET | ความสามารถตาม schema ปัจจุบัน |
| /cameras | GET | รายการกล้อง ไม่ส่ง RTSP |
| /admin/cameras | GET, POST, PATCH, DELETE | จัดการกล้อง; GET ?id= ใช้ RTSP ฝั่งเซิร์ฟเวอร์ |
| /admin/tasks | GET, POST, DELETE | ตั้งค่างาน AI; upsert camera_id/task_type |
| /events | GET, POST | อ่าน/รับข้อมูลตรวจจับ |
| /detections | GET, POST | อ่านตาม hours / รับข้อมูลตรวจจับ |
| /summary | GET | สถิติ กราฟ และข้อมูล export |
| /admin/subusers | GET, POST | 409 เมื่อ schema ไม่รองรับ |

ตัวอย่าง POST /api/events (ต้องมี X-API-Key และ camera_id ที่มีอยู่):

```json
{
  "type": "vehicle_count",
  "camera_id": "1",
  "counted_at": "2026-11-17T05:00:00Z",
  "vehicle_type": "car",
  "direction": "in",
  "confidence": 0.95
}
```

สำหรับ people_count ส่ง gender และ confidence; license_plate ส่ง plate_text,
plate_province และ confidence โดยไม่ส่ง direction
confidence ของคน/ป้ายทะเบียนจำเป็นตาม NOT NULL ใน schema จริง และใช้ค่า 0–1
counted_at map ไป detected_at สำหรับคน/ป้ายทะเบียน; datetime ไม่มี timezone ถือเป็น UTC
ฟิลด์ที่ schema ไม่รองรับและมีค่าจะถูกปฏิเสธ ไม่ทิ้งข้อมูลนั้นโดยเงียบ

Summary รองรับ type/types, range=hour/day/7d/14d/1m/3m/year/all, from/to,
cameras (ชื่อกล้องคั่น comma), dir, tfrom/tto และ recent=0–100000
วันที่ไม่มี timezone ในตัวกรองใช้ Asia/Bangkok; date-only to รวมทั้งวัน
เวลาในฐานข้อมูลอ่านตาม contract UTC; หาก AI worker เขียนเวลาท้องถิ่นต้องตกลง timezone ให้ตรงกัน
กราฟใช้ผลทั้งหมดในช่วง ส่วน recent จำกัดเฉพาะรายการเหตุการณ์/export

ลบกล้องและงานใน transaction; หากมีประวัติตรวจจับตอบ 409 ให้ปิดใช้งานแทน
AI worker ต้องนำ config ไปใช้เอง; backend นี้ไม่ได้รัน AI หรือประเมินการออนไลน์ของกล้อง
Service key เป็นสิทธิ์ระหว่างเซิร์ฟเวอร์ ยังไม่มี login/สิทธิ์รายผู้ใช้

## ทดสอบ

```sh
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

Tests เขียนเฉพาะ SQLite ชั่วคราวที่จำลองคอลัมน์จริง ตรวจ CRUD กล้อง/งาน,
การรักษา config เดิม, required confidence, IN/OUT, ป้ายทะเบียนไม่มีทิศทาง,
capabilities, กรณีไม่มีตารางเสริม/ตารางหลัก และการป้องกันข้อมูลลับ
การยืนยันฐานข้อมูลจริงใช้ check_db.py และ GET เท่านั้น

ข้อจำกัด: summary aggregate ใน process; ข้อมูลจำนวนมากควรย้าย aggregation/pagination ลง SQL
ก่อนขยายระบบ รายงาน export จำกัด 100,000 แถวและ UI แจ้งเมื่อส่งออกได้ไม่ครบยอดรวม

## ตั้งค่ากล้อง งาน และโมเดล

Frontend แก้ไขกล้องพร้อมค่าประมวลผล และใช้ camera_tasks.id เพื่อเลือกโมเดลในงานนั้น
GET /api/admin/tasks คืน id และเวลา metadata ด้วย

/api/admin/task-models:

- GET ?camera_task_id=... คืน { assignments, models } จาก camera_task_models และรายการเลือกจาก model_registry
- POST { camera_task_id, model_id, enabled, priority, config } เพิ่มความสัมพันธ์
- PATCH { id, patch: { enabled?, priority?, config? } } เปลี่ยนค่าของความสัมพันธ์เดิม
- DELETE ?id=... ลบเฉพาะความสัมพันธ์ ไม่ลบโมเดลในคลัง

โมเดลที่เพิ่มต้องมี task_type ตรงกับงาน คู่ camera_task_id/model_id ซ้ำตอบ 409
โมเดลที่ปิดในคลังยังแสดงพร้อมคำเตือน การเปิดความสัมพันธ์ไม่เปลี่ยน enabled ในคลัง
id และ timestamps เป็นข้อมูลอ่านอย่างเดียว ไม่มี API เปลี่ยน model_registry

Config ที่รู้จักมีช่องกรอกใน UI และ JSON สำหรับคีย์เพิ่มเติม คีย์อื่นไม่ถูกทิ้งเมื่อแก้ฟิลด์
ค่าตัวเลขที่รู้จักถูก validate ทั้ง UI/backend ไม่สร้าง config default เพิ่มโดยอัตโนมัติ
ช่องว่างใน config editor หมายถึงลบคีย์ออก; ค่า override ใช้ตามการอ่านของ AI worker
การบันทึกไม่ใช่คำสั่ง restart worker และไม่รับประกันว่า worker โหลดค่าใหม่ทันที

## เส้นนับรถแบบพรีวิว

POST /api/admin/cameras รองรับ counting_line เพิ่มใน body
PATCH /api/admin/cameras รองรับ { id, patch, counting_line } และ patch={} ได้เมื่อมีเส้น
counting_line: { percent: 0–100 (จำนวนเต็ม), in_direction, enabled? }
in_direction: LEFT_TO_RIGHT, RIGHT_TO_LEFT, BOTTOM_TO_TOP, TOP_TO_BOTTOM

backend merge line_percent, line_orientation, in_direction ใน config งาน vehicle_count
ภายใน transaction เดียวกับกล้อง เก็บคีย์อื่นและ model assignments เดิม
ถ้ายังไม่มีงาน จะสร้างงานนับรถใหม่ ถ้าไม่ส่ง enabled ให้คงค่าของงานเดิม/เปิดงานใหม่
เส้นแนวตั้ง sync line_x_percent และ line_position_percent; แนวนอนเปลี่ยนเฉพาะ line_position_percent
ตรวจ config เดิมต้องเป็น object มิฉะนั้นตอบ 409 และ rollback การแก้ไขกล้องด้วย
ไม่มี DDL หรือการ restart AI worker จากการบันทึกนี้

ภาพพรีวิวทำที่เซิร์ฟเวอร์ Next.js ด้วย FFmpeg เป็น JPEG ชั่วคราว ไม่บันทึกภาพลง DB
จำกัด 4 การดึงภาพพร้อมกัน, timeout 12 วินาที และไม่ส่ง raw FFmpeg log/RTSP URL กลับ browser

## ยอดรถคงอยู่ในศูนย์การค้า

GET /api/occupancy เป็นยอดส่วนกลาง ไม่รับตัวกรองเวลา/กล้อง/ทิศทางของรายงาน
คำนวณ baseline_count + รถเข้า - รถออก หลัง baseline_at จนเวลาปัจจุบัน ใช้เฉพาะ vehicle_count_events
และ camera_ids ที่เลือกเป็นขอบเขตศูนย์ กล้องใน reversed_camera_ids จะแปล IN เป็นออก และ OUT เป็นเข้า
ไม่รวมกล้องอาคารจอดรถภายในซ้ำกับประตูศูนย์ ไม่ deduplicate track_id ข้ามกล้อง/worker restart
เพราะ track ID อาจซ้ำและไม่ใช่ตัวระบุรถทั้งศูนย์

POST /api/occupancy รับ { baseline_count, baseline_at (ISO พร้อม timezone), camera_ids,
reversed_camera_ids, confirmed } ผ่าน service key บันทึกตั้งค่าแบบ atomic ใน data/occupancy.json
หรือ path จาก OCCUPANCY_SETTINGS_FILE ต้องเก็บโฟลเดอร์นี้ไว้เมื่อย้าย/ติดตั้ง backend ใหม่
ไม่มีการเพิ่มตารางหรือเปลี่ยนข้อมูลตรวจจับเดิม ไม่มีการรีเซ็ตยอดอัตโนมัติตอนเที่ยงคืน

ค่าเริ่มต้นของการติดตั้งนี้เป็น baseline 0 ณ ต้นวัน 18 พ.ย. 2026 ตามเวลาไทย
และกล้องขอบเขต 1/3/4 โดย confirmed=false ยังไม่ยืนยันยอดจริงหรือการแปลทิศของกล้อง
ต้องตั้งจำนวนรถจริง ณ เวลาที่อ้างอิงและตรวจทิศกล้องก่อนใช้เป็นยอดปฏิบัติงาน
ห้ามตีความยอดเข้าสะสมตั้งแต่เดือนกรกฎาคมเป็นจำนวนรถที่ยังอยู่จริง

กล้องที่ปิดในภายหลังยังเก็บประวัติเดิมมาคิดยอด เพื่อไม่ให้ยอดรถหายเพียงเพราะปิดกล้อง
เหตุการณ์ไม่ระบุทิศทางแสดงคำเตือนและไม่นำมาบวก/ลบ ยอดติดลบแสดงว่าให้ตรวจสอบ ไม่แสดงศูนย์เงียบๆ
ยังเป็นค่าประมาณจากการข้ามเส้น ต้องตรวจและปรับ baseline เป็นระยะหากพลาด/นับซ้ำ

## User authentication in vehicle_ai

Runtime login now uses the dedicated MariaDB auth tables and a separate limited-privilege account. Deployment/migration, role scope, private backups and TLS details: [AUTH_SETUP.md](../AUTH_SETUP.md). MariaDB DDL is a one-time local deployment action; the running login service cannot change schema.

### Continuous parking balance (21 November 2026)

Current occupancy uses `reset_daily=false`: a calibrated physical baseline plus subsequent boundary IN events minus OUT events, continuing across Bangkok midnight. Daily report filters and daily totals remain independent. The operator requested an assumed zero baseline at 2026-11-21 22:16:02 Asia/Bangkok; it is stored as unconfirmed, with an atomic settings update, private backup, and an audit entry. Historical events are unchanged and pre-calibration imbalance is not carried into the new checkpoint.

`GET /api/occupancy` includes `accountingMode`, `perCamera`, `deficitCount`, `periodStart` and `baselineUsed`. Per-camera counters use the same direction normalization as reports, and apply configured direction reversal. Camera net values can be negative on exit-only cameras; only the site-wide balance is checked for negative occupancy. The UI shows the start time and makes these counters available in occupancy settings. A negative global balance still requires review; the application does not infer missing vehicles or silently adjust the baseline. An assumed zero does not repair missed/false detections in the separate AI worker. Legacy `reset_daily=true` is a daily net statistic rather than physical occupancy.

### Separate car and motorcycle occupancy

`shared/parking-capacity.json` is the capacity source for both backend occupancy and the frontend 3D model: cars 751, motorcycles 321. Include `shared/` alongside both applications when deploying; restart the backend after capacity changes. The frontend Turbopack root includes the shared directory.

`GET /api/occupancy` returns `byCategory.cars` and `byCategory.motorcycles` with separate baselines, IN/OUT totals, raw `netCount`, bounded `estimatedCount`, capacity, availableCount and discrepancy fields. Existing raw event rows and combined legacy fields remain available. `Motorcyecle` (the live worker's spelling), Motorcycle, Motorbike and common labels are mapped to motorcycles; Sedan/Suv/Van/Pickup/Truck/Bus and car labels map to cars. Unknown labels are kept in `unclassified` and do not consume either category by guess; a warning and unknown available counts are returned.

A displayed estimate is capped to 751 or 321, but its raw balance is retained. An excess triggers `overCapacityCount`/needsReview, and subsequent exits are calculated against the raw balance rather than an overwritten capped total. Negative category balances remain visible as discrepancies; one category's deficit does not hide the other category. A capacity cap does not repair missed or false detections in the AI worker.

`POST /api/occupancy` accepts `baseline_count` for cars (0–751) and `baseline_motorcycle_count` (0–321, default 0), using the same reference timestamp and boundary cameras. Existing zero-baseline configuration continues without a new reset. The parking KPI is one card split into two columns.

### Midnight diagnostic evidence collector

`occupancy_diagnostics.py --since 2026-11-21T17:00:00Z --interval 30` starts evidence collection at 00:00 Asia/Bangkok on 22 November 2026. It reads the existing source event table and current occupancy configuration without updating/deleting event data. Existing `reset_daily=true` is retained, so the configured parking counter resets at local midnight.

Private daily JSONL files are written to `data/occupancy-diagnostics/YYYY-MM-DD.jsonl` (directory 0700, files 0600). Records include vehicle events with source event ID, local/UTC capture time, event time, camera/track/class/direction/confidence; whitelist-only counting configuration changes; and 30-second balance snapshots with car/motorcycle raw/capped counts, review flags and per-camera totals. It never selects RTSP credentials, passwords, images or plate text. Files are rotated by day without automatic deletion. Source rows in MariaDB remain authoritative.

`state.json` resumes the event watermark after restart. A 1,000-ID overlap catches concurrent/out-of-order commits within that replay window; source IDs and fingerprints identify repeats/updates. At-least-once replay is possible after a crash between durable log append and checkpoint save, so analyze events by their source IDs rather than counting log lines. Catch-up batches are bounded at 5,000 rows per poll. Old edits outside the replay window must be audited against MariaDB. A collection_error record records error class/code only, followed by automatic retries; a later database recovery can replay the backlog.

The collector is an independent process on this computer, not a task running in the browser and not a remote Linux/systemd journal collector. Keep the host/process running. This captures events that reached MariaDB; completely missed detections and raw worker-frame/tracker decisions require original video/worker logs. Restart locally with `.venv/bin/python occupancy_diagnostics.py --since 2026-11-21T17:00:00Z --interval 30` if the process or computer stops. Do not start duplicate collectors for the same output directory.
