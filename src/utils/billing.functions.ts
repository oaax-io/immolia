import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_EXTRA_SEATS, minExtraSeats } from "@/lib/extra-seats";
import { isBillingCycle, stripeTrialEndUnix, type BillingCycle } from "@/lib/plan-offer";
import { type StripeEnv, createStripeClient, getStripeErrorMessage } from "@/lib/stripe.server";

type Result<T> = T | { error: string };
const KEY_RE = /^[a-zA-Z0-9_-]+$/;
const extraUserLookupKey = (c: BillingCycle) => (c === "yearly" ? "immolia_extra_user_yearly" : "immolia_extra_user_monthly");
const EXTRA_USER_KEYS = new Set(["immolia_extra_user_monthly", "immolia_extra_user_yearly"]);

/** Firma immer serverseitig: aktive Firma des Aufrufers, nur Inhaber/Admin. */
async function resolveBillingAgency(supabase: any): Promise<string> {
  const { data: agencyId } = await supabase.rpc("current_agency_id");
  if (!agencyId) throw new Error("Keine aktive Firma ausgewählt");
  const { data: ok } = await supabase.rpc("is_agency_owner_or_admin", { _agency_id: agencyId });
  if (!ok) throw new Error("Nur Inhaber oder Admin können die Abrechnung verwalten");
  return agencyId as string;
}

/** Genau ein Stripe-Kunde pro Firma und Umgebung, gespeichert nur serverseitig. */
async function getOrCreateAgencyCustomer(
  stripe: ReturnType<typeof createStripeClient>,
  agencyId: string,
  env: StripeEnv,
  email?: string,
): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  const { data: row } = await admin
    .from("stripe_customers")
    .select("stripe_customer_id")
    .eq("agency_id", agencyId)
    .eq("environment", env)
    .maybeSingle();
  if (row?.stripe_customer_id) return row.stripe_customer_id;

  const { data: agency } = await admin.from("agencies").select("name").eq("id", agencyId).maybeSingle();
  const created = await stripe.customers.create(
    {
      ...(email && { email }),
      ...(agency?.name && { name: agency.name }),
      metadata: { agencyId },
    },
    { idempotencyKey: `agency-customer:${agencyId}:${env}` },
  );
  const { error } = await admin
    .from("stripe_customers")
    .insert({ agency_id: agencyId, environment: env, stripe_customer_id: created.id });
  if (error) {
    // Gleichzeitiger Aufruf: vorhandenen Eintrag verwenden
    const { data: again } = await admin
      .from("stripe_customers")
      .select("stripe_customer_id")
      .eq("agency_id", agencyId)
      .eq("environment", env)
      .maybeSingle();
    if (again?.stripe_customer_id) return again.stripe_customer_id;
    throw error;
  }
  return created.id;
}

