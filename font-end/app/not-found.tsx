import Link from "next/link";
import { EmptyState } from "@/components/ui/Feedback";
export default function NotFound() {
  return (
    <section className="panel">
      <EmptyState
        title="ไม่พบหน้าที่คุณกำลังมองหา"
        description="ลิงก์อาจเปลี่ยนไป เลือกเมนูด้านข้างหรือกลับไปที่ภาพรวม"
        action={
          <Link className="button button-primary" href="/summary">
            กลับภาพรวม
          </Link>
        }
      />
    </section>
  );
}
