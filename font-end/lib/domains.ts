export type DomainKey =
  | "summary"
  | "vehicle_count"
  | "people_count"
  | "vehicle_model"
  | "vehicle_color"
  | "license_plate";
export type DomainConfig = {
  key: DomainKey;
  nav: string;
  title: string;
  description: string;
  href: string;
  inLabel: string;
  outLabel: string;
  totalLabel: string;
};
const entries: [DomainKey, string, string, string, string][] = [
  [
    "summary",
    "ภาพรวม",
    "ภาพรวมการตรวจจับ",
    "ทุกการเคลื่อนไหว มองเห็นได้ในที่เดียว",
    "/summary",
  ],
  [
    "vehicle_count",
    "นับยานพาหนะ",
    "การเข้า–ออกของยานพาหนะ",
    "ติดตามปริมาณการจราจรและเหตุการณ์จากกล้องของคุณ",
    "/",
  ],
  [
    "people_count",
    "ตรวจจับบุคคล",
    "การตรวจจับบุคคล",
    "ติดตามจำนวนบุคคลและทิศทางการเคลื่อนไหว",
    "/people",
  ],
  [
    "vehicle_model",
    "รุ่นยานพาหนะ",
    "วิเคราะห์รุ่นยานพาหนะ",
    "ดูสัดส่วนรุ่นรถที่ตรวจพบในแต่ละช่วงเวลา",
    "/vehicle-model",
  ],
  [
    "vehicle_color",
    "สียานพาหนะ",
    "วิเคราะห์สียานพาหนะ",
    "ค้นหาและวิเคราะห์สีของยานพาหนะที่ผ่านพื้นที่",
    "/vehicle-color",
  ],
  [
    "license_plate",
    "ป้ายทะเบียน",
    "การตรวจจับป้ายทะเบียน",
    "ค้นหาป้ายทะเบียนและจังหวัดจากเหตุการณ์ที่ตรวจพบ",
    "/license-plate",
  ],
];
export const NAV_ITEMS: DomainConfig[] = entries.map(
  ([key, nav, title, description, href]) => ({
    key,
    nav,
    title,
    description,
    href,
    inLabel: "เข้า",
    outLabel: "ออก",
    totalLabel: "การตรวจจับทั้งหมด",
  }),
);
export const DOMAINS = Object.fromEntries(
  NAV_ITEMS.map((d) => [d.key, d]),
) as Record<DomainKey, DomainConfig>;
export const DETECTION_TYPES = NAV_ITEMS.filter((d) => d.key !== "summary");
export const apiType = (key: DomainKey) => (key === "summary" ? "all" : key);
