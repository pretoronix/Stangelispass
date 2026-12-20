/**
 * Adressen der öffentlichen Rechtstexte (Quelle: `web/legal/public`).
 *
 * Apple verlangt eine erreichbare Privacy-Policy-URL in App Store Connect, und
 * die App muss dieselben Texte auch in den Settings verlinken (Audit-Befund 5.5).
 *
 * Die Domain steht vor dem Launch noch nicht fest. Sie kommt deshalb aus der
 * Umgebung — `EXPO_PUBLIC_LEGAL_BASE_URL` als EAS-Variable für das
 * `production`-Profil setzen. Der Default zeigt auf die vorgesehene Domain und
 * ist vor der Einreichung zu verifizieren.
 */

const DEFAULT_BASE_URL = "https://legal-nu-fawn.vercel.app";

const normalizeBaseUrl = (value: string) => value.replace(/\/+$/, "");

// Direkter Member-Zugriff auf `process.env.EXPO_PUBLIC_LEGAL_BASE_URL`, damit
// `babel-preset-expo` den Wert in Production-Bundles korrekt inlinen kann
// (analog zu `src/config/payments.ts`).
export const LEGAL_BASE_URL = normalizeBaseUrl(
  process?.env?.EXPO_PUBLIC_LEGAL_BASE_URL || DEFAULT_BASE_URL,
);

export const LEGAL_URLS = {
  privacy: `${LEGAL_BASE_URL}/privacy`,
  terms: `${LEGAL_BASE_URL}/terms`,
  imprint: `${LEGAL_BASE_URL}/imprint`,
  support: `${LEGAL_BASE_URL}/support`,
} as const;

export type LegalDocument = keyof typeof LEGAL_URLS;
