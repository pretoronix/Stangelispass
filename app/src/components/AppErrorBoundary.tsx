import React from "react";
import { View, Text, StyleSheet, Pressable, Share, Alert } from "react-native";
import { colors, spacing, typography, borderRadius } from "@/lib/theme";
import { reportError } from "@/utils/logger";

type AppErrorBoundaryProps = {
  children: React.ReactNode;
};

type AppErrorBoundaryState = {
  hasError: boolean;
  message: string;
  stack?: string;
};

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "Unknown error",
      stack: error?.stack,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    reportError(error, {
      scope: "ui",
      action: "error_boundary",
      eventId: null,
      metadata: { componentStack: info?.componentStack },
    });
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: "", stack: undefined });
  };

  private handleShareError = async () => {
    const detail = `Message: ${this.state.message}\n\nStack: ${this.state.stack || "No stack available"}`;
    try {
      await Share.share({ message: detail });
    } catch {
      Alert.alert(
        "Could not share",
        "Error details could not be shared. Please try again.",
      );
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <View style={styles.card}>
            <Text style={styles.title}>Something went wrong</Text>
            <Text style={styles.subtitle}>
              An unexpected error occurred. Please try again or share the error
              details with support.
            </Text>

            <View style={styles.buttonContainer}>
              <Pressable
                onPress={this.handleRetry}
                style={styles.button}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>Try again</Text>
              </Pressable>

              <Pressable
                onPress={this.handleShareError}
                style={styles.secondaryButton}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryButtonText}>
                  Share Error Details
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.surfaceLight,
  },
  title: {
    ...typography.title,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  buttonContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
  },
  buttonText: {
    ...typography.headline,
    color: colors.background,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceLight,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
  },
  secondaryButtonText: {
    ...typography.headline,
    color: colors.textPrimary,
    fontSize: 14,
  },
});
