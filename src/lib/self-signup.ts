/** Selbst-Registrierung: client-sichere Regeln (Validierung, Kürzel, Wegwerf-Domains, Anbieter-Schalter). */
import { z } from "zod";

/** Feature-Flags der Social-Logins (beide über Lovable Cloud verwaltet). */
export const SOCIAL_PROVIDERS = { google: true, microsoft: true } as const;

export const TERMS_URL = "https://immolia.ch/agb";
export const PRIVACY_URL = "https://immolia.ch/datenschutz";

const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com",
  "trashmail.com", "sharklasers.com", "getnada.com", "dispostable.com", "maildrop.cc", "throwawaymail.com",
  "fakeinbox.com", "mintemail.com", "mohmal.com", "emailondeck.com", "tempail.com", "spamgourmet.com",
]);
export function isDisposableEmail(email: string) {
  const d = email.split("@")[1]?.toLowerCase().trim() ?? "";
  return DISPOSABLE.has(d);
}

export const registerSchema = z.object({
  company: z.string().trim().min(2, "Bitte Firmennamen angeben").max(120),
  firstName: z.string().trim().min(1, "Bitte Vornamen angeben").max(80),
  lastName: z.string().trim().min(1, "Bitte Nachnamen angeben").max(80),
  email: z.string().trim().toLowerCase().email("Ungültige E-Mail-Adresse").max(254)
    .refine((e) => !isDisposableEmail(e), "Bitte eine geschäftliche E-Mail-Adresse verwenden"),
  password: z.string().min(10, "Mindestens 10 Zeichen").max(200),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  acceptTerms: z.boolean().refine((v) => v === true, "Bitte AGB und Datenschutz akzeptieren"),
  website: z.string().max(200).optional(), // Honeypot – muss leer bleiben
  redirectOrigin: z.string().url().max(200),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export function suggestSlug(name: string) {
  return name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(ag|gmbh|sa|sarl|kg|ug)\b/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
}

/** Erlaubt höchstens `max` Versuche innerhalb des Zeitfensters. */
export function withinLimit(recentAttempts: number, max: number) {
  return recentAttempts < max;
}
export const LIMITS = { accountPerIpHour: 5, accountPerEmailHour: 3, tenantPerIpDay: 5 } as const;
