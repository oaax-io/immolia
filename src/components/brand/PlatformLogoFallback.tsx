import { useTenantBranding } from "@/lib/tenant-branding";
import { ImmoliaLogo } from "./ImmoliaLogo";

/** Immolia-Logo nur ohne Tenant-Kontext (heller Grund); auf Firmen-Domains nichts rendern. */
export function PlatformLogoFallback({ className = "mx-auto mb-2 h-8 w-auto" }: { className?: string }) {
  const brand = useTenantBranding();
  if (brand.hasTenantContext) return null;
  return <ImmoliaLogo variant="horizontal" tone="light" className={className} />;
}
