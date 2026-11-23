# Frontend Data Integration Guide (React + Vite)

เอกสารนี้สำหรับทีมฟอนต์เอนด์เพื่อดึงข้อมูลจากระบบ AI แล้วแสดงผล Dashboard โดยแยกเครื่องเซิร์ฟเวอร์เป็น 2 เครื่อง

## 1) สถาปัตยกรรมที่แนะนำ

- Presentation Tier (Frontend): `192.168.0.136`
- API Service / AI Service: `192.168.0.139`
- Database (MariaDB): อยู่หลัง API Service (ไม่ให้ Frontend ต่อ DB ตรง)

```text
[Browser]
   |
   v
[React + Vite @ 192.168.0.136]
   |
HTTP(S) API
   v
[API Service @ 192.168.0.139]
   |
SQL
   v
[MariaDB]
```

## 2) แนวทาง Security

1. Frontend ห้ามมีข้อมูล DB credentials
2. Frontend เรียกเฉพาะ API
3. เปิด CORS ที่ API เฉพาะ origin นี้:
   - `http://192.168.0.136`
   - `https://192.168.0.136` (ถ้ามี TLS)
4. แนะนำเพิ่ม API key / JWT ระหว่าง Frontend กับ API

## 3) โครงข้อมูลหลักที่ Frontend ใช้งาน

ตารางที่ AI Service บันทึกข้อมูล:

- `vehicle_count_events`
  - `camera_id`, `vehicle_type`, `direction`, `track_id`, `confidence`, `counted_at`
- `people_detection_events`
  - `camera_id`, `track_id`, `gender`, `direction`, `gender_confidence`, `person_confidence`, `detected_at`
- `license_plate_events`
  - `camera_id`, `track_id`, `plate_text`, `plate_province`, `plate_count`, `detection_confidence`, `ocr_confidence`, `image_path`, `detected_at`

## 4) API Contract ที่แนะนำให้ทำบนเครื่อง 192.168.0.139

Base URL:

- `http://192.168.0.139:8000/api`

Endpoints:

### 4.1 Vehicle Summary

`GET /dashboard/vehicle-summary?camera_id=1&from=2026-07-21T00:00:00Z&to=2026-07-21T23:59:59Z`

Response ตัวอย่าง:

```json
{
  "camera_id": 1,
  "range": {
    "from": "2026-07-21T00:00:00Z",
    "to": "2026-07-21T23:59:59Z"
  },
  "total": 1250,
  "in": 700,
  "out": 550,
  "by_type": {
    "car": 640,
    "motorbike": 410,
    "truck": 150,
    "bus": 50
  }
}
```

### 4.2 Person Summary

`GET /dashboard/person-summary?camera_id=1&from=2026-07-21T00:00:00Z&to=2026-07-21T23:59:59Z`

Response ตัวอย่าง:

```json
{
  "camera_id": 1,
  "total": 420,
  "gender": {
    "male": 240,
    "female": 180,
    "unknown": 0
  }
}
```

### 4.3 License Plate Summary

`GET /dashboard/plate-summary?camera_id=1&from=2026-07-21T00:00:00Z&to=2026-07-21T23:59:59Z`

Response ตัวอย่าง:

```json
{
  "camera_id": 1,
  "total_plate_detections": 330,
  "top_provinces": [
    { "name": "กรุงเทพมหานคร", "count": 140 },
    { "name": "ชลบุรี", "count": 60 }
  ]
}
```

### 4.4 Time-series (5 นาที)

`GET /dashboard/vehicle-timeseries?camera_id=1&from=2026-07-21T00:00:00Z&to=2026-07-21T23:59:59Z&bucket=5m`

Response ตัวอย่าง:

```json
[
  { "ts": "2026-07-21T10:00:00Z", "in": 10, "out": 8 },
  { "ts": "2026-07-21T10:05:00Z", "in": 15, "out": 12 }
]
```

## 5) Frontend Environment (React + Vite)

สร้างไฟล์ `.env.production` ฝั่ง Frontend:

```bash
VITE_API_BASE_URL=http://192.168.0.139:8000/api
```

เรียกใช้งานในโค้ด:

```ts
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;
```

## 6) ตัวอย่าง Service Layer ใน React

```ts
// src/services/dashboardApi.ts
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

type RangeParams = {
  cameraId: number;
  from: string;
  to: string;
};

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(
    Object.entries(params).reduce((acc, [k, v]) => {
      acc[k] = String(v);
      return acc;
    }, {} as Record<string, string>)
  ).toString();

export async function getVehicleSummary(p: RangeParams) {
  const url = `${API_BASE_URL}/dashboard/vehicle-summary?${qs({
    camera_id: p.cameraId,
    from: p.from,
    to: p.to,
  })}`;

  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
    },
  });

  if (!res.ok) {
    throw new Error(`Vehicle summary failed: ${res.status}`);
  }

  return res.json();
}
```

## 7) ตัวอย่างใช้งานในหน้า Dashboard

```tsx
import { useEffect, useState } from "react";
import { getVehicleSummary } from "../services/dashboardApi";

export default function Dashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const result = await getVehicleSummary({
          cameraId: 1,
          from: "2026-07-21T00:00:00Z",
          to: "2026-07-21T23:59:59Z",
        });
        setData(result);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div>Loading...</div>;
  if (!data) return <div>No data</div>;

  return (
    <div>
      <h2>Vehicle Summary</h2>
      <p>Total: {data.total}</p>
      <p>IN: {data.in}</p>
      <p>OUT: {data.out}</p>
    </div>
  );
}
```

## 8) Reverse Proxy ที่แนะนำ (Frontend -> API)

ถ้าใช้ Nginx ที่เครื่อง Frontend (192.168.0.136):

```nginx
location /api/ {
  proxy_pass http://192.168.0.139:8000/api/;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

จากนั้น Frontend ใช้:

- `VITE_API_BASE_URL=/api`

ข้อดี: ไม่ติด CORS และย้าย endpoint ง่าย

## 9) Checklist ก่อนขึ้นระบบจริง

- [ ] API บน `192.168.0.139` เปิดใช้งานและเข้าถึงได้จาก `192.168.0.136`
- [ ] CORS allow origin ถูกต้อง
- [ ] API response เป็น JSON และมี timezone ชัดเจน (แนะนำ UTC)
- [ ] มี health check endpoint เช่น `GET /api/health`
- [ ] Frontend ตั้ง `VITE_API_BASE_URL` ถูก env
- [ ] มี loading / error state ในทุกหน้า dashboard

---

หากต้องการ ผมสามารถสร้าง template ไฟล์ `src/services/dashboardApi.ts` และ `src/pages/Dashboard.tsx` ให้พร้อมใช้งานกับ React + Vite ต่อได้ทันที
