import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import type { User } from "@/services/supabase";
import { consumeEventCredit, hasLifetimeAccess } from "@/services/eventPasses";
import { useIapPurchases } from "@/hooks/iap/useIapPurchases";
import {
  createPromoCode,
  listPromoCodes,
  redeemPromoCode,
  type PromoCode,
  type PromoCodeType,
} from "@/services/promoCodes";
import { reportError } from "@/utils/logger";
import { getEventPricingType } from "@/utils/eventPricing";

interface UseEventPassesProps {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  refreshUsers: () => Promise<void>;
}

export const useEventPasses = ({
  currentUser,
  setCurrentUser,
  refreshUsers,
}: UseEventPassesProps) => {
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [generating, setGenerating] = useState(false);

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

  const refreshPromoCodes = useCallback(async () => {
    if (!currentUser?.is_admin) return;
    const gen = ++refreshGenRef.current;
    setLoadingCodes(true);
    try {
      // Nur die selbst ausgegebenen Codes — siehe Migration 20261219000100_rls_hardening.sql.
      const list = await listPromoCodes(currentUser?.id);
      if (!mountedRef.current || refreshGenRef.current !== gen) return;
      setPromoCodes(list);
    } catch (e) {
      if (!mountedRef.current || refreshGenRef.current !== gen) return;
      reportError(e as Error, { scope: "event_passes", action: "list_codes" });
    } finally {
      if (mountedRef.current && refreshGenRef.current === gen) {
        setLoadingCodes(false);
      }
    }
  }, [currentUser?.id, currentUser?.is_admin]);

  useEffect(() => {
    refreshPromoCodes();
  }, [refreshPromoCodes]);

  const handleGeneratePromoCode = useCallback(
    async (type: PromoCodeType) => {
      if (generatingRef.current) return;
      if (!currentUser?.is_admin) {
        Alert.alert("Not Authorized", "Only admins can generate promo codes.");
        return;
      }
      generatingRef.current = true;
      setGenerating(true);
      try {
        const created = await createPromoCode(type, currentUser.id, 1);
        if (!mountedRef.current) return;
        if (!created) {
          Alert.alert(
            "Unavailable",
            "Promo codes are not available until the database is ready.",
          );
          return;
        }
        setPromoCodes((prev) => [created, ...prev]);
        Alert.alert("Code Generated", `Share this code: ${created.code}`);
      } catch (e) {
        if (!mountedRef.current) return;
        Alert.alert("Error", "Failed to generate promo code.");
        reportError(e as Error, {
          scope: "event_passes",
          action: "generate_code",
        });
      } finally {
        generatingRef.current = false;
        if (mountedRef.current) {
          setGenerating(false);
        }
      }
    },
    [currentUser],
  );

  const handleRedeemPromoCode = useCallback(async () => {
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
      Alert.alert("Enter Code", "Please enter a promo code.");
      return;
    }
    redeemingRef.current = true;
    setRedeeming(true);
    try {
      const result = await redeemPromoCode(trimmed, currentUser.id);
      if (!result.ok) {
        const message =
          result.reason === "already_redeemed"
            ? "This code has already been redeemed."
            : result.reason === "expired"
              ? "This code has expired."
              : result.reason === "codes_unavailable"
                ? "Promo codes are not available yet."
                : "Invalid code. Please check and try again.";
        Alert.alert("Redeem Failed", message);
        return;
      }
      // Die Gutschrift passiert seit Migration 017 in derselben Transaktion wie
      // das Einlösen (`redeem_promo_code`). Hier darf nicht nachgebucht werden,
      // sonst zählt jeder Code doppelt.
      if (result.user && latestUser.current?.id === currentUser.id) {
        setCurrentUser(result.user);
      }
      await refreshUsers();
      if (mountedRef.current) {
        setRedeemCode("");
      }
      Alert.alert("Success", "Code redeemed successfully.");
    } catch (e) {
      Alert.alert("Error", "Failed to redeem code.");
      reportError(e as Error, { scope: "event_passes", action: "redeem_code" });
    } finally {
      redeemingRef.current = false;
      if (mountedRef.current) {
        setRedeeming(false);
      }
    }
  }, [currentUser, redeemCode, refreshUsers, setCurrentUser]);

  // In-app purchases (StoreKit 2). Credits are granted on the server by the
  // verify-iap-purchase edge function, never by the client.
  const iap = useIapPurchases({ currentUser, refreshUsers });
  const { buy } = iap;
  const handleBuyEventPass = useCallback(
    (options?: { silentSuccess?: boolean }) => buy("eventPass1", options),
    [buy],
  );
  const handleBuyLifetime = useCallback(
    (options?: { silentSuccess?: boolean }) => buy("lifetime", options),
    [buy],
  );

  const handleConsumeForStart = useCallback(async () => {
    if (!currentUser) return { ok: false, reason: "no_user" as const };
    if (hasLifetimeAccess(currentUser))
      return { ok: true, used: "lifetime" as const };
    const pricingType = getEventPricingType(new Date());
    const result = await consumeEventCredit(currentUser.id, pricingType);
    return { ...result, pricingType };
  }, [currentUser]);

  return {
    promoCodes,
    loadingCodes,
    redeemCode,
    setRedeemCode,
    redeeming,
    generating,
    refreshPromoCodes,
    handleGeneratePromoCode,
    handleRedeemPromoCode,
    handleConsumeForStart,
    purchasesAvailable: iap.available,
    eventPassPrice: iap.products.eventPass1?.displayPrice ?? null,
    lifetimePrice: iap.products.lifetime?.displayPrice ?? null,
    productsLoading: iap.productsLoading,
    retryProducts: iap.retryProducts,
    purchasing: iap.purchasing,
    restoring: iap.restoring,
    handleBuyEventPass,
    handleBuyLifetime,
    handleRestorePurchases: iap.restore,
  };
};
