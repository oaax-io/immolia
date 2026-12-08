// Direkter Kauf von der Website: ?plan=solo|team|business&cycle=monthly|yearly
export const OFFER_PLANS = ["solo", "team", "business"] as const;
export type OfferPlan = (typeof OFFER_PLANS)[number];
export type BillingCycle = "monthly" | "yearly";
export type PlanIntent = { plan: OfferPlan; cycle: BillingCycle };

const STORAGE_KEY = "immolia.planIntent";

export function parsePlanIntent(plan: unknown, cycle: unknown): PlanIntent | null {
  if (typeof plan !== "string" || !(OFFER_PLANS as readonly string[]).includes(plan)) return null;
  // Ungültiger Zyklus wird ignoriert (monatlich)
  return { plan: plan as OfferPlan, cycle: cycle === "yearly" ? "yearly" : "monthly" };
}

export function isBillingCycle(v: unknown): v is BillingCycle {
  return v === "monthly" || v === "yearly";
}

/** Erste Abbuchung erst nach laufender interner Testphase; sonst sofort (null). Stripe verlangt ≥ 48 h Abstand. */
export function stripeTrialEndUnix(trialEndIso: string | null | undefined, now = Date.now()): number | null {
  if (!trialEndIso) return null;
  const t = new Date(trialEndIso).getTime();
  if (!Number.isFinite(t) || t - now < 48 * 3600 * 1000) return null;
  return Math.floor(t / 1000);
}

export function saveIntent(i: PlanIntent) {
  try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(i)); localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...i, at: Date.now() })); } catch { /* ignore */ }
}
export function readIntent(): PlanIntent | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (v.at && Date.now() - v.at > 7 * 24 * 3600 * 1000) { clearIntent(); return null; }
    return parsePlanIntent(v.plan, v.cycle);
  } catch { return null; }
}
export function clearIntent() {
  try { sessionStorage.removeItem(STORAGE_KEY); localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
}
