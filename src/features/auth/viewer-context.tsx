"use client";

import { createContext, use, type ReactNode } from "react";

/** 傳給瀏覽器的目前使用者摘要：只有畫面需要的欄位（名稱、角色、成員名單），不含 Email 或 Session。 */
export interface ViewerSummary {
  userId: string;
  displayName: string;
  role: "owner" | "member";
  workspaceName: string;
  members: Array<{ userId: string; displayName: string }>;
  defaultView: "joint" | "me" | "partner" | "any";
}

const ViewerContext = createContext<Promise<ViewerSummary> | null>(null);

export function ViewerProvider({
  viewer,
  children,
}: {
  viewer: Promise<ViewerSummary>;
  children: ReactNode;
}) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}

/** 必須放在 <Suspense> 內使用；不在 (app) 區域時回傳 null。 */
export function useViewer(): ViewerSummary | null {
  const promise = use(ViewerContext);
  return promise ? use(promise) : null;
}
