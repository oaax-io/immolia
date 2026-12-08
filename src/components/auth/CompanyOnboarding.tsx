import { useEffect, useMemo, useState } from "react";
import { ImmoliaLogo } from "@/components/brand/ImmoliaLogo";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { readPendingInvite } from "@/lib/invitations";
import { suggestSlug } from "@/lib/self-signup";
import { readIntent } from "@/lib/plan-offer";
import { checkSignupSlug, createOwnTenant } from "@/lib/self-signup.functions";

const SLUG_TEXT: Record<string, string> = {
  available: "Verfügbar", taken: "Bereits vergeben", reserved: "Reserviert – bitte anderes Kürzel", invalid: "2–40 Zeichen: Kleinbuchstaben, Ziffern, Bindestrich",
};
const ERR: Record<string, string> = {
  already_member: "Ihr Konto gehört bereits zu einer Firma. Bitte neu anmelden.",
  email_not_confirmed: "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse.",
  slug_taken: "Dieses Kürzel ist bereits vergeben.", slug_reserved: "Dieses Kürzel ist reserviert.", slug_invalid: "Ungültiges Kürzel.",
  invalid: "Bitte prüfen Sie Ihre Angaben.", rate_limited: "Zu viele Versuche. Bitte später erneut versuchen.",
  failed: "Die Firma konnte nicht angelegt werden. Bitte erneut versuchen.",
};

/** Onboarding «Ihre Firma» für angemeldete Konten ohne Mitgliedschaft. */
export function CompanyOnboarding() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const meta = (user?.user_metadata ?? {}) as Record<string, string | undefined>;
  const fullName = meta.full_name || meta.name || "";
  const [company, setCompany] = useState(meta.company_name ?? "");
  const [firstName, setFirstName] = useState(meta.first_name || fullName.split(" ")[0] || "");
  const [lastName, setLastName] = useState(meta.last_name || fullName.split(" ").slice(1).join(" ") || "");
  const [slug, setSlug] = useState(suggestSlug(meta.company_name ?? ""));
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = useServerFn(checkSignupSlug);
  const create = useServerFn(createOwnTenant);

  useEffect(() => { const t = readPendingInvite(); if (t) navigate({ to: "/invite/$token", params: { token: t } }); }, [navigate]);
  useEffect(() => { if (!slugTouched) setSlug(suggestSlug(company)); }, [company, slugTouched]);
  useEffect(() => {
    if (slug.length < 2) { setSlugStatus(slug ? "invalid" : null); return; }
    let alive = true;
    const t = window.setTimeout(async () => {
      try { const r = await check({ data: { slug } }); if (alive) setSlugStatus(r.status); } catch { if (alive) setSlugStatus(null); }
    }, 350);
    return () => { alive = false; window.clearTimeout(t); };
  }, [slug, check]);

  const valid = useMemo(() => company.trim().length >= 2 && firstName.trim() && lastName.trim() && slugStatus === "available",
    [company, firstName, lastName, slugStatus]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) { setError(slugStatus !== "available" ? "Bitte ein verfügbares Kürzel wählen." : "Bitte alle Felder ausfüllen."); return; }
    setBusy(true); setError(null);
    try {
      const r = await create({ data: { company, slug, firstName, lastName } });
      if (!r.ok) { setError(ERR[r.reason] ?? ERR.failed); return; }
      await qc.cancelQueries(); qc.clear();
      const intent = readIntent();
      window.location.assign(intent ? `/settings/billing?checkout=${intent.plan}&cycle=${intent.cycle}` : "/dashboard");
    } catch { setError(ERR.failed); } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-6" style={{ backgroundColor: "#062E28" }}>
      <form onSubmit={onSubmit} noValidate className="w-full max-w-lg rounded-3xl bg-white p-8 shadow-2xl">
        <ImmoliaLogo variant="horizontal" tone="light" className="mb-5 h-8 w-auto" />
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5A726C]">Schritt 2 von 2</p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#062E28]">Ihre Firma</h1>
        <p className="mt-1 text-sm text-muted-foreground">Wir legen Ihre eigene, leere Firma an. Der Test läuft 14 Tage, ohne Kreditkarte.</p>
        <div className="mt-6 space-y-4">
          <div>
            <Label htmlFor="ob-company">Firmenname</Label>
            <Input id="ob-company" value={company} onChange={(e) => setCompany(e.target.value)} className="mt-1" placeholder="Muster Immobilien AG" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label htmlFor="ob-first">Vorname</Label><Input id="ob-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="mt-1" /></div>
            <div><Label htmlFor="ob-last">Nachname</Label><Input id="ob-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className="mt-1" /></div>
          </div>
          <div>
            <Label htmlFor="ob-slug">Kürzel (Ihre Adresse)</Label>
            <div className="mt-1 flex items-center gap-2">
              <Input id="ob-slug" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} />
              <span className="shrink-0 text-sm text-muted-foreground">.immolia.ch</span>
            </div>
            {slugStatus && <p className={`mt-1 text-xs font-medium ${slugStatus === "available" ? "text-[#062E28]" : "text-destructive"}`}>{SLUG_TEXT[slugStatus]}</p>}
          </div>
          {error && <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" size="lg" disabled={busy} className="w-full" style={{ backgroundColor: "#062E28", color: "#FFFFFF" }}>
            {busy ? "Firma wird angelegt …" : "Firma anlegen und starten"}
          </Button>
          <button type="button" onClick={async () => { await qc.cancelQueries(); qc.clear(); await signOut(); navigate({ to: "/auth", search: { mode: "signin" }, replace: true }); }}
            className="w-full text-center text-xs text-muted-foreground underline">Abmelden</button>
        </div>
      </form>
    </div>
  );
}
