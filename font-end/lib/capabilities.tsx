"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useAuth } from "./auth";
import { useApi } from "./use-api";
import { DETECTION_TYPES } from "./domains";

export type Capabilities = {
  eventTypes: string[];
  taskTypes: string[];
  directionTypes: string[];
  subusers: boolean;
};
export function normalizeCapabilities(value: unknown): Capabilities {
  if (!value || typeof value !== "object")
    throw Error("ข้อมูลความสามารถของระบบไม่ถูกต้อง");
  const row = value as Record<string, unknown>;
  const known = DETECTION_TYPES.map((d) => d.key as string);
  const list = (key: string) => {
    const items = row[key];
    if (
      !Array.isArray(items) ||
      items.some((item) => typeof item !== "string" || !known.includes(item))
    )
      throw Error("ข้อมูลความสามารถของระบบไม่ถูกต้อง");
    return [...new Set(items)] as string[];
  };
  const eventTypes = list("eventTypes"),
    taskTypes = list("taskTypes"),
    directionTypes = list("directionTypes");
  if (
    !eventTypes.length ||
    directionTypes.some((kind) => !eventTypes.includes(kind)) ||
    typeof row.subusers !== "boolean"
  )
    throw Error("ข้อมูลความสามารถของระบบไม่ถูกต้อง");
  return { eventTypes, taskTypes, directionTypes, subusers: row.subusers };
}
type State = ReturnType<typeof useApi<Capabilities>>;
const DatabaseContext = createContext<State | null>(null);
export function DatabaseProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const state = useApi(
    auth.user && !auth.user.must_change_password ? "/api/capabilities" : null,
    normalizeCapabilities,
    60000,
  );
  return (
    <DatabaseContext.Provider value={state}>
      {children}
    </DatabaseContext.Provider>
  );
}
export function useCapabilities() {
  const state = useContext(DatabaseContext);
  if (!state) throw Error("DatabaseProvider is missing");
  return state;
}
