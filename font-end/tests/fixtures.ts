export const cameras = [
  {
    id: "1",
    name: "ประตูทางเข้าหลัก",
    location: "อาคาร A · ชั้น 1",
    enabled: true,
    status: "online",
  },
  {
    id: "2",
    name: "ลานจอดรถ",
    location: "อาคาร B",
    enabled: true,
    status: "offline",
  },
  {
    id: "3",
    name: "ทางออกด้านหลัง",
    location: "โซน C",
    enabled: false,
    status: "unknown",
  },
];
export const events = Array.from({ length: 20 }, (_, i) => ({
  id: i + 1,
  counted_at: `2026-11-16T${String(8 + Math.floor(i / 6)).padStart(2, "0")}:${String((i % 6) * 10).padStart(2, "0")}:00Z`,
  camera_name: i % 2 ? "ลานจอดรถ" : "ประตูทางเข้าหลัก",
  vehicle_type: i % 3 ? "รถยนต์" : "รถจักรยานยนต์",
  direction: i % 2 ? "out" : "in",
  confidence: 0.91 + (i % 5) / 100,
  plate_text: `กข ${1000 + i}`,
  plate_province: "กรุงเทพมหานคร",
}));
export const summary = {
  type: "vehicle_count",
  range: "day",
  updatedAt: "2026-11-16T09:30:00Z",
  inCount: 1248,
  outCount: 986,
  neutral: 81,
  total: 2315,
  series: Array.from({ length: 24 }, (_, i) => ({
    label: `${String(i).padStart(2, "0")}:00`,
    in: Math.round(10 + Math.sin(i * 0.7) ** 2 * 95),
    out: Math.round(8 + Math.cos(i * 0.5) ** 2 * 60),
    total: Math.round(
      30 + Math.sin(i * 0.7) ** 2 * 95 + Math.cos(i * 0.5) ** 2 * 60,
    ),
  })),
  byType: [
    { type: "รถยนต์", in: 812, out: 701, total: 1550 },
    { type: "รถจักรยานยนต์", in: 280, out: 201, total: 512 },
    { type: "รถบรรทุก", in: 100, out: 60, total: 171 },
    { type: "รถโดยสาร", in: 56, out: 24, total: 82 },
  ],
  perCamera: [
    { cameraName: "ประตูทางเข้าหลัก", in: 800, out: 400, total: 1250 },
    { cameraName: "ลานจอดรถ", in: 448, out: 586, total: 1065 },
  ],
  recent: events,
  cameras: cameras.map((c) => c.name),
};
