import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { createBeerStamp, Event, User } from "@/services/supabase";
import { reportError } from "@/utils/logger";
import { isRefusedByServer, showJoinFirst } from "@/utils/joinFirst";
import { showNoActiveRound, showNotAuthorized } from "@/utils/add/addHelpers";

type QrMode = "stamp" | "log" | "participant_log";

type UseStampQrParams = {
  activeEvent: Event | null;
  currentUser: User | null;
  selectedUser: User | null;
  canIssueStamps: boolean;
  setQrMode: (mode: QrMode) => void;
  setStampId: (stampId: string | undefined) => void;
  openQrModal: () => void;
};

export const useStampQr = ({
  activeEvent,
  currentUser,
  selectedUser,
  canIssueStamps,
  setQrMode,
  setStampId,
  openQrModal,
}: UseStampQrParams) => {
  const [stampLoading, setStampLoading] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleStampQr = useCallback(async () => {
    if (inFlightRef.current) return;
    if (!canIssueStamps) {
      showNotAuthorized("Only admins can issue stamp QR codes.");
      return;
    }
    if (!activeEvent) {
      showNoActiveRound("Start a round before issuing stamp QR codes.");
      return;
    }
    if (!selectedUser || !currentUser) return;
    inFlightRef.current = true;
    setStampLoading(true);
    try {
      const result = await createBeerStamp(
        selectedUser.id,
        activeEvent.id,
        currentUser.id,
      );
      if (!mountedRef.current) return;
      if (result.fallbackLegacy) {
        Alert.alert(
          "Legacy QR",
          "Stamp table is not available yet. A legacy QR will be generated (not one-time).",
        );
        setQrMode("stamp");
        setStampId(undefined);
      } else if (!result.stamp) {
        Alert.alert(
          "Unavailable",
          "Stamp issuance is unavailable until the database is ready.",
        );
        return;
      } else {
        setQrMode("stamp");
        setStampId(result.stamp.id);
      }
    } catch (e) {
      if (!mountedRef.current) return;
      reportError(new Error("Failed to create stamp"), {
        scope: "add",
        action: "create_stamp",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
      if (isRefusedByServer(e) && selectedUser.id !== currentUser.id) {
        showJoinFirst(selectedUser.name);
      } else {
        Alert.alert("Error", "Could not create stamp QR.");
      }
      return;
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setStampLoading(false);
      }
    }
    if (mountedRef.current) {
      openQrModal();
    }
  }, [
    activeEvent,
    canIssueStamps,
    currentUser,
    openQrModal,
    selectedUser,
    setQrMode,
    setStampId,
  ]);

  return { stampLoading, handleStampQr };
};
