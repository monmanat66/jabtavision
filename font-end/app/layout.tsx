import type { Metadata } from "next";
import { DatabaseProvider } from "@/lib/capabilities";
import { AuthProvider } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import "./globals.css";
import "./glassy.css";
export const metadata: Metadata = {
  title: {
    default: "JabtaVision · Monitoring workspace",
    template: "%s | JabtaVision",
  },
  description: "ระบบวิเคราะห์และติดตามเหตุการณ์จากกล้องวงจรปิด",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){var t='light';try{if(localStorage.getItem('jabtavision-theme')==='dark')t='dark';}catch(e){}document.documentElement.dataset.theme=t;})();`,
          }}
        />
      </head>
      <body>
        <AuthProvider enabled={process.env.AUTH_ENABLED === "1"}>
          <DatabaseProvider>
            <AppShell>{children}</AppShell>
          </DatabaseProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
