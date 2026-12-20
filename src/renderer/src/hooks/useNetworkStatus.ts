import { useEffect } from "react";
import { api } from "../services/shareBy";
import { useAppStore } from "../stores/appStore";

const POLL_INTERVAL_MS = 5000;

/** Keeps the title-bar network status / local IP current (IP can change). */
export function useNetworkStatus(): void {
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const info = await api().getNetworkInfo();
        if (!cancelled) useAppStore.getState().setNetwork(info);
      } catch (error) {
        console.error("[NETWORK] Failed to read network info:", error);
      }
    };

    void load();
    const timer = setInterval(load, POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
}
