# Immolia – Architekturregeln (Kurzfassung)

Grundregel: Immolia ist das Produkt. ASIMO, OAASE usw. sind Tenants. Kein Code, keine UI und keine Default-Daten dürfen einen bestimmten Tenant voraussetzen (nie `if agency === X`, keine hardcodierte agency_id).

Ausführliche, nach Phasen gegliederte Regeln: `src/AGENTS.md`. Dort nachlesen und neue Regeln ergänzen, bevor Datenbank- oder Modulcode geändert wird.

- Legal URLs live in the browser-safe `src/lib/legal-links.ts`; public account pages share `LegalFooter`, and self-signup re-exports the privacy URL for compatibility; why: one source without changing authentication or tenant branding.

Immer gültige Invarianten:
- Migrationen: Ab 10.11.2026 ist `drizzle/migrations/` (angewendet über das Lovable-Migrationstool) massgeblich; `supabase/migrations/` ist eingefrorene Historie und wird nicht mehr ergänzt oder geändert; why: nur ein System schreibt Schemaänderungen, keine Doppelanwendung.
- Plattform- und Tenantrolle sind strikt getrennt. Plattform-Admins lesen/schreiben Tenantdaten nur über `platform_*` SECURITY-DEFINER-RPCs mit genau einem Audit-Eintrag; nie direkte Tabellenschreibzugriffe aus dem Browser.
- Genau eine aktive Firma pro Sitzung: `current_agency_id()`. Alle RLS-Helfer (`is_agency_member`, `has_agency_role`, `is_agency_owner_or_admin`) verlangen sie, `agency_is_active()` erzwingt den Firmenstatus zentral.
- Tenant-UI rendert nur hinter dem fail-closed DomainAccessGate; Query-Keys werden zentral mit der bestätigten Firma präfixiert (`src/lib/tenant-session.ts`).
- Commercial: Entitlement ≠ Limit ≠ Credit-Kosten. Auswertung und Buchung nur serverseitig; Credits sind ein unveränderliches Journal, Gutschriften nur `service_role`/Plattform.
- Module: `agency_modules` steuert Produktzugang (RESTRICTIVE Policies), `module_permissions` nur Rollenrechte darin. Fehlende Zeile = verweigert.
- Additiv arbeiten: neue Spalten NULLABLE, keine bestehenden Spalten/Tabellen/Enums/Policies umbenennen oder löschen; jede neue Tabelle mit GRANTs und RLS.
- UI-Sprache Deutsch (Schweiz).
- Immobilien-Marktanalysen laufen über eine geschützte, gezählte TanStack-Serverfunktion und werden in der bestehenden firmengebundenen Analysehistorie gespeichert; so verwenden Karte und Detailansicht denselben sicheren Weg.
- Serverfunktionen: `createServerFn().validator(...)` verwenden, nicht das veraltete `.inputValidator(...)` – die aktuelle TanStack-Version meldet es beim Build als veraltet.
- Browser-only-Bibliotheken (Karten-Renderer, PDF-Erzeugung, Bildkonverter) nie statisch in SSR-Routen importieren, sondern über `lazy()`/dynamische Importe hinter `<Suspense>` laden; geteilte UI-Teile daraus in ein eigenes Modul ohne diese Abhängigkeiten auslagern. Sonst landet der ganze Code im Server-Bundle und der Build läuft in den Arbeitsspeicher.
- Crawler: whole app is noindex — robots.txt `Disallow: /` and one global robots meta in `__root.tsx`; child routes must not set their own robots meta (it would override the root); why: protected work tool, never indexed.
