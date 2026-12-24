import { useState, useEffect, useRef } from "react";
import NetInfo from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState(true);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const wasOnlineRef = useRef(true);

  useEffect(() => {
    let cancelled = false;
    let receivedEvent = false;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

    const clearReconnectTimeout = () => {
      if (reconnectTimeout !== null) {
        clearTimeout(reconnectTimeout);
        reconnectTimeout = null;
      }
    };

    // Initial check
    NetInfo.fetch()
      .then((state) => {
        if (cancelled || receivedEvent) return;
        const online =
          state.isConnected === true && state.isInternetReachable !== false;
        setIsOnline(online);
        wasOnlineRef.current = online;
        onlineManager.setOnline(online);
      })
      .catch(() => undefined);

    // Subscribe to changes
    const unsubscribe = NetInfo.addEventListener((state) => {
      receivedEvent = true;
      const online =
        state.isConnected === true && state.isInternetReachable !== false;

      // Detect reconnection or connectivity flap
      if (!online) {
        clearReconnectTimeout();
        setIsReconnecting(false);
      } else if (!wasOnlineRef.current && online) {
        clearReconnectTimeout();
        setIsReconnecting(true);
        reconnectTimeout = setTimeout(() => {
          reconnectTimeout = null;
          if (!cancelled) {
            setIsReconnecting(false);
          }
        }, 3000);
      }

      setIsOnline(online);
      wasOnlineRef.current = online;
      onlineManager.setOnline(online);
    });

    return () => {
      cancelled = true;
      clearReconnectTimeout();
      unsubscribe();
    };
  }, []);

  return { isOnline, isReconnecting };
}
