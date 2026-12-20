import { create } from "zustand";
import type { Device } from "../types";
import { api } from "../services/shareBy";

interface DeviceState {
  devices: Device[];
  search: string;
  refreshing: boolean;

  setDevices: (devices: Device[]) => void;
  setSearch: (search: string) => void;
  refresh: () => Promise<void>;
}

export const useDeviceStore = create<DeviceState>((set) => ({
  devices: [],
  search: "",
  refreshing: false,

  setDevices: (devices) => set({ devices: Array.isArray(devices) ? devices : [] }),
  setSearch: (search) => set({ search }),

  refresh: async () => {
    set({ refreshing: true });
    try {
      const devices = await api().getDevices();
      set({ devices: Array.isArray(devices) ? devices : [] });
    } catch (error) {
      console.error("[DEVICES] Refresh failed:", error);
    } finally {
      set({ refreshing: false });
    }
  },
}));

/** Devices matching the search box (name or platform), as the original UI did. */
export function filterDevices(devices: Device[], search: string): Device[] {
  const query = search.trim().toLowerCase();
  if (!query) return devices;
  return devices.filter(
    (device) =>
      (device.name || "").toLowerCase().includes(query) ||
      (device.platform || "").toLowerCase().includes(query),
  );
}
