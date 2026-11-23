# การเชื่อมต่อฐานข้อมูลปัจจุบัน

Next.js ใช้ Browser → `/api/*` → FastAPI ใน `../back-end` → MySQL
ตั้ง `DATA_API_BASE_URL=http://127.0.0.1:8000/api` และ `DATA_API_KEY` ให้ตรงกับ backend
ห้ามใส่รหัสผ่าน DB/service key ใน `NEXT_PUBLIC_*` และ restart Next.js หลังเปลี่ยน env

backend รองรับตารางจริง cameras, camera_tasks, vehicle_count_events,
people_detection_events และ license_plate_events โดยไม่เปลี่ยนฐานข้อมูล
ดู [คู่มือ backend](../back-end/README.md) สำหรับการตั้งค่าและตรวจสอบ

## รูปแบบข้อมูล

| Endpoint | Methods | Response |
| --- | --- | --- |
| /capabilities | GET | { eventTypes, taskTypes, directionTypes, subusers } |
| /events | GET, POST | { events, updatedAt } / { ok, id } |
| /detections | GET, POST | { events, hours, updatedAt } / { ok, id } |
| /summary | GET | { type, range, updatedAt, inCount, outCount, neutral, total, series, byType, perCamera, recent, cameras } |
| /cameras | GET | { cameras, updatedAt } |
| /admin/cameras | GET, POST, PATCH, DELETE | { cameras } / { camera } / { ok } |
| /admin/tasks | GET, POST, DELETE | { tasks } / { task } / { ok } |
| /admin/subusers | GET, POST | 409 เมื่อไม่มีตารางรองรับ |

กล้อง: { id, name, location, enabled, status } จาก camera_name/branch_name;
ไม่มีคอลัมน์สถานะใน DB จึงใช้ unknown ไม่มี RTSP ใน public response
POST กล้องส่ง { name, location, enabled, rtsp_url }; PATCH ส่ง { id, patch }
เว้น rtsp_url ใน PATCH เพื่อรักษาค่าเดิม; GET admin/cameras?id= ให้ RTSP สำหรับสตรีมฝั่งเซิร์ฟเวอร์
DELETE กล้องที่มีประวัติตอบ 409 โดยเก็บประวัติไว้

งาน AI: { camera_id, task_type, enabled, config } ใช้ taskTypes แยกจาก eventTypes
รองรับการตั้งค่างานรุ่นรถ/สีรถ แม้ยังไม่มีตารางผลสองประเภทนี้

## Frontend ปรับตามความสามารถของระบบ

DatabaseProvider โหลด `/api/capabilities` ก่อนเปิดหน้าข้อมูล และมี retry เมื่อโหลดไม่สำเร็จ
เมนูและตัวเลือกรายงานแสดงเฉพาะ eventTypes ที่รองรับ
URL รุ่นรถ/สีรถที่เปิดโดยตรงแสดงคำอธิบาย ไม่ร้องขอข้อมูลหรือแสดงยอดศูนย์
หน้ารวมใช้ type=all ซึ่ง backend รวมเฉพาะตารางผลที่มีอยู่
การเลือกชนิดที่ไม่มีรายงานโดยตรงที่ API ตอบ 409

directionTypes ปัจจุบันมีเฉพาะรถและบุคคล
หน้าป้ายทะเบียนและรายงานที่เลือกป้ายทะเบียนอย่างเดียวปิดตัวเลือกทิศทาง
และไม่ส่ง dir ไปที่ backend เหตุการณ์ป้ายทะเบียนอยู่ในยอดไม่ระบุทิศทาง

Summary รองรับ type/types, range=hour/day/7d/14d/1m/3m/year/all, from/to,
cameras (ชื่อกล้อง), dir, tfrom/tto และ recent
Datetime response เป็น UTC ISO 8601; ตัวกรองวันที่และกราฟใช้ Asia/Bangkok
IN/OUT ถูก normalize ก่อนคำนวณยอดและกรอง
confidence เป็น 0–1; fields ไม่เกี่ยวกับประเภทนั้นอาจไม่มีค่า

Gateway ส่งต่อ query/body และ X-API-Key ฝั่งเซิร์ฟเวอร์ คง HTTP status ของ JSON response
และไม่ cache; forwarding Authorization/Cookie มีไว้รองรับการเชื่อม auth ภายหลัง
backend ปัจจุบันตรวจ service key ยังไม่มี login/สิทธิ์รายผู้ใช้
stream/HLS ใช้ ffmpeg และ private admin camera endpoint เหมือนเดิม

## การตั้งค่าทั้ง 3 ตาราง

กล้องคืน description, line_x_percent, line_position_percent, process_every, confidence,
imgsz, created_at และ updated_at เพิ่มด้วย public list ยังคง whitelist และไม่ส่ง RTSP
หน้ากล้องส่งเฉพาะค่าประมวลผลที่แก้ไขใน PATCH พร้อมฟิลด์ชื่อ/สาขา/เปิดใช้งาน
เส้น line_x_percent กับ line_position_percent เป็นค่าคนละช่อง ไม่เขียนทับกัน

งานคืน id จาก camera_tasks เพื่อโหลด /api/admin/task-models?camera_task_id=...
แต่ละงานมี config editor ตามคีย์จริง พร้อม JSON ที่เก็บคีย์เพิ่มเติม
ส่วนโมเดลรองรับเพิ่ม แก้ไข enabled/priority/config และนำความสัมพันธ์ออกพร้อมยืนยัน
เลือกเฉพาะโมเดลประเภทเดียวกับงานจาก model_registry ซึ่งอ่านอย่างเดียว
สร้างงานด้วยปุ่มบันทึกก่อนกำหนดโมเดลได้ แม้ยังไม่เปิดงาน
