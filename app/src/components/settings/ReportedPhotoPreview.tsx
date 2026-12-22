import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text } from "react-native";
import { borderRadius, colors, typography } from "@/lib/theme";
import { getReportedPhotoUrl } from "@/services/moderation";
import { reportError } from "@/utils/logger";

/** Photo of a reported moment, so admins can see what they decide about. */
export function ReportedPhotoPreview({ momentId }: { momentId: string }) {
  // undefined = loading, null = gone or not loadable
  const [url, setUrl] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    setUrl(undefined);
    getReportedPhotoUrl(momentId)
      .catch((e) => {
        reportError(e as Error, {
          scope: "moderation",
          action: "load_reported_photo",
        });
        return null;
      })
      .then((next) => {
        if (active) setUrl(next);
      });
    return () => {
      active = false;
    };
  }, [momentId]);

  if (url === undefined) return <ActivityIndicator color={colors.primary} />;
  if (url === null) {
    return <Text style={styles.missing}>The photo is not available.</Text>;
  }
  return (
    <Image
      source={{ uri: url }}
      style={styles.photo}
      resizeMode="contain"
      onError={() => setUrl(null)}
      accessibilityLabel="Reported photo"
      testID={`reported-photo-${momentId}`}
    />
  );
}

const styles = StyleSheet.create({
  photo: {
    width: "100%",
    height: 240,
    borderRadius: borderRadius.md,
    backgroundColor: colors.background,
  },
  missing: {
    ...typography.caption,
    color: colors.textMuted,
  },
});