export const createPlanCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { planKey: string; cycle?: BillingCycle; returnUrl: string; environment: StripeEnv }) => {
    if (!KEY_RE.test(d.planKey)) throw new Error("Invalid plan");
    if (d.cycle !== undefined && !isBillingCycle(d.cycle)) throw new Error("Invalid cycle");
    if (d.environment !== "sandbox" && d.environment !== "live") throw new Error("Invalid env");
    return d;
  })
  .handler(async ({ data, context }): Promise<Result<{ clientSecret: string }>> => {
    try {
      const supabase = context.supabase as any;
      const agencyId = await resolveBillingAgency(supabase);
      // Katalog ist nur für die Plattform lesbar: Preis serverseitig nach Firmenprüfung lesen
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: plan } = await (supabaseAdmin as any)
        .from("plans")
        .select("stripe_price_key, stripe_price_key_yearly, status, is_custom")
        .eq("key", data.planKey)
        .maybeSingle();
      const cycle: BillingCycle = data.cycle ?? "monthly";
      const lookupKey = cycle === "yearly" ? plan?.stripe_price_key_yearly : plan?.stripe_price_key;
      if (!lookupKey || plan.status !== "active" || plan.is_custom) {
        return { error: "Dieser Plan kann nicht online abgeschlossen werden" };
      }
      // Keine doppelte Subscription
      const { data: existing } = await (supabaseAdmin as any)
        .from("subscriptions")
        .select("id")
        .eq("agency_id", agencyId)
        .eq("environment", data.environment)
        .eq("source", "stripe")
        .in("status", ["active", "trialing", "past_due", "incomplete"])
        .limit(1);
      if (existing?.length) {
        return { error: "Diese Firma hat bereits ein Abo. Planwechsel bitte über «Abo verwalten»." };
      }
      // Kein Stripe-Abo parallel zu einem laufenden manuellen Vertrag
      const { data: manual } = await (supabaseAdmin as any)
        .from("subscriptions")
        .select("id")
        .eq("agency_id", agencyId)
        .eq("source", "internal")
        .not("billing_source", "is", null)
        .in("status", ["active", "past_due"])
        .gt("current_period_end", new Date().toISOString())
        .limit(1);
      if (manual?.length) {
        return { error: "Dieses Abonnement wird direkt mit Immolia abgerechnet. Bitte wende dich an Immolia für Änderungen." };
      }

      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [lookupKey] });
      if (!prices.data.length) return { error: "Preis nicht gefunden" };
      const { data: u } = await supabase.auth.getUser();
      const customer = await getOrCreateAgencyCustomer(stripe, agencyId, data.environment, u?.user?.email);
      const meta = { agencyId, userId: context.userId, kind: "subscription", cycle };
      // Laufende interne Testphase erhalten: erste Abbuchung erst nach deren Ende
      const { data: trial } = await (supabaseAdmin as any)
        .from("agency_trials")
        .select("trial_end")
        .eq("agency_id", agencyId)
        .order("trial_end", { ascending: false })
        .limit(1)
        .maybeSingle();
      const trialEnd = stripeTrialEndUnix(trial?.trial_end);
      // Optional: Zusatzbenutzer direkt mitbuchen (Intervall passend zum Plan)
      const seatPrices = await stripe.prices.list({ lookup_keys: [extraUserLookupKey(cycle)] });
      const seatPrice = seatPrices.data[0];
      const session = await stripe.checkout.sessions.create({
        line_items: [{ price: prices.data[0].id, quantity: 1 }],
        // Optionales Item: Kunde wählt 0–50 Zusatzbenutzer (Stripe erlaubt Menge 0 nur hier)
        ...(seatPrice && {
          optional_items: [{ price: seatPrice.id, quantity: 1, adjustable_quantity: { enabled: true, minimum: 0, maximum: MAX_EXTRA_SEATS } }],
        }),
        mode: "subscription",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer,
        metadata: meta,
        payment_method_collection: "always",
        subscription_data: { metadata: meta, ...(trialEnd && { trial_end: trialEnd }) },
      });
      return { clientSecret: session.client_secret ?? "" };
    } catch (e) {
      return { error: e instanceof Error && !(e as any).type ? e.message : getStripeErrorMessage(e) };
    }
  });

/** Öffentliche Planangaben für die Website-Kaufstrecke (keine Firmendaten). */
export const getPublicPlanOffer = createServerFn({ method: "GET" })
  .validator((d: { planKey: string }) => {
    if (!KEY_RE.test(d.planKey)) throw new Error("Invalid plan");
    return d;
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: p } = await (supabaseAdmin as any)
      .from("plans")
      .select("key, name, price_monthly, price_yearly, currency, trial_days, status, is_custom")
      .eq("key", data.planKey)
      .maybeSingle();
    if (!p || p.status !== "active" || p.is_custom) return null;
    return {
      key: p.key as string, name: p.name as string,
      priceMonthly: p.price_monthly != null ? Number(p.price_monthly) : null,
      priceYearly: p.price_yearly != null ? Number(p.price_yearly) : null,
      currency: (p.currency as string) ?? "CHF", trialDays: (p.trial_days as number) ?? 14,
    };
  });

