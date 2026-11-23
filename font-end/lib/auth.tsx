"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ApiError,
  requestJson,
  setCsrfToken,
  REQUEST_CANCELLED,
} from "./client-api";
export type AuthUser = {
  enabled: boolean;
  id: string;
  username: string;
  name: string;
  role: string;
  role_code: string;
  permissions: string[];
  camera_ids: string[] | null;
  must_change_password: boolean;
  csrf: string;
};
const legacy: AuthUser = {
  id: "legacy",
  enabled: true,
  username: "workspace",
  name: "ผู้ใช้งานระบบ",
  role: "Super Admin",
  role_code: "super_admin",
  permissions: [
    "dashboard.view",
    "live.view",
    "reports.export",
    "cameras.manage",
    "ai.manage",
    "occupancy.manage",
    "users.manage",
  ],
  camera_ids: null,
  must_change_password: false,
  csrf: "",
};
type AuthState = {
  user: AuthUser | null;
  loading: boolean;
  enabled: boolean;
  can: (permission: string) => boolean;
  refresh: () => void;
  logout: () => Promise<void>;
};
const Context = createContext<AuthState>({
  user: legacy,
  loading: false,
  enabled: false,
  can: () => true,
  refresh: () => {},
  logout: async () => {},
});
export const useAuth = () => useContext(Context);
export function AuthProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const [user, setUser] = useState<AuthUser | null>(enabled ? null : legacy),
    [loading, setLoading] = useState(enabled),
    [version, setVersion] = useState(0);
  const router = useRouter(),
    path = usePathname();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const result = await requestJson("/api/auth/me", {
          signal: controller.signal,
        });
        if (result === REQUEST_CANCELLED || controller.signal.aborted) return;
        const next = (result as { user: AuthUser }).user;
        setUser(next);
        setCsrfToken(next.csrf);
        setLoading(false);
        if (next.must_change_password && path !== "/change-password")
          router.replace("/change-password");
        else if (path === "/login") router.replace("/summary");
      } catch {
        if (!controller.signal.aborted) {
          setUser(null);
          setCsrfToken("");
          setLoading(false);
          if (path !== "/login") router.replace("/login");
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(read, 60000);
    }
    timer = setTimeout(read, 0);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled, version, path, router]);
  async function logout() {
    try {
      await requestJson("/api/auth/logout", { method: "POST" });
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    setUser(null);
    setCsrfToken("");
    router.replace("/login");
  }
  return (
    <Context.Provider
      value={{
        user,
        loading,
        enabled,
        can: (permission) => !!user?.permissions.includes(permission),
        refresh: () => setVersion((v) => v + 1),
        logout,
      }}
    >
      {children}
    </Context.Provider>
  );
}
