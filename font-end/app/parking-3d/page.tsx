import Parking3DViewer from "@/features/parking-3d/components/Parking3DViewer";
import type { Metadata } from "next";
export const metadata: Metadata = { title: "โมเดล 3 มิติ · มีโชคพลาซ่า" };
export default function Page() {
  return <Parking3DViewer />;
}
