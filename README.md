# JabtaVision

ระบบนับรถและตรวจสอบกล้อง พร้อม Dashboard, รายงานเปรียบเทียบ, โมเดลพื้นที่จอดรถ 3 มิติ และสิทธิ์ผู้ใช้งาน

## โครงสร้าง

- `font-end/` — Next.js Dashboard, ฟอร์มกล้อง/RTSP, เส้นนับ A–B และ ROI
- `back-end/` — FastAPI, MariaDB, ระบบผู้ใช้, รายงาน และการคำนวณยอดจอดรถ
- `back-end/worker_mariadb.py` — AI Worker บนเครื่องตรวจจับ ใช้โมเดล Ultralytics/PyTorch/OpenCV
- `shared/` — ความจุที่จอดรถและการจัดกลุ่มประเภทรถที่ทั้งสองฝั่งใช้ร่วมกัน

Browser → Next.js API → FastAPI → MariaDB ส่วน AI Worker อ่านกล้อง RTSP และบันทึกเหตุการณ์ลง MariaDB

## เริ่มใช้งานเว็บ

ต้องมี Python 3.9+ และ Node.js 20.9+; AI Worker ใช้ Python 3.11 ตามเครื่องที่ติดตั้งจริง

1. คัดลอก `back-end/.env.example` เป็น `back-end/.env` และ `font-end/.env.example` เป็น `font-end/.env.local`
2. กรอกข้อมูลเชื่อมต่อของเครื่องนั้น และกำหนด `DATA_API_KEY` เป็นค่าสุ่มเดียวกันทั้งสองฝั่ง เก็บเฉพาะฝั่งเซิร์ฟเวอร์
3. ติดตั้งและเริ่ม Backend:

   ```sh
   cd back-end
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000 --reload
   ```

4. เปิดอีก terminal แล้วเริ่ม Frontend:

   ```sh
   cd font-end
   npm ci
   npm run dev -- --hostname 0.0.0.0 --port 3000
   ```

เปิด `http://localhost:3000/summary` หรือ IP ของเครื่องที่รันเว็บ

ฐานข้อมูลกล้องและเหตุการณ์ต้องมี schema ที่ตรงกับระบบเดิมก่อนเริ่มใช้งาน ห้ามใช้ `init_db.py` หรือ `schema.sql` ทับฐานข้อมูลที่ใช้งานอยู่ ดูรายละเอียดใน [Backend README](back-end/README.md) และ [ระบบผู้ใช้](AUTH_SETUP.md)

## AI Worker และสถานะกล้อง

ติดตั้ง `worker_mariadb.py`, `counting_geometry.py`, `rtsp_monitor.py` และ `worker_heartbeat.py` ในไดเรกทอรีเดียวกันบนเครื่องตรวจจับ พร้อม dependencies `ultralytics`, `torch`, `opencv-python`, `PyMySQL` และ `python-dotenv` ที่เข้ากับเครื่องและโมเดลนั้น

ต้องจัดเตรียมไฟล์โมเดลใน `models/` และ `.env` บนเครื่องตรวจจับแยกต่างหาก ไฟล์โมเดลและข้อมูลรับรองไม่อยู่ใน repository นี้

ก่อนเปิดฟังก์ชันติดตามสถานะครั้งแรก ให้ติดตั้งตารางเพิ่มจาก `back-end/rtsp_health.sql` และ `back-end/worker_heartbeat.sql` หากยังไม่มี ส่วนเครื่องที่ใช้งานปัจจุบันติดตั้งแล้ว ไม่ต้องเปลี่ยนค่ากล้อง

- ตรวจ RTSP ล้มเหลวติดต่อกันเกิน 10 ครั้ง และแจ้งผ่านกระดิ่งบนเว็บ
- อ่านภาพกลับมาได้จะปิดสถานะปัญหาอัตโนมัติ
- หน้า **จัดการกล้อง → สถานะ AI Worker** แสดง heartbeat และสถานะรายกล้องตามสิทธิ์
- บริการบนเครื่องตรวจจับปัจจุบันชื่อ `vehicle-ai`; เริ่มด้วย `sudo systemctl start vehicle-ai`

## ทดสอบ

```sh
cd back-end
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q
```

```sh
cd font-end
npm run typecheck
npx playwright install chromium
npm test
```

ไฟล์ `.env`, `camera.txt`, ข้อมูลผู้ใช้/กล้องจริง, ฐานข้อมูลสำรอง, log, สื่อที่บันทึก และโมเดลถูกกันออกด้วย `.gitignore` ต้องสำรองและถ่ายโอนผ่านช่องทางส่วนตัวแยกต่างหาก
