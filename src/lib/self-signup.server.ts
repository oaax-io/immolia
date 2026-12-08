import { createHash } from "node:crypto";
import { getRequestIP } from "@tanstack/react-start/server";

export function ipHash() {
  let ip = "unknown";
  try { ip = getRequestIP({ xForwardedFor: true }) ?? "unknown"; } catch { /* ignore */ }
  return createHash("sha256").update("immolia-signup:" + ip).digest("hex");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function countAttempts(admin: any, col: "ip_hash" | "email", value: string, kind: string, sinceMs: number) {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const { count } = await admin.from("self_signup_attempts").select("id", { count: "exact", head: true })
    .eq(col, value).eq("kind", kind).gte("created_at", since);
  return count ?? 0;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function logAttempt(admin: any, row: { kind: string; ip_hash: string; email?: string | null; outcome: string }) {
  await admin.from("self_signup_attempts").insert(row);
}
