import { AlertCircle, RefreshCw, Camera, Search, LoaderCircle } from "../Icons";
export function ErrorNotice({
  message,
  onRetry,
  stale = false,
}: {
  message: string;
  onRetry?: () => void;
  stale?: boolean;
}) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={21} />
      <div>
        <strong>{stale ? "ข้อมูลอาจไม่เป็นปัจจุบัน" : "ยังโหลดข้อมูลไม่ได้"}</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button className="button button-small button-white" onClick={onRetry}>
          <RefreshCw size={14} />
          ลองอีกครั้ง
        </button>
      )}
    </div>
  );
}
export function EmptyState({
  title = "ยังไม่มีข้อมูลในช่วงนี้",
  description = "ลองเปลี่ยนช่วงเวลาหรือตัวกรองเพื่อค้นหาเหตุการณ์",
  kind = "search",
  action,
}: {
  title?: string;
  description?: string;
  kind?: "search" | "camera";
  action?: React.ReactNode;
}) {
  const Icon = kind === "camera" ? Camera : Search;
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={25} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function LoadingState({ label = "กำลังโหลดข้อมูล…" }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <LoaderCircle className="spin" size={22} />
      <span>{label}</span>
    </div>
  );
}
