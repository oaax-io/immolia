/**
 * Selbst-Registrierung (neue eigene Firma). Teammitglieder kommen weiterhin nur per Einladung.
 * Konto: E-Mail-Bestätigung Pflicht. Firma: erst nach Bestätigung bzw. OAuth, nur ohne Mitgliedschaft,
 * über den gemeinsamen Provisioning-Kern (self_signup_create_tenant → _immolia_create_tenant_core).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { registerSchema, LIMITS, withinLimit } from "./self-signup";

const HOUR = 3600_000;

export type RegisterResult = { ok: true } | { ok: false; reason: "rate_limited" | "failed" | "invalid" };

export const registerAccount = createServerFn({ method: "POST" })
  .validator((d: unknown) => registerSchema.parse(d))
  .handler(async ({ data }): Promise<RegisterResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ipHash, countAttempts, logAttempt } = await import("./self-signup.server");
    const ip = ipHash();
    // Honeypot: Bots erhalten scheinbar Erfolg, nichts wird angelegt.
    if (data.website && data.website.trim() !== "") {
      await logAttempt(supabaseAdmin, { kind: "account", ip_hash: ip, email: data.email, outcome: "honeypot" });
      return { ok: true };
    }
    const [byIp, byMail] = await Promise.all([
      countAttempts(supabaseAdmin, "ip_hash", ip, "account", HOUR),
      countAttempts(supabaseAdmin, "email", data.email, "account", HOUR),
    ]);
    if (!withinLimit(byIp, LIMITS.accountPerIpHour) || !withinLimit(byMail, LIMITS.accountPerEmailHour)) {
      return { ok: false, reason: "rate_limited" };
    }
    const origin = new URL(data.redirectOrigin).origin;
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await anon.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        emailRedirectTo: `${origin}/auth`,
        data: {
          full_name: `${data.firstName} ${data.lastName}`,
          first_name: data.firstName, last_name: data.lastName,
          company_name: data.company, phone: data.phone || null,
          terms_accepted_at: new Date().toISOString(), self_signup: true,
        },
      },
    });
    await logAttempt(supabaseAdmin, { kind: "account", ip_hash: ip, email: data.email, outcome: error ? "error" : "ok" });
    if (error) {
      console.error("self signup failed", error.message.slice(0, 200));
      if (/rate|too many/i.test(error.message)) return { ok: false, reason: "rate_limited" };
      // Bereits registrierte Adressen nicht offenlegen.
      if (/already|registered|exists/i.test(error.message)) return { ok: true };
      return { ok: false, reason: "failed" };
    }
    return { ok: true };
  });

export const checkSignupSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ slug: z.string().max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: r, error } = await (supabaseAdmin.rpc as any)("_immolia_check_subdomain", { _slug: data.slug });
    if (error) return { status: "invalid" as const };
    return { status: r as "available" | "taken" | "reserved" | "invalid" };
  });

export type CreateTenantSelfResult =
  | { ok: true; agencyId: string }
  | { ok: false; reason: "already_member" | "email_not_confirmed" | "slug_taken" | "slug_reserved" | "slug_invalid" | "invalid" | "rate_limited" | "failed" };

export const createOwnTenant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({
    company: z.string().trim().min(2).max(120),
    slug: z.string().trim().toLowerCase().min(2).max(40),
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
  }).parse(d))
  .handler(async ({ data, context }): Promise<CreateTenantSelfResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { ipHash, countAttempts, logAttempt } = await import("./self-signup.server");
    const ip = ipHash();
    if (!withinLimit(await countAttempts(supabaseAdmin, "ip_hash", ip, "tenant", 24 * HOUR), LIMITS.tenantPerIpDay)) {
      return { ok: false, reason: "rate_limited" };
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: r, error } = await (supabaseAdmin.rpc as any)("self_signup_create_tenant", {
      _user_id: context.userId, _company: data.company, _slug: data.slug, _first_name: data.firstName, _last_name: data.lastName,
    });
    await logAttempt(supabaseAdmin, { kind: "tenant", ip_hash: ip, email: null, outcome: error ? "error" : "ok" });
    if (error) {
      const m = error.message ?? "";
      for (const k of ["already_member", "email_not_confirmed", "slug_taken", "slug_reserved", "slug_invalid"] as const) {
        if (m.includes(k)) return { ok: false, reason: k };
      }
      if (/invalid_/.test(m)) return { ok: false, reason: "invalid" };
      console.error("self tenant failed", m.slice(0, 200));
      return { ok: false, reason: "failed" };
    }
    return { ok: true, agencyId: (r as { agency_id: string }).agency_id };
  });
