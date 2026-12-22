import { describe, expect, it } from "vitest";
import { formatFuzzyDate, fromStoredDate, taipeiToday, toStoredDate } from "@/domain/journal/dates";

const TODAY = "2026-12-15";

describe("taipeiToday", () => {
  it("以台北時間計算（UTC 16:30 已是台北隔天）", () => {
    expect(taipeiToday(new Date("2026-12-14T16:30:00Z"))).toBe("2026-12-15");
    expect(taipeiToday(new Date("2026-12-14T15:30:00Z"))).toBe("2026-12-14");
  });

  it("昨天", () => {
    expect(taipeiToday(new Date("2026-03-01T01:00:00Z"), -1)).toBe("2026-02-28");
  });
});

describe("toStoredDate（BR-61）", () => {
  it("只記得年份：存成該年 1 月 1 日並保留精度", () => {
    expect(toStoredDate({ precision: "year", value: "2015" }, TODAY)).toEqual({
      date: "2015-01-01",
      precision: "year",
    });
  });

  it("只記得年月：存成該月 1 日", () => {
    expect(toStoredDate({ precision: "month", value: "2015-03" }, TODAY)).toEqual({
      date: "2015-03-01",
      precision: "month",
    });
  });

  it("日期不詳不存日期", () => {
    expect(toStoredDate({ precision: "unknown", value: null }, TODAY)).toEqual({
      date: null,
      precision: "unknown",
    });
  });

  it("本月與今年仍可只記得年月或年份", () => {
    expect(toStoredDate({ precision: "month", value: "2026-12" }, TODAY)?.date).toBe("2026-12-01");
    expect(toStoredDate({ precision: "year", value: "2026" }, TODAY)?.date).toBe("2026-01-01");
  });

  it.each([
    ["未來日期", { precision: "day", value: "2026-12-16" }],
    ["不存在的日期", { precision: "day", value: "2026-02-30" }],
    ["格式與精度不符", { precision: "day", value: "2026-02" }],
    ["月份超出範圍", { precision: "month", value: "2026-13" }],
    ["太早", { precision: "year", value: "1899" }],
    ["空值", { precision: "day", value: null }],
  ] as const)("%s 不接受", (_label, input) => {
    expect(toStoredDate(input, TODAY)).toBeNull();
  });
});

describe("顯示與還原", () => {
  it("依精度顯示", () => {
    expect(formatFuzzyDate("2015-01-01", "year")).toBe("2015 年");
    expect(formatFuzzyDate("2015-03-01", "month")).toBe("2015 年 3 月");
    expect(formatFuzzyDate("2015-03-05", "day")).toBe("2015 年 3 月 5 日");
    expect(formatFuzzyDate(null, "unknown")).toBe("日期不詳");
  });

  it("資料庫值還原成表單值", () => {
    expect(fromStoredDate("2015-03-01", "month")).toEqual({ precision: "month", value: "2015-03" });
    expect(fromStoredDate("2015-01-01", "year")).toEqual({ precision: "year", value: "2015" });
    expect(fromStoredDate(null, "unknown")).toEqual({ precision: "unknown", value: null });
  });
});
