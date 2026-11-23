"use client";

import { ToastProvider } from "@/components/ui/Toast";
import CamerasManager from "@/components/cameras/CamerasManager";

export default function CamerasPage() {
  return (
    <ToastProvider>
      <CamerasManager />
    </ToastProvider>
  );
}
