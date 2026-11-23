import DashboardView from "@/components/DashboardView";
import { DOMAINS } from "@/lib/domains";

export default function Page() {
  return <DashboardView domain={DOMAINS.vehicle_color} />;
}
