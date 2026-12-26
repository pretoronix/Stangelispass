import { Alert, Platform } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Haptics from "expo-haptics";
import { getBeers } from "@/services/supabase";
import type { Beer as BeerType } from "@/services/types";
import { drinkWord, getDrinkMode } from "@/utils/eventPresets";
import { reportError } from "@/utils/logger";

interface Event {
  id: string;
  name: string;
  drink_mode?: string | null;
}

const EXPORT_PAGE_SIZE = 500;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

function escapeCsvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const neutralized = FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function sanitizeFilenamePart(name: string): string {
  const sanitized = name.replace(/[^a-zA-Z0-9_-]/g, "_");
  return sanitized || "round";
}

// Module-level guard keeps useExportData safe even when invoked outside React
// (e.g. direct calls in unit tests) and prevents concurrent overlapping exports.
let exportInFlight = false;

export function useExportData() {
  const handleExportData = async (activeEvent?: Event) => {
    if (exportInFlight) return;
    if (!activeEvent) {
      Alert.alert("Export", "No active round to export.");
      return;
    }
    exportInFlight = true;
    let createdFileUri: string | null = null;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => null);

      const allBeers: BeerType[] = [];
      const seenIds = new Set<string>();
      let cursor: string | undefined;
      let cursorId: string | undefined;

      while (true) {
        const page = await getBeers(activeEvent.id, {
          limit: EXPORT_PAGE_SIZE,
          cursor,
          cursorId,
        });
        if (!page || page.length === 0) break;

        const newBeers = page.filter((beer: BeerType) => {
          if (!beer.id) return true;
          if (seenIds.has(beer.id)) return false;
          seenIds.add(beer.id);
          return true;
        });

        if (newBeers.length === 0) break;
        allBeers.push(...newBeers);

        if (page.length < EXPORT_PAGE_SIZE) break;

        const last = page[page.length - 1];
        const nextCursor = last?.created_at;
        if (!nextCursor || (nextCursor === cursor && last?.id === cursorId)) {
          break;
        }
        cursor = nextCursor;
        cursorId = last?.id;
      }

      const eventBeers = allBeers.filter(
        (b: BeerType) => b.event_id === activeEvent.id,
      );

      if (eventBeers.length === 0) {
        const drinks = drinkWord(getDrinkMode(activeEvent.drink_mode), 0);
        Alert.alert("Export", `No ${drinks} logged for this event yet.`);
        return;
      }

      const header = "User,Added By,Timestamp\n";
      const rows = eventBeers
        .map((b: BeerType) =>
          [
            escapeCsvCell(b.user?.name || "Unknown"),
            escapeCsvCell(b.added_by_user?.name || "Unknown"),
            escapeCsvCell(b.created_at),
          ].join(","),
        )
        .join("\n");

      const csv = header + rows;
      const filename = `stangelispass_${sanitizeFilenamePart(activeEvent.name)}.csv`;

      if (Platform.OS === "web") {
        if (typeof window !== "undefined" && typeof document !== "undefined") {
          const blob = new Blob([`\uFEFF${csv}`], {
            type: "text/csv;charset=utf-8;",
          });
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => {
            try {
              window.URL.revokeObjectURL(url);
            } catch {
              // Ignore revoke errors after download trigger.
            }
          }, 1000);
          Alert.alert("Export", "CSV downloaded successfully!");
        }
      } else {
        const cacheDirectory = FileSystem.cacheDirectory;
        if (!cacheDirectory) {
          throw new Error("File system cache directory is unavailable");
        }
        const fileUri = `${cacheDirectory}${filename}`;
        await FileSystem.writeAsStringAsync(fileUri, csv);
        createdFileUri = fileUri;

        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, {
            mimeType: "text/csv",
            UTI: "public.comma-separated-values-text",
          });
        } else {
          Alert.alert("Export", "CSV saved to your device cache.");
        }
      }
    } catch (e) {
      reportError(new Error("Export failed"), {
        scope: "useExportData",
        action: "export",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
      Alert.alert("Error", "Failed to export data.");
    } finally {
      if (createdFileUri && typeof FileSystem.deleteAsync === "function") {
        await FileSystem.deleteAsync(createdFileUri, {
          idempotent: true,
        }).catch(() => undefined);
      }
      exportInFlight = false;
    }
  };

  return { handleExportData };
}
