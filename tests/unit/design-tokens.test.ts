/**
 * Design Tokens 自動檢查：
 * 1. globals.css 的品牌色與 DESIGN_SYSTEM.md 已確認的色碼一致。
 * 2. 文字與介面元件的對比度符合 WCAG 2.2 AA（文字 4.5:1、元件與焦點 3:1）。
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../src/app/globals.css", import.meta.url), "utf8");

function token(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})\\b`));
  if (!m) throw new Error(`找不到 Token --${name}`);
  return m[1].toLowerCase();
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("品牌色與狀態色（DESIGN_SYSTEM §2.1、§2.2、§2.4）", () => {
  it.each([
    ["brand-forest", "#46624f"],
    ["brand-canvas", "#f5f0e5"],
    ["brand-surface", "#fffcf6"],
    ["brand-brick", "#b66c59"],
    ["brand-gold", "#c5a46d"],
    ["brand-rail", "#547a9b"],
    ["brand-ink", "#29352f"],
    ["brand-stone", "#69746e"],
    ["brand-line", "#ded8cb"],
    ["brand-stone-strong", "#5e6862"],
    ["brand-brick-strong", "#96503f"],
    ["brand-rail-strong", "#44698a"],
    ["brand-gold-strong", "#7d6128"],
    ["status-unvisited", "#b9b9b9"],
    ["status-passed", "#d1ab59"],
    ["status-unlocked", "#64876b"],
    ["status-unlocked-strong", "#4f7356"],
    ["status-explored", "#b66c59"],
  ])("--%s = %s", (name, hex) => {
    expect(token(name)).toBe(hex);
  });

  it("沒有暗色模式區塊（D-24）", () => {
    expect(css).not.toMatch(/^\s*\.dark\s*\{/m);
  });
});

describe("對比度（WCAG 2.2 AA）", () => {
  const backgrounds = ["brand-surface", "brand-canvas"];

  it.each([
    "brand-ink",
    "brand-forest",
    "brand-stone-strong",
    "brand-brick-strong",
    "brand-rail-strong",
    "brand-gold-strong",
    "status-unlocked-strong",
  ])("文字色 --%s 在暖白與米白上 ≥ 4.5", (fg) => {
    for (const bg of backgrounds) {
      expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("主要按鈕：暖白字在森林綠上 ≥ 4.5", () => {
    expect(contrast(token("brand-surface"), token("brand-forest"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["brand-control-line", "brand-rail"])(
    "表單邊框與焦點環 --%s 在暖白與米白上 ≥ 3（WCAG 1.4.11）",
    (fg) => {
      for (const bg of backgrounds) {
        expect(contrast(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it("狀態圖示的深色填色（已解鎖、深度探索）與暖白圖案 ≥ 3", () => {
    expect(
      contrast(token("status-unlocked-strong"), token("brand-surface")),
    ).toBeGreaterThanOrEqual(3);
    expect(contrast(token("brand-brick-strong"), token("brand-surface"))).toBeGreaterThanOrEqual(3);
  });
});
