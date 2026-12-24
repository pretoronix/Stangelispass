import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import type { User } from "@/services/supabase";
import {
  createLifetimePassCode,
  listLifetimePassCodes,
  redeemLifetimePassCode,
  type LifetimePassCode,
} from "@/services/lifetimePass";
import { reportError } from "@/utils/logger";

interface UseLifetimePassesProps {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  refreshUsers: () => Promise<void>;
}

export const useLifetimePasses = ({
  currentUser,
  setCurrentUser,
  refreshUsers,
}: UseLifetimePassesProps) => {
  const [codes, setCodes] = useState<LifetimePassCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");

  const mountedRef = useRef(true);
  const refreshGenRef = useRef(0);
  const generatingRef = useRef(false);
  const redeemingRef = useRef(false);
  const latestUser = useRef(currentUser);

  useEffect(() => {
    latestUser.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshCodes = useCallback(async () => {
    if (!currentUser?.is_admin) return;
    const gen = ++refreshGenRef.current;
    setLoading(true);
    try {
      // Die RPC gibt nur die selbst ausgegebenen Codes zurück — der Bestand
      // anderer Ausgeber ist für den Client nicht mehr sichtbar.
      const list = await listLifetimePassCodes(currentUser?.id);
      if (!mountedRef.current || refreshGenRef.current !== gen) return;
      setCodes(list);
    } catch (e) {
      if (!mountedRef.current || refreshGenRef.current !== gen) return;
      reportError(e as Error, { scope: "lifetime_pass", action: "list_codes" });
    } finally {
      if (mountedRef.current && refreshGenRef.current === gen) {
        setLoading(false);
      }
    }
  }, [currentUser?.id, currentUser?.is_admin]);

  useEffect(() => {
    refreshCodes();
  }, [refreshCodes]);

  const handleGenerateCode = useCallback(async () => {
    if (generatingRef.current) return;
    if (!currentUser?.is_admin) {
      Alert.alert(
        "Not Authorized",
        "Only app owners can generate lifetime pass codes.",
      );
      return;
    }
    generatingRef.current = true;
    setGenerating(true);
    try {
      const created = await createLifetimePassCode(currentUser.id);
      if (!mountedRef.current) return;
      if (!created) {
        Alert.alert(
          "Unavailable",
          "Lifetime pass codes are not available until the database is ready.",
        );
        return;
      }
      setCodes((prev) => [created, ...prev]);
      Alert.alert("Code Generated", `Share this code: ${created.code}`);
    } catch (e) {
      if (!mountedRef.current) return;
      Alert.alert("Error", "Failed to generate code.");
      reportError(e as Error, {
        scope: "lifetime_pass",
        action: "generate_code",
      });
    } finally {
      generatingRef.current = false;
      if (mountedRef.current) {
        setGenerating(false);
      }
    }
  }, [currentUser]);

  const handleRedeemCode = useCallback(async () => {
    if (redeemingRef.current) return;
    if (!currentUser) {
      Alert.alert(
        "Select User",
        "Please select a user before redeeming a code.",
      );
      return;
    }
    const trimmed = redeemCode.trim();
    if (!trimmed) {
      Alert.alert("Enter Code", "Please enter a lifetime pass code.");
      return;
    }
    redeemingRef.current = true;
    setRedeeming(true);
    try {
      const result = await redeemLifetimePassCode(trimmed, currentUser.id);
      if (!result.ok) {
        const message =
          result.reason === "already_redeemed"
            ? "This code has already been redeemed."
            : result.reason === "expired"
              ? "This code has expired."
              : result.reason === "codes_unavailable"
                ? "Lifetime pass codes are not available yet."
                : "Invalid code. Please check and try again.";
        Alert.alert("Redeem Failed", message);
        return;
      }
      if (result.user && latestUser.current?.id === currentUser.id) {
        setCurrentUser(result.user);
      }
      await refreshUsers();
      if (mountedRef.current) {
        setRedeemCode("");
      }
      Alert.alert("Success", "Lifetime pass activated. Enjoy!");
    } catch (e) {
      Alert.alert("Error", "Failed to redeem code.");
      reportError(e as Error, {
        scope: "lifetime_pass",
        action: "redeem_code",
      });
    } finally {
      redeemingRef.current = false;
      if (mountedRef.current) {
        setRedeeming(false);
      }
    }
  }, [currentUser, redeemCode, refreshUsers, setCurrentUser]);

  return {
    codes,
    loading,
    generating,
    redeeming,
    redeemCode,
    setRedeemCode,
    refreshCodes,
    handleGenerateCode,
    handleRedeemCode,
  };
};
