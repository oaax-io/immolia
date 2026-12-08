import { describe, it, expect } from "vitest";
import { trialDaysLeft } from "./trial";
import { registerSchema, suggestSlug, isDisposableEmail, withinLimit, LIMITS } from "./self-signup";

const base = { company: "Muster AG", firstName: "Anna", lastName: "Muster", email: "anna@muster.ch", password: "sehrgeheim1", acceptTerms: true as const, redirectOrigin: "https://app.immolia.ch" };

describe("Selbst-Registrierung", () => {
  it("14 Tage Test zeigt am Starttag 14 Tage", () => {
    const now = new Date("2026-12-08T10:00:00Z");
    expect(trialDaysLeft(new Date(now.getTime() + 14 * 86_400_000), now)).toBe(14);
  });
  it("abgelaufener Test zeigt 0 Tage", () => {
    expect(trialDaysLeft("2026-12-01T00:00:00Z", new Date("2026-12-08T00:00:00Z"))).toBe(0);
  });
  it("AGB/Datenschutz sind Pflicht", () => {
    expect(registerSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(registerSchema.safeParse(base).success).toBe(true);
  });
  it("Wegwerf-E-Mails werden abgelehnt", () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(registerSchema.safeParse({ ...base, email: "x@yopmail.com" }).success).toBe(false);
  });
  it("Kürzel aus Firmenname ohne Rechtsform und Umlaute", () => {
    expect(suggestSlug("Müller Immobilien AG")).toBe("mueller-immobilien");
  });
  it("Rate-Limit: 5 Konten pro IP und Stunde", () => {
    expect(withinLimit(LIMITS.accountPerIpHour - 1, LIMITS.accountPerIpHour)).toBe(true);
    expect(withinLimit(LIMITS.accountPerIpHour, LIMITS.accountPerIpHour)).toBe(false);
  });
});
