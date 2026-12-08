import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { getConfirmedAgencyId } from "@/lib/tenant-session";
import { trialDaysLeft } from "@/lib/trial";

/** Hinweisband nur für Firmen mit laufender Testphase (status trialing). */
export function TrialBanner() {
  const agencyId = getConfirmedAgencyId();
  const q = useQuery({
    queryKey: [agencyId, "trial-banner"],
    enabled: !!agencyId,
    queryFn: async () => {
      const { data } = await supabase.from("subscriptions").select("status, trial_end")
        .eq("agency_id", agencyId!).eq("status", "trialing").order("trial_end", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
    staleTime: 5 * 60_000,
  });
  if (!q.data?.trial_end) return null;
  const days = trialDaysLeft(q.data.trial_end, new Date());
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-sm" style={{ backgroundColor: "#7AF5AE", color: "#062E28" }}>
      <span className="font-medium">{days > 0 ? `Noch ${days} ${days === 1 ? "Tag" : "Tage"} Test` : "Ihre Testphase ist abgelaufen"}</span>
      <Link to="/settings/billing" className="font-semibold underline">Plan wählen</Link>
    </div>
  );
}
