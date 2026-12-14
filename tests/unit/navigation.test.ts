import { describe, expect, it } from "vitest";
import { PRIMARY_NAV, isNavActive } from "@/lib/navigation";

describe("PRIMARY_NAV（UI_SPEC §0.1）", () => {
  it("固定五個入口，順序與規格一致", () => {
    expect(PRIMARY_NAV.map((i) => [i.href, i.label])).toEqual([
      ["/map", "探索地圖"],
      ["/lines", "鐵道路線"],
      ["/trips", "旅行日誌"],
      ["/life", "生活圖鑑"],
      ["/footprints", "我們的足跡"],
    ]);
  });

  it("探索模式：地圖與路線；回憶模式：日誌、圖鑑、足跡", () => {
    expect(PRIMARY_NAV.map((i) => i.mode)).toEqual([
      "explore",
      "explore",
      "memory",
      "memory",
      "memory",
    ]);
  });
});

describe("isNavActive", () => {
  it.each([
    ["/map", "/map", true],
    ["/map/", "/map", true],
    ["/life/cats", "/life", true],
    ["/life/cats/abc", "/life", true],
    ["/lifestyle", "/life", false],
    ["/", "/map", false],
    ["/settings", "/footprints", false],
  ])("%s 對 %s → %s", (pathname, href, expected) => {
    expect(isNavActive(pathname, href)).toBe(expected);
  });

  it("pathname 為 null 時不啟用", () => {
    expect(isNavActive(null, "/map")).toBe(false);
  });
});
