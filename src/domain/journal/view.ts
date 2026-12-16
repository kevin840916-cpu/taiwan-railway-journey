// 四種足跡視角（BR-51～53）。純函式：依成員名單把視角轉成統計函式的參數。

export const VIEWS = ["joint", "me", "partner", "any"] as const;
export type ViewKey = (typeof VIEWS)[number];

export const VIEW_LABELS: Record<ViewKey, string> = {
  joint: "兩人共同",
  me: "我的",
  partner: "另一半的",
  any: "任一人",
};

/** 視角顯示文字；「另一半的」在另一半已加入時改用其名稱。伺服器與瀏覽器都可用。 */
export function viewLabel(
  view: ViewKey,
  me: string,
  members: readonly { userId: string; displayName: string }[],
): string {
  if (view !== "partner") return VIEW_LABELS[view];
  const others = members.filter((m) => m.userId !== me);
  return others.length === 1 ? `${others[0]!.displayName}的` : VIEW_LABELS.partner;
}

/** 預設視角：兩人共同（BR-53）。 */
export const DEFAULT_VIEW: ViewKey = "joint";

export function parseView(value: unknown): ViewKey | null {
  return typeof value === "string" && (VIEWS as readonly string[]).includes(value)
    ? (value as ViewKey)
    : null;
}

export interface ViewQuery {
  users: string[];
  mode: "any" | "all";
  /** 空間只有一位成員時，需要另一半的視角無法成立，改用「我的」並在畫面說明。 */
  fallback: boolean;
}

/**
 * @param me 目前使用者
 * @param memberIds 空間全部成員（含自己）
 */
export function resolveView(view: ViewKey, me: string, memberIds: readonly string[]): ViewQuery {
  const others = memberIds.filter((id) => id !== me);
  if (others.length === 0 && view !== "me") {
    return { users: [me], mode: "any", fallback: true };
  }
  switch (view) {
    case "me":
      return { users: [me], mode: "any", fallback: false };
    case "partner":
      return { users: others, mode: "any", fallback: false };
    case "any":
      return { users: [me, ...others], mode: "any", fallback: false };
    case "joint":
      // N 人時「共同」= 所有成員皆為參與者（BR-55）。
      return { users: [me, ...others], mode: "all", fallback: false };
  }
}
