/** Zentraler localStorage-Schlüssel für die UI-Sprache (Immolia). */
export const LANG_STORAGE_KEY = "immolia.lang";
/** Alter Schlüssel aus der Zeit vor Immolia – nur zum einmaligen Übernehmen. */
const LEGACY_LANG_STORAGE_KEY = "asimo.lang";

/** Übernimmt einmalig den alten Wert, falls nur der alte Schlüssel existiert. Fehlerfrei bei blockiertem Storage. */
export function migrateLegacyLangKey(): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (localStorage.getItem(LANG_STORAGE_KEY) !== null) return;
    const old = localStorage.getItem(LEGACY_LANG_STORAGE_KEY);
    if (old) localStorage.setItem(LANG_STORAGE_KEY, old);
  } catch {
    /* Storage blockiert – Sprache fällt auf Browser/Standard zurück */
  }
}

export function storeLang(lng: string): void {
  try { localStorage.setItem(LANG_STORAGE_KEY, lng); } catch { /* ignore */ }
}