export const createCreditTopupCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { packageKey: string; returnUrl: string; environment: StripeEnv }) => {
    if (!KEY_RE.test(d.packageKey)) throw new Error("Invalid package");
    if (d.environment !== "sandbox" && d.environment !== "live") throw new Error("Invalid env");
    return d;
  })
  .handler(async ({ data, context }): Promise<Result<{ clientSecret: string }>> => {
    try {
      const supabase = context.supabase as any;
      const agencyId = await resolveBillingAgency(supabase);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: pkg } = await (supabaseAdmin as any)
        .from("credit_packages")
        .select("key, name, stripe_price_id, status")
        .eq("key", data.packageKey)
        .maybeSingle();
      if (!pkg?.stripe_price_id || pkg.status !== "active") return { error: "Paket nicht verfügbar" };

      const stripe = createStripeClient(data.environment);
      const prices = await stripe.prices.list({ lookup_keys: [pkg.stripe_price_id] });
      if (!prices.data.length) return { error: "Preis nicht gefunden" };
      const { data: u } = await supabase.auth.getUser();
      const customer = await getOrCreateAgencyCustomer(stripe, agencyId, data.environment, u?.user?.email);
      // Eigener Einmal-Checkout: ändert das Abo nie
      const session = await stripe.checkout.sessions.create({
        line_items: [{ price: prices.data[0].id, quantity: 1 }],
        mode: "payment",
        ui_mode: "embedded_page",
        return_url: data.returnUrl,
        customer,
        payment_intent_data: { description: pkg.name },
        metadata: { agencyId, userId: context.userId, kind: "credit_topup", packageKey: pkg.key },
      });
      return { clientSecret: session.client_secret ?? "" };
    } catch (e) {
      return { error: e instanceof Error && !(e as any).type ? e.message : getStripeErrorMessage(e) };
    }
  });

export const createAgencyPortal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { returnUrl?: string; environment: StripeEnv }) => {
    if (d.environment !== "sandbox" && d.environment !== "live") throw new Error("Invalid env");
    return d;
  })
  .handler(async ({ data, context }): Promise<Result<{ url: string }>> => {
    try {
      const agencyId = await resolveBillingAgency(context.supabase as any);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await (supabaseAdmin as any)
        .from("stripe_customers")
        .select("stripe_customer_id")
        .eq("agency_id", agencyId)
        .eq("environment", data.environment)
        .maybeSingle();
      if (!row?.stripe_customer_id) return { error: "Noch keine Zahlungsdaten für diese Firma" };
      const stripe = createStripeClient(data.environment);
      const portal = await stripe.billingPortal.sessions.create({
        customer: row.stripe_customer_id,
        ...(data.returnUrl && { return_url: data.returnUrl }),
      });
      return { url: portal.url };
    } catch (e) {
      return { error: e instanceof Error && !(e as any).type ? e.message : getStripeErrorMessage(e) };
    }
  });

type SeatInfo = {
  bookable: boolean;
  reason: "ok" | "no_subscription" | "manual" | "custom_plan";
  extraSeats: number;
  planUsers: number | null;
  activeUsers: number;
  cycle: BillingCycle;
};

/** Stand der Zusatzbenutzer – Anzahl stammt nur aus dem Stripe-Abo. */
async function loadSeatState(supabase: any, agencyId: string, environment?: StripeEnv) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin = supabaseAdmin as any;
  let q = admin.from("subscriptions")
    .select("stripe_subscription_id, extra_seats, billing_period, source, billing_source, status, environment, plan_id")
    .eq("agency_id", agencyId)
    .in("status", ["active", "trialing", "past_due"])
    .order("created_at", { ascending: false }).limit(5);
  if (environment) q = q.or(`source.neq.stripe,environment.eq.${environment}`);
  const { data: subs } = await q;
  const manual = (subs ?? []).find((x: any) => x.source === "internal" && x.billing_source && x.billing_source !== "stripe");
  const sub = (subs ?? []).find((x: any) => x.source === "stripe");
  const { count } = await admin.from("agency_memberships").select("id", { count: "exact", head: true }).eq("agency_id", agencyId).eq("is_active", true);
  const { data: lim } = await supabase.rpc("agency_effective_limit", { _agency_id: agencyId, _key: "users" });
  let isCustom = false;
  const planId = sub?.plan_id ?? manual?.plan_id;
  if (planId) {
    const { data: pl } = await admin.from("plans").select("is_custom").eq("id", planId).maybeSingle();
    isCustom = !!pl?.is_custom;
  }
  return { sub, manual, isCustom, activeUsers: count ?? 0, planUsers: lim?.plan_value != null ? Number(lim.plan_value) : null };
}

