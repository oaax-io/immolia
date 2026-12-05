import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import de from "./locales/de.json";
import fr from "./locales/fr.json";
import it from "./locales/it.json";
import { LANG_STORAGE_KEY, migrateLegacyLangKey } from "@/lib/lang-storage";

export const SUPPORTED_LANGUAGES = ["de", "fr", "it"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

if (!i18n.isInitialized) {
  migrateLegacyLangKey();
  i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      resources: {
        de: { translation: de },
        fr: { translation: fr },
        it: { translation: it },
      },
      fallbackLng: "de",
      supportedLngs: SUPPORTED_LANGUAGES,
      load: "languageOnly",
      nonExplicitSupportedLngs: true,
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
      detection: {
        order: ["localStorage", "navigator"],
        caches: ["localStorage"],
        lookupLocalStorage: LANG_STORAGE_KEY,
      },
    });
}

export default i18n;
