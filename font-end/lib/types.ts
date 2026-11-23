export type DetectionEvent = {
  id: string;
  counted_at: string;
  camera_name: string;
  vehicle_type: string;
  direction: "in" | "out" | null;
  confidence: number | null;
  plate_text: string;
  plate_province: string;
  gender: string;
  vehicle_color: string;
  vehicle_model: string;
  [key: string]: unknown;
};
export type Event = DetectionEvent;
export type Counts = { in: number; out: number; total: number };
export type Summary = {
  type: string;
  range: string;
  updatedAt: string;
  dataRange?: { from: string | null; to: string | null };
  inCount: number;
  outCount: number;
  neutral: number;
  total: number;
  series: (Counts & { label: string })[];
  byType: (Counts & { type: string })[];
  perCamera: (Counts & { cameraName: string })[];
  recent: DetectionEvent[];
  cameras: string[];
};
export type Camera = {
  id: string;
  name: string;
  location: string;
  enabled: boolean;
  status: string;
  rtsp_url?: string;
  description?: string;
  line_x_percent?: number;
  line_position_percent?: number;
  process_every?: number;
  confidence?: number;
  imgsz?: number;
  created_at?: string;
  updated_at?: string;
};
export type CameraTask = {
  id?: string;
  created_at?: string;
  updated_at?: string;
  camera_id: string;
  task_type: string;
  enabled: boolean;
  config: Record<string, unknown>;
};

export type ModelChoice = {
  id: string;
  model_name: string;
  model_version: string;
  task_type: string;
  enabled: boolean;
  is_default: boolean;
  framework: string;
  device: string;
  imgsz: number;
  confidence: number;
};
export type ModelAssignment = {
  id: string;
  camera_task_id: string;
  model_id: string;
  enabled: boolean;
  priority: number;
  config: Record<string, unknown>;
  model_name: string;
  model_version: string;
  model_enabled: boolean;
  assigned_at: string;
  updated_at: string;
};
export type TaskModels = {
  assignments: ModelAssignment[];
  models: ModelChoice[];
};
