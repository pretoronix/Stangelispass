import React from "react";
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  Platform,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { BACStats } from "@/services/safety";
import { NO_BAC_ESTIMATE } from "@/utils/bacCalculator";

interface SafeRideCardProps {
  stats: BACStats;
  roundHasBeers: boolean;
}

export const SafeRideCard: React.FC<SafeRideCardProps> = ({
  stats,
  roundHasBeers,
}) => {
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

  const hasEstimate = stats.bac > 0;
  if (!hasEstimate && !roundHasBeers) return null;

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

      <View style={styles.statsRow}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>
            {hasEstimate ? `${stats.bac}‰` : NO_BAC_ESTIMATE}
          </Text>
          <Text style={styles.statLabel}>Est. BAC</Text>
        </View>
        {hasEstimate && (
          <>
            <View style={styles.divider} />
            <View style={styles.stat}>
              <Text style={styles.statValue}>{stats.clearInHours}h</Text>
              <Text style={styles.statLabel}>Until 0‰</Text>
            </View>
          </>
        )}
      </View>

      <View style={styles.warningBox}>
        <Text style={styles.warningText}>Never drive after drinking.</Text>
      </View>

      <Text style={styles.disclaimer}>
        Rough estimate based on the beers you logged, your weight and gender.
        Not a measurement, not legal advice, and no indication that you are fit
        to drive.
      </Text>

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
          style={[styles.button, styles.taxiButton]}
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
});