export const getExtraSeats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { environment: StripeEnv }) => {
    if (d.environment !== "sandbox" && d.environment !== "live") throw new Error("Invalid env");
    return d;
  })
  .handler(async ({ data, context }): Promise<Result<SeatInfo>> => {
    try {
      const agencyId = await resolveBillingAgency(context.supabase as any);
      const st = await loadSeatState(context.supabase as any, agencyId, data.environment);
      const reason: SeatInfo["reason"] = st.manual ? "manual" : st.isCustom ? "custom_plan" : !st.sub ? "no_subscription" : "ok";
      return {
        bookable: reason === "ok",
        reason,
        extraSeats: Number(st.sub?.extra_seats ?? 0),
        planUsers: st.planUsers,
        activeUsers: st.activeUsers,
        cycle: st.sub?.billing_period === "yearly" ? "yearly" : "monthly",
      };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "Fehler" };
    }
  });

export const updateExtraSeats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: { quantity: number; environment: StripeEnv }) => {
    if (!Number.isInteger(d.quantity) || d.quantity < 0 || d.quantity > MAX_EXTRA_SEATS) throw new Error("Ungültige Anzahl");
    if (d.environment !== "sandbox" && d.environment !== "live") throw new Error("Invalid env");
    return d;
  })
  .handler(async ({ data, context }): Promise<Result<{ extraSeats: number }>> => {
    try {
      const agencyId = await resolveBillingAgency(context.supabase as any);
      const st = await loadSeatState(context.supabase as any, agencyId, data.environment);
      if (st.manual || st.isCustom) return { error: "Zusatzbenutzer werden über Immolia gebucht." };
      if (!st.sub?.stripe_subscription_id) return { error: "Zusatzbenutzer nach Abo-Abschluss buchbar." };
      const minSeats = minExtraSeats(st.activeUsers, st.planUsers ?? 0);
      if (data.quantity < minSeats) {
        return { error: `Es sind ${st.activeUsers} Benutzer aktiv. Mindestens ${minSeats} Zusatzbenutzer nötig – zuerst Benutzer deaktivieren.` };
      }
      const stripe = createStripeClient(data.environment);
      const subscription = await stripe.subscriptions.retrieve(st.sub.stripe_subscription_id);
      const seatItem = subscription.items.data.find((i) => EXTRA_USER_KEYS.has(i.price.lookup_key ?? ""));
      const opts = { proration_behavior: "create_prorations" as const };
      if (seatItem && data.quantity === 0) {
        await stripe.subscriptionItems.del(seatItem.id, opts);
      } else if (seatItem) {
        await stripe.subscriptionItems.update(seatItem.id, { quantity: data.quantity, ...opts });
      } else if (data.quantity > 0) {
        const planItem = subscription.items.data.find((i) => !EXTRA_USER_KEYS.has(i.price.lookup_key ?? ""));
        const cycle: BillingCycle = planItem?.price.recurring?.interval === "year" ? "yearly" : "monthly";
        const prices = await stripe.prices.list({ lookup_keys: [extraUserLookupKey(cycle)] });
        if (!prices.data.length) return { error: "Preis für Zusatzbenutzer nicht gefunden" };
        await stripe.subscriptionItems.create({ subscription: subscription.id, price: prices.data[0].id, quantity: data.quantity, ...opts });
      }
      // Sofort aus der Stripe-Antwort übernehmen; der Webhook gleicht danach ebenfalls ab
      const fresh = await stripe.subscriptions.retrieve(subscription.id);
      const seats = fresh.items.data.filter((i) => EXTRA_USER_KEYS.has(i.price.lookup_key ?? "")).reduce((n, i) => n + (i.quantity ?? 0), 0);
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await (supabaseAdmin as any).rpc("stripe_set_extra_seats", { _stripe_subscription_id: subscription.id, _extra_seats: seats });
      return { extraSeats: seats };
    } catch (e) {
      return { error: e instanceof Error && !(e as any).type ? e.message : getStripeErrorMessage(e) };
    }
  });
