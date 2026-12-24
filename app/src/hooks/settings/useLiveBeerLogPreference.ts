import { useCallback, useEffect, useState } from "react";
import {
  getLiveBeerLogPreference,
  setLiveBeerLogPreference,
} from "@/utils/beerLogPreferences";

export const useLiveBeerLogPreference = () => {
  const [enabled, setEnabled] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    getLiveBeerLogPreference()
      .then((value) => {
        if (!mounted) return;
        setEnabled(value);
        setLoaded(true);
      })
      .catch(() => {
        if (mounted) setLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const toggle = useCallback(async (value: boolean) => {
    setEnabled(value);
    await setLiveBeerLogPreference(value);
  }, []);

  return { enabled, loaded, toggle };
};
