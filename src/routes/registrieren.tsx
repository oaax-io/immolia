import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ImmoliaLogo } from "@/components/brand/ImmoliaLogo";
import { useTenantBranding } from "@/lib/tenant-branding";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import bgNewbuild from "@/assets/login-bg-newbuild.jpg";
import { useAuth } from "@/lib/auth";
import { registerSchema, TERMS_URL, PRIVACY_URL } from "@/lib/self-signup";
import { registerAccount } from "@/lib/self-signup.functions";
import { SocialSignInButtons } from "@/components/auth/SocialSignInButtons";
import { LegalFooter } from "@/components/LegalFooter";
import { useQuery } from "@tanstack/react-query";
import { parsePlanIntent, readIntent, saveIntent, type PlanIntent } from "@/lib/plan-offer";
import { getPublicPlanOffer } from "@/utils/billing.functions";

const PRIMARY = "#062E28";
const ACCENT = "#7AF5AE";

export const Route = createFileRoute("/registrieren")({
  validateSearch: (search: Record<string, unknown>): { plan?: string; cycle?: string } => ({
    ...(typeof search["plan"] === "string" ? { plan: search["plan"] } : {}),
    ...(typeof search["cycle"] === "string" ? { cycle: search["cycle"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Registrieren – Immolia" },
      { name: "description", content: "Immolia 14 Tage kostenlos testen – ohne Kreditkarte." },
      { property: "og:title", content: "Registrieren – Immolia" },
      { property: "og:description", content: "Immolia 14 Tage kostenlos testen – ohne Kreditkarte." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RegisterPage,
});

type FieldErrors = Partial<Record<string, string>>;

function RegisterPage() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const submit = useServerFn(registerAccount);
  const [form, setForm] = useState({ company: "", firstName: "", lastName: "", email: "", password: "", phone: "", website: "" });
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const search = Route.useSearch();
  const [intent, setIntent] = useState<PlanIntent | null>(null);
  // Gewählten Plan aus der Website-Verlinkung merken (übersteht E-Mail-Bestätigung und Google/Microsoft)
  useEffect(() => {
    const fromUrl = parsePlanIntent(search.plan, search.cycle);
    if (fromUrl) saveIntent(fromUrl);
    setIntent(fromUrl ?? readIntent());
  }, [search.plan, search.cycle]);
  const fetchOffer = useServerFn(getPublicPlanOffer);
  const offerQ = useQuery({
    queryKey: ["public-plan-offer", intent?.plan],
    enabled: !!intent,
    queryFn: () => fetchOffer({ data: { planKey: intent!.plan } }),
  });
  const offer = offerQ.data;

  useEffect(() => {
    if (authLoading || !user) return;
    const i = parsePlanIntent(search.plan, search.cycle) ?? readIntent();
    if (i) navigate({ to: "/settings/billing", search: { checkout: i.plan, cycle: i.cycle } });
    else navigate({ to: "/dashboard" });
  }, [authLoading, user, navigate, search.plan, search.cycle]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const parsed = registerSchema.safeParse({ ...form, acceptTerms: accept, redirectOrigin: window.location.origin });
    if (!parsed.success) {
      const fe: FieldErrors = {};
      for (const i of parsed.error.issues) { const k = String(i.path[0]); if (!fe[k]) fe[k] = i.message; }
      setErrors(fe);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const r = await submit({ data: parsed.data });
      if (r.ok) setDone(parsed.data.email);
      else setFormError(r.reason === "rate_limited"
        ? "Zu viele Versuche. Bitte warten Sie eine Stunde und versuchen Sie es erneut."
        : "Die Registrierung ist fehlgeschlagen. Bitte versuchen Sie es erneut.");
    } catch {
      setFormError("Die Registrierung ist fehlgeschlagen. Bitte prüfen Sie Ihre Angaben.");
    } finally { setBusy(false); }
  };

  const brand = useTenantBranding();
  // Eigenes Logo erst, wenn die Firma eines gesetzt hat – sonst Immolia-Standard.
  const tenantLogo = brand.alternativeLogoUrl || brand.logoUrl;
  const field = (k: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Label htmlFor={`reg-${k}`} className="text-white">{label}</Label>
      <Input id={`reg-${k}`} value={form[k]} onChange={set(k)} aria-invalid={!!errors[k]}
        className="mt-1 border-white bg-white text-foreground placeholder:text-muted-foreground" {...props} />
      {errors[k] && <p className="mt-1 text-xs font-medium text-[#FFD7D7]">{errors[k]}</p>}
    </div>
  );

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden bg-black p-6">
      <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${bgNewbuild})` }} aria-hidden />
      <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 30%, rgba(0,0,0,0.45) 100%)" }} aria-hidden />
      <div className="relative z-10 w-full max-w-lg rounded-3xl border p-8 text-white shadow-2xl backdrop-blur-md"
        style={{ backgroundColor: `color-mix(in srgb, ${PRIMARY} 86%, transparent)`, borderColor: `color-mix(in srgb, ${PRIMARY} 45%, transparent)` }}>
        <div className="mb-4 flex justify-center">{tenantLogo ? <img src={tenantLogo} alt={brand.companyName} className="h-14 max-w-[240px] object-contain" /> : <ImmoliaLogo variant="stacked" tone="dark" className="h-24 w-auto" />}</div>
        <p className="mb-6 text-center text-sm text-white/80">14 Tage kostenlos testen – ohne Kreditkarte</p>
        {intent && offer && (
          <div className="mb-6 rounded-xl border px-4 py-3 text-center text-sm" style={{ borderColor: ACCENT, backgroundColor: "rgba(122,245,174,0.12)" }} data-testid="selected-plan">
            Gewählt: <strong>{offer.name}</strong> · {intent.cycle === "yearly" ? "jährlich" : "monatlich"} ·{" "}
            {intent.cycle === "yearly" && offer.priceYearly != null
              ? `${offer.currency} ${offer.priceYearly.toLocaleString("de-CH")}/Jahr`
              : `${offer.currency} ${(offer.priceMonthly ?? 0).toLocaleString("de-CH")}/Monat`} · {offer.trialDays} Tage gratis
          </div>
        )}

        {done ? (
          <div className="space-y-4 text-center" role="status">
            <h1 className="font-display text-xl font-semibold">Bitte bestätigen Sie Ihre E-Mail-Adresse</h1>
            <p className="text-sm text-white/85">Wir haben einen Bestätigungslink an <strong>{done}</strong> gesendet. Nach der Bestätigung richten Sie Ihre Firma ein und starten direkt im Dashboard.</p>
            <Link to="/auth" search={{ mode: "signin" }} className="inline-block text-sm underline">Zur Anmeldung</Link>
          </div>
        ) : (
          <>
            <form onSubmit={onSubmit} className="space-y-3" noValidate>
              {field("company", "Firmenname", { autoComplete: "organization", placeholder: "Muster Immobilien AG" })}
              <div className="grid gap-3 sm:grid-cols-2">
                {field("firstName", "Vorname", { autoComplete: "given-name" })}
                {field("lastName", "Nachname", { autoComplete: "family-name" })}
              </div>
              {field("email", "E-Mail", { type: "email", autoComplete: "email", placeholder: "name@firma.ch", autoCapitalize: "none" })}
              {field("password", "Passwort", { type: "password", autoComplete: "new-password", placeholder: "Mindestens 10 Zeichen" })}
              {field("phone", "Telefon (optional)", { type: "tel", autoComplete: "tel", placeholder: "+41 …" })}
              {/* Honeypot: für Menschen unsichtbar */}
              <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label htmlFor="reg-website">Website</label>
                <input id="reg-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
              </div>
              <div>
                <label className="flex cursor-pointer items-start gap-2 text-sm text-white/90">
                  <Checkbox checked={accept} onCheckedChange={(v) => setAccept(Boolean(v))} aria-label="AGB und Datenschutz akzeptieren"
                    className="mt-0.5 border-white/60 data-[state=checked]:bg-[#7AF5AE] data-[state=checked]:text-[#062E28]" />
                  <span>Ich akzeptiere die <a href={TERMS_URL} target="_blank" rel="noreferrer" className="underline">AGB</a> und die <a href={PRIVACY_URL} target="_blank" rel="noreferrer" className="underline">Datenschutzerklärung</a>.</span>
                </label>
                {errors.acceptTerms && <p className="mt-1 text-xs font-medium text-[#FFD7D7]">{errors.acceptTerms}</p>}
              </div>
              {formError && <p role="alert" className="rounded-md bg-white/10 p-2 text-sm text-[#FFD7D7]">{formError}</p>}
              <Button type="submit" size="lg" disabled={busy} className="w-full shadow-lg hover:opacity-90" style={{ backgroundColor: ACCENT, color: PRIMARY }}>
                {busy ? "Konto wird erstellt …" : "Kostenlos testen"}
              </Button>
            </form>
            <div className="mt-5"><SocialSignInButtons verb="registrieren" /></div>
            <p className="mt-5 text-center text-sm text-white/80">Bereits ein Konto? <Link to="/auth" search={{ mode: "signin" }} className="font-medium underline">Anmelden</Link></p>
          </>
        )}
      </div>
      <LegalFooter className="relative z-10 w-full text-brand-deep-foreground/80" />
    </div>
  );
}
