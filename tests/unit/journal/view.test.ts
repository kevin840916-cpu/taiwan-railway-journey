import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW, parseView, resolveView, VIEWS } from "@/domain/journal/view";

const ME = "user-me";
const PARTNER = "user-partner";

describe("足跡視角（BR-51～53）", () => {
  it("預設視角是兩人共同（BR-53）", () => {
    expect(DEFAULT_VIEW).toBe("joint");
  });

  it("parseView 只接受四種視角", () => {
    for (const v of VIEWS) expect(parseView(v)).toBe(v);
    expect(parseView("both")).toBeNull();
    expect(parseView(undefined)).toBeNull();
    expect(parseView(["me"])).toBeNull();
  });

  describe("兩位成員", () => {
    const members = [PARTNER, ME];

    it("我的：只有我，任一參與即可", () => {
      expect(resolveView("me", ME, members)).toEqual({ users: [ME], mode: "any", fallback: false });
    });

    it("另一半的：只有對方", () => {
      expect(resolveView("partner", ME, members)).toEqual({
        users: [PARTNER],
        mode: "any",
        fallback: false,
      });
    });

    it("任一人：兩人，任一參與即可", () => {
      expect(resolveView("any", ME, members)).toEqual({
        users: [ME, PARTNER],
        mode: "any",
        fallback: false,
      });
    });

    it("兩人共同：兩人都必須是參與者（BR-52）", () => {
      expect(resolveView("joint", ME, members)).toEqual({
        users: [ME, PARTNER],
        mode: "all",
        fallback: false,
      });
    });
  });

  describe("空間只有自己（另一半尚未加入）", () => {
    it.each(["joint", "partner", "any"] as const)("%s 改用我的並標示 fallback", (view) => {
      expect(resolveView(view, ME, [ME])).toEqual({ users: [ME], mode: "any", fallback: true });
    });

    it("我的不需要 fallback", () => {
      expect(resolveView("me", ME, [ME])).toEqual({ users: [ME], mode: "any", fallback: false });
    });
  });
});
