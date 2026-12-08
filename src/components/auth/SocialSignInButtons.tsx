import { useState } from "react";
import { toast } from "sonner";
import { lovable } from "@/integrations/lovable/index";
import { SOCIAL_PROVIDERS } from "@/lib/self-signup";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}
function MicrosoftIcon() {
  return (
    <svg viewBox="0 0 21 21" className="h-5 w-5" aria-hidden>
      <rect x="1" y="1" width="9" height="9" fill="#F25022"/><rect x="11" y="1" width="9" height="9" fill="#7FBA00"/>
      <rect x="1" y="11" width="9" height="9" fill="#00A4EF"/><rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
    </svg>
  );
}

/** Google/Microsoft über Lovable Cloud. Rückkehr immer auf die öffentliche Seite /auth. */
export function SocialSignInButtons({ verb }: { verb: "anmelden" | "registrieren" }) {
  const [busy, setBusy] = useState<string | null>(null);
  const go = async (provider: "google" | "microsoft") => {
    setBusy(provider);
    try {
      const r = await lovable.auth.signInWithOAuth(provider, { redirect_uri: `${window.location.origin}/auth` });
      if (r.error) { toast.error("Anmeldung konnte nicht gestartet werden. Bitte erneut versuchen."); return; }
      if (r.redirected) return;
      window.location.assign("/auth");
    } finally { setBusy(null); }
  };
  const providers = (["google", "microsoft"] as const).filter((p) => SOCIAL_PROVIDERS[p]);
  if (providers.length === 0) return null;
  const cls = "flex h-11 w-full items-center justify-center gap-3 rounded-md border border-[#dadce0] bg-white px-4 text-sm font-medium text-[#1f1f1f] hover:bg-[#f8f9fa] disabled:opacity-60";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 py-1 text-xs text-white/70">
        <span className="h-px flex-1 bg-white/25" /> oder mit Google &amp; Microsoft <span className="h-px flex-1 bg-white/25" />
      </div>
      {providers.includes("google") && (
        <button type="button" className={cls} disabled={!!busy} onClick={() => go("google")}>
          <GoogleIcon /> {busy === "google" ? "Weiterleitung …" : `Mit Google ${verb}`}
        </button>
      )}
      {providers.includes("microsoft") && (
        <button type="button" className={cls} disabled={!!busy} onClick={() => go("microsoft")}>
          <MicrosoftIcon /> {busy === "microsoft" ? "Weiterleitung …" : `Mit Microsoft ${verb}`}
        </button>
      )}
    </div>
  );
}
