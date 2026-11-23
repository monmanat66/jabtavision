# Frontend Server Guide (192.168.0.136)

เอกสารนี้สำหรับเครื่อง Frontend เท่านั้น

- Server Role: Presentation Tier
- Server IP: `192.168.0.136`
- Framework: React + Vite
- Data Source: เรียกผ่าน API เท่านั้น (ห้ามต่อ MariaDB ตรง)

## 1) Environment

สร้างไฟล์ `.env.production` ในโปรเจกต์ React + Vite:

```bash
VITE_API_BASE_URL=http://192.168.0.139:8000/api
```

ถ้าใช้ reverse proxy (แนะนำ):

```bash
VITE_API_BASE_URL=/api
```

## 2) Service Layer ตัวอย่าง

```ts
// src/services/dashboardApi.ts
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(
    Object.entries(params).reduce((acc, [k, v]) => {
      acc[k] = String(v);
      return acc;
    }, {} as Record<string, string>)
  ).toString();

export async function getVehicleSummary(cameraId: number, from: string, to: string) {
  const url = `${API_BASE_URL}/dashboard/vehicle-summary?${qs({
    camera_id: cameraId,
    from,
    to,
  })}`;

  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
  });

  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}
```

## 3) Dashboard ตัวอย่าง

```tsx
import { useEffect, useState } from "react";
import { getVehicleSummary } from "./services/dashboardApi";

export default function Dashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const result = await getVehicleSummary(
          1,
          "2026-07-21T00:00:00Z",
          "2026-07-21T23:59:59Z"
        );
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

## 4) Reverse Proxy (Nginx) บนเครื่อง Frontend

```nginx
location /api/ {
  proxy_pass http://192.168.0.139:8000/api/;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
}
```

## 5) สิ่งที่ต้องตรวจสอบ

- Frontend เข้า API `192.168.0.139` ได้
- แสดง loading/error state ทุกหน้า
- ไม่เก็บ DB credentials ฝั่ง frontend
- ใช้ UTC ในการส่ง `from/to`
