import { IMPRESSUM_URL, PRIVACY_URL } from "@/lib/legal-links";

/** Neutraler Anbieterhinweis, unabhängig vom Firmen-Branding. */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <footer className={`text-center text-xs leading-relaxed ${className}`}>
      <span>© {new Date().getFullYear()} OAASE Suisse GmbH</span>
      {" · "}
      <a href={IMPRESSUM_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline focus-visible:underline">Impressum</a>
      {" · "}
      <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline focus-visible:underline">Datenschutz</a>
    </footer>
  );
}