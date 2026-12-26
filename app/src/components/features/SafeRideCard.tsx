import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { colors, spacing, typography } from "@/lib/theme";
import { BACStats } from "@/services/safety";
import { exceedsShownPerMille, formatPerMille } from "@/utils/bacCalculator";
import {
  setMemberSafeHome,
  summarizeSafeHomeMembers,
  type SafeHomeMember,
} from "@/services/groupSafety";

export interface SafeRideCardProps {
  stats: BACStats;
  roundHasBeers: boolean;
  eventId?: string | null;
  currentUserId?: string | null;
  members?: SafeHomeMember[];
  onSafeHomeUpdated?: () => void;
  accentColor?: string;
}

export const SafeRideCard: React.FC<SafeRideCardProps> = ({
  stats,
  roundHasBeers,
  eventId,
  currentUserId,
  members,
  onSafeHomeUpdated,
  accentColor,
}) => {
  const resolvedAccent = accentColor || colors.primary;
  const canShowCheckIn = Boolean(
    eventId && eventId !== "local" && currentUserId,
  );
  const [optimisticSafe, setOptimisticSafe] = useState<boolean | null>(null);
  const [savingSafeHome, setSavingSafeHome] = useState(false);

  const serverSummary = useMemo(
    () => summarizeSafeHomeMembers(members ?? [], currentUserId),
    [members, currentUserId],
  );

  useEffect(() => {
    setOptimisticSafe(null);
  }, [eventId, currentUserId]);

  useEffect(() => {
    if (
      optimisticSafe !== null &&
      serverSummary.isCurrentUserSafe === optimisticSafe
    ) {
      setOptimisticSafe(null);
    }
  }, [serverSummary.isCurrentUserSafe, optimisticSafe]);

  const effectiveMembers = useMemo(() => {
    const base = members ?? [];
    if (optimisticSafe === null || !currentUserId) return base;
    if (!base.some((m) => m.userId === currentUserId)) return base;
    return base.map((m) =>
      m.userId === currentUserId
        ? {
            ...m,
            safeHomeAt: optimisticSafe ? m.safeHomeAt || "optimistic" : null,
          }
        : m,
    );
  }, [members, optimisticSafe, currentUserId]);

  const summary = useMemo(
    () => summarizeSafeHomeMembers(effectiveMembers, currentUserId),
    [effectiveMembers, currentUserId],
  );

  const isCheckedIn =
    optimisticSafe !== null ? optimisticSafe : summary.isCurrentUserSafe;

  const openUber = () => {
    const url = "uber://?action=setPickup&pickup=my_location";
    const webUrl = "https://m.uber.com";

    Linking.canOpenURL(url)
      .then((supported) => Linking.openURL(supported ? url : webUrl))
      .catch(() => {
        Linking.openURL(webUrl).catch(() => {
          Alert.alert(
            "Unable to open Uber",
            "Please open the Uber app or visit uber.com manually.",
          );
        });
      });
  };

  // Vorher stand hier eine Beispiel-Nummer (`tel:0800800800`). Ein Platzhalter
  // in einem Sicherheitspfad ist doppelt schlecht: sichtbarer Platzhalter
  // (Guideline 2.1) und ein Notfall-Button, der ins Leere führt. Statt einer
  // hartkodierten Nummer öffnet der Button jetzt die Taxi-Suche in der Karten-App
  // — das funktioniert unabhängig vom Land, in dem die App benutzt wird.
  const findTaxi = () => {
    const url = Platform.select({
      ios: "https://maps.apple.com/?q=Taxi",
      android: "geo:0,0?q=Taxi",
      default: "https://www.google.com/maps/search/Taxi",
    }) as string;

    Linking.canOpenURL(url)
      .then((supported) =>
        Linking.openURL(
          supported ? url : "https://www.google.com/maps/search/Taxi",
        ),
      )
      .catch(() => {
        Linking.openURL("https://www.google.com/maps/search/Taxi").catch(() => {
          Alert.alert(
            "Unable to open Maps",
            "Please open your Maps app and search for a taxi.",
          );
        });
      });
  };

  const handleToggleSafeHome = async () => {
    if (!canShowCheckIn || !eventId || !currentUserId || savingSafeHome) return;
    const nextSafeState = !isCheckedIn;
    setOptimisticSafe(nextSafeState);
    setSavingSafeHome(true);

    const res = await setMemberSafeHome({
      eventId,
      userId: currentUserId,
      isSafeHome: nextSafeState,
    });
    setSavingSafeHome(false);

    if (!res.success) {
      setOptimisticSafe(null);
      Alert.alert(
        "Could not update check-in",
        res.error || "Please try again.",
      );
      return;
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {},
    );
    onSafeHomeUpdated?.();
  };

  const hasEstimate = stats.bac > 0;
  const showBacSection = hasEstimate || roundHasBeers;
  if (!showBacSection && !canShowCheckIn) return null;

  return (
    <View style={styles.card}>
      {/*
        Die Karte hiess "Safe Ride Monitor" und zeigte unterhalb von 0,5 ‰ ein
        grünes Häkchen — also faktisch grünes Licht zum Fahren, auf Basis einer
        groben Widmark-Schätzung mit Default-Gewicht. Das ist ein Haftungsrisiko
        und ein Ablehnungsgrund (Guideline 1.4.1, Physical Harm). Die Karte gibt
        jetzt keine Fahrtauglichkeit mehr aus: neutrales Icon, neutrale Farbe,
        und der Disclaimer steht immer da, nicht nur im Warnfall.
      */}
      <View style={styles.header}>
        <MaterialCommunityIcons
          name="glass-mug-variant"
          size={24}
          color={colors.textSecondary}
        />
        <Text style={styles.title}>Get Home Safely</Text>
      </View>

      {showBacSection && (
        <>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={[styles.statValue, { color: resolvedAccent }]}>
                {formatPerMille(stats.bac)}
              </Text>
              <Text style={styles.statLabel}>Est. BAC</Text>
            </View>
            {hasEstimate && !exceedsShownPerMille(stats.bac) && (
              <>
                <View style={styles.divider} />
                <View style={styles.stat}>
                  <Text style={[styles.statValue, { color: resolvedAccent }]}>
                    {stats.clearInHours}h
                  </Text>
                  <Text style={styles.statLabel}>Until 0‰</Text>
                </View>
              </>
            )}
          </View>

          <View style={styles.warningBox}>
            <Text style={styles.warningText}>Never drive after drinking.</Text>
          </View>

          <Text style={styles.disclaimer}>
            Rough estimate based on the drinks you logged, your weight and
            gender. Not a measurement, not legal advice, and no indication that
            you are fit to drive.
          </Text>
        </>
      )}

      <View style={styles.buttonRow}>
        <TouchableOpacity
          style={[styles.button, styles.uberButton]}
          onPress={openUber}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="car"
            size={20}
            color={colors.textPrimary}
          />
          <Text style={styles.buttonText}>Order Uber</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.button,
            styles.taxiButton,
            { backgroundColor: resolvedAccent },
          ]}
          onPress={findTaxi}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="map-marker"
            size={20}
            color={colors.background}
          />
          <Text style={[styles.buttonText, styles.taxiButtonText]}>
            Find a Taxi
          </Text>
        </TouchableOpacity>
      </View>

      {canShowCheckIn && (
        <View style={styles.safeHomeSection}>
          <TouchableOpacity
            style={[
              styles.homeSafeButton,
              isCheckedIn && styles.homeSafeButtonChecked,
            ]}
            onPress={handleToggleSafeHome}
            disabled={savingSafeHome}
            testID="safe_ride.home_safe_button"
            accessibilityRole="button"
            accessibilityState={{
              checked: isCheckedIn,
              disabled: savingSafeHome,
            }}
          >
            <Ionicons
              name={
                isCheckedIn ? "checkmark-circle" : "checkmark-circle-outline"
              }
              size={20}
              color={isCheckedIn ? colors.success : colors.textPrimary}
            />
            <Text
              style={[
                styles.homeSafeButtonText,
                isCheckedIn && styles.homeSafeButtonTextChecked,
              ]}
            >
              {isCheckedIn ? "Home Safe ✓ (Tap to undo)" : "I'm Home Safe"}
            </Text>
          </TouchableOpacity>

          {summary.totalMembers > 0 && (
            <View style={styles.crewStatus} testID="safe_ride.crew_status">
              <Text style={styles.crewStatusLabel}>
                Home safe: {summary.safeCount}/{summary.totalMembers}
              </Text>
              {summary.safeMembers.length > 0 && (
                <View style={styles.crewChips}>
                  {summary.safeMembers.map((member) => (
                    <View key={member.userId} style={styles.crewChip}>
                      <Text style={styles.crewChipText}>✓ {member.name}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: spacing.md,
    marginVertical: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  title: {
    ...typography.headline,
    marginLeft: spacing.xs,
    color: colors.textPrimary,
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: spacing.md,
  },
  stat: {
    alignItems: "center",
  },
  statValue: {
    ...typography.subtitle,
    color: colors.primary,
  },
  statLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  divider: {
    width: 1,
    height: "80%",
    backgroundColor: colors.surfaceLight,
    alignSelf: "center",
  },
  warningBox: {
    backgroundColor: colors.error + "20",
    padding: spacing.sm,
    borderRadius: 8,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.error,
  },
  disclaimer: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    marginBottom: spacing.md,
  },
  warningText: {
    ...typography.body,
    color: colors.error,
    textAlign: "center",
    fontWeight: "600",
  },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    borderRadius: 12,
    gap: spacing.xs,
  },
  uberButton: {
    backgroundColor: colors.background,
  },
  taxiButton: {
    backgroundColor: colors.primary,
  },
  buttonText: {
    ...typography.body,
    color: colors.textPrimary,
    fontWeight: "600",
  },
  taxiButtonText: {
    color: colors.background,
  },
  safeHomeSection: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.surfaceLight,
    gap: spacing.sm,
  },
  homeSafeButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 12,
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  homeSafeButtonChecked: {
    backgroundColor: colors.success + "1A",
    borderColor: colors.success,
  },
  homeSafeButtonText: {
    ...typography.body,
    fontSize: 15,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  homeSafeButtonTextChecked: {
    color: colors.success,
  },
  crewStatus: {
    gap: 6,
  },
  crewStatusLabel: {
    ...typography.small,
    color: colors.textSecondary,
    fontWeight: "600",
  },
  crewChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  crewChip: {
    backgroundColor: colors.success + "1A",
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: colors.success + "55",
  },
  crewChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.success,
  },
});
