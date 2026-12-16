import "server-only";
import { createHash, randomBytes } from "node:crypto";

// 邀請 token：32 位元組隨機值（base64url 43 字元）。資料庫只存 sha256 雜湊（SECURITY §2）。
export const INVITE_TTL_DAYS = 7;

export function newInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
