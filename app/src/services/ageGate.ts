import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { reportError } from "@/utils/logger";

/**
 * Altersfreigabe (Audit-Befund 4.1).
 *
 * Stängelispass hat als einzigen Zweck das Protokollieren von Alkoholkonsum.
 * Apple erwartet dafür ein Age-Rating von 17+ und in der Praxis regelmässig ein
 * blockierendes Age-Gate beim ersten Start. Ohne das ist eine Ablehnung nach
 * Guideline 1.1.7 / 5.1.1 realistisch.
 *
 * Gespeichert wird ausschliesslich das Ergebnis der Abfrage (bestätigt /
 * abgelehnt) — kein Geburtsdatum. Das ist datensparsam und macht die Angabe in
 * der Datenschutzerklärung überflüssig.
 */

const AGE_GATE_KEY = "stangelispass_age_gate";

export const MINIMUM_AGE = 18;

export type AgeGateStatus = "unknown" | "confirmed" | "declined";

const readValue = async (): Promise<string | null> => {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(AGE_GATE_KEY);
  }
  return await SecureStore.getItemAsync(AGE_GATE_KEY);
};

const writeValue = async (value: string): Promise<void> => {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(AGE_GATE_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(AGE_GATE_KEY, value);
};

export const getAgeGateStatus = async (): Promise<AgeGateStatus> => {
  try {
    const value = await readValue();
    if (value === "confirmed" || value === "declined") return value;
    return "unknown";
  } catch (e) {
    reportError(e as Error, { scope: "age_gate", action: "read" });
    // Im Zweifel neu fragen: lieber ein zusätzliches Gate als ein übersprungenes.
    return "unknown";
  }
};

export const setAgeGateStatus = async (
  status: Exclude<AgeGateStatus, "unknown">,
): Promise<void> => {
  try {
    await writeValue(status);
  } catch (e) {
    reportError(e as Error, { scope: "age_gate", action: "write" });
  }
};
