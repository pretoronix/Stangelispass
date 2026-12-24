import React, { useContext, useEffect, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Platform,
} from "react-native";
import { NavigationContext } from "@react-navigation/native";
import { colors, spacing, borderRadius, typography } from "@/lib/theme";
import { User } from "@/services/supabase";
import { Card } from "@/components/ui/Card";
import { GENDERS } from "@/utils/settings/settingsConstants";
import {
  playHapticSelection,
  capitalizeFirst,
} from "@/utils/settings/settingsHelpers";
import {
  parseWeightKg,
  resolveWeightKg,
  MIN_WEIGHT_KG,
  MAX_WEIGHT_KG,
} from "@/utils/parseWeightKg";

interface PhysiologySectionProps {
  currentUser: User;
  onUpdateWeight: (weight: number) => void | Promise<void>;
  onUpdateGender: (gender: (typeof GENDERS)[number]) => void;
}

export const PhysiologySection: React.FC<PhysiologySectionProps> = ({
  currentUser,
  onUpdateWeight,
  onUpdateGender,
}) => {
  // Typed text is kept apart from the profile, so a server refresh cannot
  // overwrite it, and is only saved once editing ends.
  const [draft, setDraft] = useState<string | null>(null);
  const pending = useRef<{ userId: string; text: string } | null>(null);
  const inputRef = useRef<TextInput>(null);
  const navigation = useContext(NavigationContext);

  const commitWeight = async () => {
    const edit = pending.current;
    if (!edit) return;
    pending.current = null;

    if (edit.userId === currentUser.id && edit.text.trim() !== "") {
      const weight = parseWeightKg(edit.text);
      if (weight === null) {
        Alert.alert(
          "Invalid Weight",
          `Please enter a weight between ${MIN_WEIGHT_KG} and ${MAX_WEIGHT_KG} kg.`,
        );
      } else if (weight !== currentUser.weight_kg) {
        await onUpdateWeight(weight);
      }
    }
    // Back to the profile value, unless the user has started typing again.
    if (!pending.current) setDraft(null);
  };

  const commitRef = useRef(commitWeight);
  useEffect(() => {
    commitRef.current = commitWeight;
  });

  // Leaving the screen does not necessarily blur the input, and Android's back
  // button hides the keyboard without doing so.
  useEffect(() => {
    const keyboard = Keyboard.addListener("keyboardDidHide", () =>
      inputRef.current?.blur(),
    );
    const unsubscribe = navigation?.addListener("blur", () => {
      void commitRef.current();
    });
    return () => {
      keyboard.remove();
      unsubscribe?.();
      void commitRef.current();
    };
  }, [navigation]);

  return (
    <Card>
      <View style={styles.bioRow}>
        <Text style={styles.bioLabel}>Weight (kg)</Text>
        <TextInput
          ref={inputRef}
          style={styles.bioInput}
          keyboardType="numeric"
          returnKeyType="done"
          accessibilityLabel="Weight in kilograms"
          value={
            draft ??
            // Empty while the stored weight has not been loaded.
            (currentUser.weight_kg === undefined
              ? ""
              : resolveWeightKg(currentUser.weight_kg).toString())
          }
          onChangeText={(text) => {
            pending.current = { userId: currentUser.id, text };
            setDraft(text);
          }}
          onBlur={() => void commitWeight()}
          onSubmitEditing={() => void commitWeight()}
        />
      </View>
      <View style={styles.bioRow}>
        <Text style={styles.bioLabel}>Gender</Text>
        <View style={styles.genderContainer}>
          {GENDERS.map((g) => (
            <Pressable
              key={g}
              onPress={() => {
                onUpdateGender(g);
                playHapticSelection();
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: currentUser.gender === g }}
              accessibilityLabel={`Gender ${capitalizeFirst(g)}`}
              style={[
                styles.genderButton,
                currentUser.gender === g && styles.genderButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.genderButtonText,
                  currentUser.gender === g && styles.genderButtonTextActive,
                ]}
              >
                {capitalizeFirst(g)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Text style={styles.bioDisclaimer}>
        Stats are used strictly for the "for fun" BAC estimator.
      </Text>
    </Card>
  );
};

const styles = StyleSheet.create({
  bioRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceLight,
  },
  bioLabel: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.textPrimary,
  },
  bioInput: {
    fontSize: 16,
    color: colors.primary,
    fontWeight: "bold",
    textAlign: "right",
    width: 100,
  },
  genderContainer: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  genderButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceLight,
  },
  genderButtonActive: {
    backgroundColor: colors.primary,
  },
  genderButtonText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  genderButtonTextActive: {
    color: colors.background,
    fontWeight: "bold",
  },
  bioDisclaimer: {
    fontSize: 13,
    color: colors.textMuted,
    marginTop: spacing.sm,
    textAlign: "center",
    fontStyle: "italic",
  },
});
