import { describe, expect, it } from "vitest";
import { isPublicPath, safeNextPath } from "@/lib/public-paths";

describe("isPublicPath（不需登入的路徑，ROUTES §1）", () => {
  it.each(["/login", "/invite/abc", "/api/health"])("%s 公開", (p) => {
    expect(isPublicPath(p)).toBe(true);
  });

  it.each([
    "/",
    "/map",
    "/lines",
    "/settings",
    "/invite",
    "/login/x",
    "/api/me/station-status",
    "/loginx",
  ])("%s 需要登入", (p) => {
    expect(isPublicPath(p)).toBe(false);
  });
});

describe("safeNextPath（登入後導回，防開放式重新導向）", () => {
  it("接受站內相對路徑與查詢字串", () => {
    expect(safeNextPath("/lines")).toBe("/lines");
    expect(safeNextPath("/map?view=me")).toBe("/map?view=me");
  });

  it.each([
    ["外部網址", "https://evil.example"],
    ["協定相對網址", "//evil.example"],
    ["反斜線", "/\\evil.example"],
    ["非斜線開頭", "map"],
    ["空字串", ""],
    ["登入頁本身", "/login"],
    ["登入頁加參數", "/login?next=/map"],
    ["邀請頁", "/invite/abc"],
  ])("%s 改用預設", (_label, value) => {
    expect(safeNextPath(value)).toBe("/map");
  });

  it("非字串改用指定的預設值", () => {
    expect(safeNextPath(undefined, "/settings")).toBe("/settings");
    expect(safeNextPath(["/lines"])).toBe("/map");
  });
});
