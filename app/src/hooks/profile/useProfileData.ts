import { useCallback, useEffect, useRef, useState } from "react";
import { getBeersByUser, getUserAchievements } from "@/services/supabase";
import { reportError } from "@/utils/logger";
import type { Achievement, Beer, Event, User } from "@/services/supabase";

type ProfileData = {
  beers: Beer[];
  roundBeers: Beer[];
  achievements: Achievement[];
  loading: boolean;
  refreshing: boolean;
  refresh: () => void;
};

const getCurrentRoundBeers = (
  userBeers: Beer[],
  activeEventId?: string | null,
) =>
  activeEventId ? userBeers.filter((b) => b.event_id === activeEventId) : [];

export function useProfileData(
  currentUser: User | null,
  activeEvent: Event | null,
): ProfileData {
  const [beers, setBeers] = useState<Beer[]>([]);
  const [roundBeers, setRoundBeers] = useState<Beer[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);
  const requestGenRef = useRef(0);

  // During the render: the data of the previous person must never be shown.
  const [ownerId, setOwnerId] = useState(currentUser?.id);
  if (ownerId !== currentUser?.id) {
    setOwnerId(currentUser?.id);
    setBeers([]);
    setRoundBeers([]);
    setAchievements([]);
    setLoading(true);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchData = useCallback(async () => {
    const gen = ++requestGenRef.current;
    if (!currentUser) {
      setBeers([]);
      setRoundBeers([]);
      setAchievements([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [userBeers, userAchievements] = await Promise.all([
        getBeersByUser(currentUser.id),
        getUserAchievements(currentUser.id),
      ]);
      if (!mountedRef.current || requestGenRef.current !== gen) return;
      setBeers(userBeers);
      setRoundBeers(getCurrentRoundBeers(userBeers, activeEvent?.id));
      setAchievements(userAchievements);
    } catch (e) {
      if (!mountedRef.current || requestGenRef.current !== gen) return;
      reportError(new Error("Failed to fetch profile data"), {
        scope: "profile",
        action: "fetch_profile_data",
        metadata: { cause: e instanceof Error ? e.message : String(e) },
      });
    } finally {
      if (mountedRef.current && requestGenRef.current === gen) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [activeEvent?.id, currentUser]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  return {
    beers,
    roundBeers,
    achievements,
    loading,
    refreshing,
    refresh,
  };
}
