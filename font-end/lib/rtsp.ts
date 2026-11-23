export type Stream = "main" | "sub";
type Brand = {
  label: string;
  hint: string;
  path?: (channel: number, stream: Stream) => string;
};
export const rtspBrands = {
  hikvision: {
    label: "Hikvision",
    hint: "Main = 1 · Sub = 2 (ช่อง 6: 601 / 602)",
    path: (c, s) => `/Streaming/Channels/${c * 100 + (s === "main" ? 1 : 2)}`,
  },
  hilook: {
    label: "HiLook",
    hint: "Main = 1 · Sub = 2 · ตรวจสอบคู่มือรุ่นที่ใช้",
    path: (c, s) => `/Streaming/Channels/${c * 100 + (s === "main" ? 1 : 2)}`,
  },
  dahua: {
    label: "Dahua",
    hint: "Main: subtype=0 · Sub: subtype=1",
    path: (c, s) =>
      `/cam/realmonitor?channel=${c}&subtype=${s === "main" ? 0 : 1}`,
  },
  imou: {
    label: "IMOU",
    hint: "บางรุ่นใช้รูปแบบ Dahua (Main=0 / Sub=1) หากใช้ไม่ได้ให้ใส่ URL ตามคู่มือ",
    path: (c, s) =>
      `/cam/realmonitor?channel=${c}&subtype=${s === "main" ? 0 : 1}`,
  },
  uniview: {
    label: "Uniview (UNV)",
    hint: "NVR: Main=s0 · Sub=s1 · IPC บางรุ่นใช้ /media/video1 และ /media/video2",
    path: (c, s) => `/unicast/c${c}/s${s === "main" ? 0 : 1}/live`,
  },
  reolink: {
    label: "Reolink",
    hint: "Main=main · Sub=sub · ช่องแรก 01; บางรุ่นต้องเปิด RTSP ก่อน",
    path: (c, s) => `/Preview_${String(c).padStart(2, "0")}_${s}`,
  },
  tvt: {
    label: "TVT",
    hint: "รูปแบบขึ้นกับรุ่น กรุณาระบุ Path ตามคู่มือ หรือใช้ URL โดยตรง",
  },
  xm: {
    label: "XM / XMEye",
    hint: "รูปแบบขึ้นกับรุ่นและเฟิร์มแวร์ กรุณาระบุ Path ตามคู่มือ หรือใช้ URL โดยตรง",
  },
  other: {
    label: "Other / Custom",
    hint: "ใช้ URL เต็มตามคู่มือกล้อง ระบบจะไม่เปลี่ยน Path หรือเลขสตรีม",
  },
} satisfies Record<string, Brand>;
export type BrandId = keyof typeof rtspBrands;
export type ConnectionDraft = {
  brandSelected?: boolean;
  brand: BrandId;
  mode: "form" | "url";
  host: string;
  port: string;
  username: string;
  password: string;
  channel: string;
  stream: Stream;
  path: string;
  manual: string;
};
export function initialConnection(editing: boolean): ConnectionDraft {
  return {
    brand: "hikvision",
    mode: editing ? "url" : "form",
    host: "",
    port: "554",
    username: "",
    password: "",
    channel: "1",
    stream: "sub",
    path: "",
    manual: "",
  };
}
export function validateRtsp(value: string): string {
  try {
    const url = new URL(value);
    if (
      !/^rtsps?:$/.test(url.protocol) ||
      !url.hostname ||
      url.hash ||
      /\s/.test(value) ||
      value.length > 2048
    )
      throw Error();
    if (url.port && (+url.port < 1 || +url.port > 65535)) throw Error();
    return value;
  } catch {
    throw Error("กรุณาระบุ RTSP URL ที่ถูกต้อง (rtsp:// หรือ rtsps://) พอร์ต 1–65535");
  }
}
export function buildRtsp(d: ConnectionDraft): string {
  if (d.mode === "url" || d.brand === "other")
    return d.manual.trim() ? validateRtsp(d.manual.trim()) : "";
  const host = d.host.trim();
  if (!host || /[\s/@?#\\]/.test(host))
    throw Error("ระบุ Host / IP เท่านั้น ไม่ต้องใส่ rtsp:// หรือ Path");
  const authority =
    host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  if (!/^\d+$/.test(d.port) || +d.port < 1 || +d.port > 65535)
    throw Error("พอร์ตต้องเป็นจำนวนเต็ม 1–65535");
  if (
    !/^\d+$/.test(d.channel) ||
    +d.channel < 1 ||
    !Number.isSafeInteger(+d.channel) ||
    +d.channel > Math.floor(Number.MAX_SAFE_INTEGER / 100)
  )
    throw Error("ช่องกล้องต้องเป็นจำนวนเต็มเริ่มที่ 1");
  const brand: Brand = rtspBrands[d.brand];
  const path = d.path.trim() || brand.path?.(+d.channel, d.stream);
  if (
    !path ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\s#\\]/.test(path)
  )
    throw Error("ระบุ Path ที่ขึ้นต้นด้วย / ตามคู่มือของรุ่นนี้");
  if (d.password && !d.username) throw Error("กรุณาระบุชื่อผู้ใช้เมื่อใส่รหัสผ่าน");
  const auth = d.username
    ? `${encodeURIComponent(d.username)}:${encodeURIComponent(d.password)}@`
    : "";
  return validateRtsp(`rtsp://${auth}${authority}:${+d.port}${path}`);
}
export function maskedRtsp(value: string): string {
  // Custom paths/query strings may also contain passwords: never preview them.
  const url = new URL(value);
  return `${url.protocol}//${url.username || url.password ? "***:***@" : ""}${url.host}/…`;
}
