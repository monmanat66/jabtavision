import ComparisonView from "@/features/comparison/ComparisonView";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "เปรียบเทียบกราฟ" };
export default function Page() {
  return <ComparisonView />;
}
