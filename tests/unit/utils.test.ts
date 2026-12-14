import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn（專案設定）", () => {
  it("自訂字級 text-nav 不會被文字顏色覆蓋", () => {
    expect(cn("text-nav text-muted-foreground")).toBe("text-nav text-muted-foreground");
    expect(cn("text-nav text-sm")).toBe("text-sm");
  });
});
