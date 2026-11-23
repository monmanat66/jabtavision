"use client";
export type ConfigField = {
  key: string;
  label: string;
  kind?: "number" | "boolean" | "select";
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
};
export const taskFields = (type: string): ConfigField[] =>
  type === "vehicle_count"
    ? [
        { key: "confidence", label: "ความมั่นใจ", min: 0, max: 1, step: 0.0001 },
        { key: "imgsz", label: "ขนาดภาพ", min: 1, max: 8192 },
        {
          key: "process_every",
          label: "ประมวลผลทุกกี่เฟรม",
          min: 1,
          max: 1000000,
        },
        { key: "line_percent", label: "ตำแหน่งเส้นนับ (%)", min: 0, max: 100 },
        {
          key: "line_orientation",
          label: "แนวเส้นนับ",
          kind: "select",
          options: ["vertical", "horizontal", "segment"],
        },
        {
          key: "in_direction",
          label: "ทิศทางขาเข้า",
          kind: "select",
          options: [
            "LEFT_TO_RIGHT",
            "RIGHT_TO_LEFT",
            "TOP_TO_BOTTOM",
            "BOTTOM_TO_TOP",
            "NEGATIVE_TO_POSITIVE",
            "POSITIVE_TO_NEGATIVE",
          ],
        },
      ]
    : type === "people_count"
      ? [
          { key: "detect_gender", label: "ตรวจเพศ", kind: "boolean" },
          { key: "count_direction", label: "นับทิศทาง", kind: "boolean" },
        ]
      : type === "license_plate"
        ? [
            { key: "save_image", label: "บันทึกภาพ", kind: "boolean" },
            { key: "ocr_enabled", label: "อ่านตัวอักษร OCR", kind: "boolean" },
          ]
        : [];
export const modelFields: ConfigField[] = [
  {
    key: "confidence_override",
    label: "ความมั่นใจเฉพาะโมเดล",
    min: 0,
    max: 1,
    step: 0.0001,
  },
  { key: "imgsz_override", label: "ขนาดภาพเฉพาะโมเดล", min: 1, max: 8192 },
];
export function parseConfig(
  raw: string,
  fields: ConfigField[],
): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error("การตั้งค่าต้องเป็น JSON object ที่ถูกต้อง");
  }
  if (!value || Array.isArray(value) || typeof value !== "object")
    throw Error("การตั้งค่าต้องเป็น JSON object ที่ถูกต้อง");
  const config = value as Record<string, unknown>;
  for (const field of fields) {
    const v = config[field.key];
    if (v === undefined) continue;
    if (!field.kind || field.kind === "number") {
      if (
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        (field.min !== undefined && v < field.min) ||
        (field.max !== undefined && v > field.max) ||
        (field.step === undefined && !Number.isInteger(v))
      )
        throw Error(`${field.label} ต้องอยู่ระหว่าง ${field.min}–${field.max}`);
    } else if (field.kind === "boolean" && typeof v !== "boolean")
      throw Error(`${field.label} ต้องเป็น true หรือ false`);
  }
  return config;
}
export default function ConfigEditor({
  value,
  onChange,
  fields,
  label,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  fields: ConfigField[];
  label: string;
  disabled?: boolean;
}) {
  let config: Record<string, unknown> | null = null;
  try {
    const v = JSON.parse(value);
    if (v && typeof v === "object" && !Array.isArray(v)) config = v;
  } catch {}
  function update(key: string, value: unknown) {
    if (!config) return;
    const next = { ...config };
    if (value === undefined) delete next[key];
    else next[key] = value;
    onChange(JSON.stringify(next, null, 2));
  }
  return (
    <div className="config-editor">
      {!!config && !!fields.length && (
        <div className="config-fields two-fields">
          {fields.map((field) => (
            <label className="field" key={field.key}>
              {field.label}
              {field.kind === "boolean" || field.kind === "select" ? (
                <select
                  disabled={disabled}
                  value={
                    config?.[field.key] === undefined
                      ? ""
                      : String(config[field.key])
                  }
                  onChange={(e) =>
                    update(
                      field.key,
                      e.target.value === ""
                        ? undefined
                        : field.kind === "boolean"
                          ? e.target.value === "true"
                          : e.target.value,
                    )
                  }
                >
                  <option value="">ไม่กำหนด</option>
                  {field.kind === "boolean" ? (
                    <>
                      <option value="true">เปิด</option>
                      <option value="false">ปิด</option>
                    </>
                  ) : (
                    <>
                      {config?.[field.key] !== undefined &&
                        !field.options?.includes(String(config[field.key])) && (
                          <option value={String(config[field.key])}>
                            {String(config[field.key])}
                          </option>
                        )}
                      {field.options?.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              ) : (
                <input
                  type="number"
                  disabled={disabled}
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 1}
                  value={
                    config?.[field.key] === undefined
                      ? ""
                      : String(config[field.key])
                  }
                  placeholder="ไม่กำหนด"
                  onChange={(e) =>
                    update(
                      field.key,
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                    )
                  }
                />
              )}
              <small>{field.key}</small>
            </label>
          ))}
        </div>
      )}
      <label className="field config-field">
        JSON เพิ่มเติม
        <textarea
          aria-label={label}
          disabled={disabled}
          rows={4}
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <p className="footnote">
        เว้นช่องว่างเพื่อลบค่านั้นจาก config · คีย์เพิ่มเติมใน JSON จะถูกเก็บไว้
      </p>
    </div>
  );
}
