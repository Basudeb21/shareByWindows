import { create } from "zustand";
import type { Connection, Device } from "../types";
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

/**
 * Discovery (mDNS) can briefly lose a device that is still connected, e.g. when
 * its record expires. A connected device must never vanish from the list, so
 * connections that discovery does not currently report are added back.
 */
export function withConnectedDevices(
  discovered: Device[],
  connections: Record<string, Connection>,
): Device[] {
  const known = new Set(discovered.map((device) => device.id));

  const connectedOnly: Device[] = Object.values(connections)
    .filter((connection) => !known.has(connection.id))
    .map((connection) => ({
      id: connection.id,
      name: connection.name,
      platform: connection.platform,
      deviceType: connection.platform === "android" || connection.platform === "ios" ? "Phone" : "Desktop",
      ip: connection.ip,
      port: connection.port ?? 0,
      online: true,
    }));

  return [...discovered, ...connectedOnly];
}
