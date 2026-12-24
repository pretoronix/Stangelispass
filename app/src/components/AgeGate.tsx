import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { colors, spacing, typography } from "@/lib/theme";
import { Button } from "@/components/ui/Button";
import {
  MINIMUM_AGE,
  getAgeGateStatus,
  setAgeGateStatus,
  type AgeGateStatus,
} from "@/services/ageGate";
import { LEGAL_URLS } from "@/config/legal";

interface AgeGateProps {
  children: React.ReactNode;
}

/**
 * Blockierendes Age-Gate beim ersten Start (Audit-Befund 4.1).
 *
 * Die App wird erst gerendert, wenn die Altersfrage beantwortet ist. "Nein"
 * führt in einen Sperrbildschirm ohne Weg in die App — ein Gate, das man
 * wegtippen kann, ist keins.
 */
export const AgeGate: React.FC<AgeGateProps> = ({ children }) => {
  const [status, setStatus] = useState<AgeGateStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    getAgeGateStatus().then((value) => {
      if (!cancelled) setStatus(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const confirm = useCallback(async () => {
    setStatus("confirmed");
    await setAgeGateStatus("confirmed");
  }, []);

  const decline = useCallback(async () => {
    setStatus("declined");
    await setAgeGateStatus("declined");
  }, []);

  if (status === null) {
    return (
      <SafeAreaView style={[styles.container, styles.centered]}>
        <ActivityIndicator color={colors.primary} />
      </SafeAreaView>
    );
  }

  if (status === "confirmed") {
    return <>{children}</>;
  }

  if (status === "declined") {
    return (
      <SafeAreaView style={[styles.container, styles.centered]}>
        <MaterialCommunityIcons
          name="cancel"
          size={48}
          color={colors.textMuted}
        />
        <Text style={styles.title}>Not available</Text>
        <Text style={styles.body}>
          Stängelispass is intended for adults of legal drinking age only.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} testID="age-gate">
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <MaterialCommunityIcons
          name="glass-mug-variant"
          size={56}
          color={colors.primary}
        />
        <Text style={styles.title}>Before you start</Text>
        <Text style={styles.body}>
          Stängelispass is a drink-logging app for adults. Please confirm that
          you are {MINIMUM_AGE} or older.
        </Text>
        <Text style={styles.notice}>
          Drink responsibly. Know your limit, look after each other, and never
          drive after drinking.
        </Text>

        {/* Guideline 1.2: agreement to terms with zero tolerance for
            objectionable content, before any user-generated content is shown. */}
        <Text style={styles.notice} testID="age-gate-terms">
          By continuing you agree to the{" "}
          <Text
            style={styles.inlineLink}
            onPress={() => Linking.openURL(LEGAL_URLS.terms).catch(() => {})}
            accessibilityRole="link"
            testID="age-gate-terms-link"
          >
            Terms of Use
          </Text>
          . No tolerance for objectionable content or abusive users.
        </Text>

        <View style={styles.actions}>
          <Button
            title={`I am ${MINIMUM_AGE} or older`}
            onPress={confirm}
            testID="age-gate-confirm"
            accessibilityLabel={`Confirm that you are ${MINIMUM_AGE} or older`}
          />
          <Button
            title={`I am under ${MINIMUM_AGE}`}
            variant="ghost"
            onPress={decline}
            testID="age-gate-decline"
            accessibilityLabel={`Confirm that you are under ${MINIMUM_AGE}`}
          />
        </View>

        <Pressable
          onPress={() => Linking.openURL(LEGAL_URLS.privacy).catch(() => {})}
          accessibilityRole="link"
          hitSlop={12}
        >
          <Text style={styles.link}>Privacy Policy</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
    textAlign: "center",
  },
  body: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: "center",
  },
  notice: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
  },
  actions: {
    alignSelf: "stretch",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  inlineLink: {
    color: colors.primary,
    textDecorationLine: "underline",
  },
  link: {
    ...typography.caption,
    color: colors.primary,
    textDecorationLine: "underline",
    marginTop: spacing.sm,
  },
});
