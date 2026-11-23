"use client";
import Link from "next/link";
import { RefreshCw } from "@/components/Icons";
import { EmptyState } from "@/components/ui/Feedback";
export default function ErrorPage({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <section className="panel">
      <EmptyState
        title="เกิดข้อผิดพลาดระหว่างแสดงผล"
        description="ลองโหลดหน้านี้อีกครั้ง ข้อมูลที่บันทึกไว้จะยังอยู่"
        action={
          <div className="heading-actions">
            <button className="button button-primary" onClick={retry}>
              <RefreshCw size={16} />
              โหลดอีกครั้ง
            </button>
            <Link className="button" href="/summary">
              กลับภาพรวม
            </Link>
          </div>
        }
      />
    </section>
  );
}
