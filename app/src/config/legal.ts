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

const DEFAULT_BASE_URL = "https://stangelispass.app";

const normalizeBaseUrl = (value: string) => value.replace(/\/+$/, "");

// Der Zugriff läuft bewusst über einen berechneten Schlüssel: `babel-preset-expo`
// ersetzt `process.env.EXPO_PUBLIC_*` beim Bundeln durch einen direkten
// Member-Zugriff und umgeht dabei jede `typeof process`-Absicherung — in der
// Jest-Umgebung führt das zu einem Fehler schon beim Import des Moduls.
const readEnv = (key: string): string | undefined => {
  try {
    const env = (globalThis as any)?.process?.env;
    return env ? env[key] : undefined;
  } catch {
    return undefined;
  }
};

export const LEGAL_BASE_URL = normalizeBaseUrl(
  readEnv("EXPO_PUBLIC_LEGAL_BASE_URL") || DEFAULT_BASE_URL,
);

export const LEGAL_URLS = {
  privacy: `${LEGAL_BASE_URL}/privacy`,
  terms: `${LEGAL_BASE_URL}/terms`,
  imprint: `${LEGAL_BASE_URL}/imprint`,
  support: `${LEGAL_BASE_URL}/support`,
} as const;

export type LegalDocument = keyof typeof LEGAL_URLS;
