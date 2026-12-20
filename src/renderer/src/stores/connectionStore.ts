import { create } from "zustand";
import type { Connection, IncomingConnectionRequest } from "../types";
import { api, errorMessage } from "../services/shareBy";
import { useAppStore } from "./appStore";

interface ConnectionState {
  /** Active connections keyed by device ID. */
  connections: Record<string, Connection>;
  /** Device IDs with an outgoing request awaiting an answer. */
  pendingOutgoing: Record<string, true>;
  /** Device IDs with a connect/disconnect call in flight. */
  busy: Record<string, true>;
  /** Incoming requests; the first one is shown in the modal. */
  incoming: IncomingConnectionRequest[];
  responding: boolean;

  setConnections: (connections: Connection[]) => void;
  clearPending: (deviceId: string) => void;
  enqueueIncoming: (request: IncomingConnectionRequest) => void;
  removeIncoming: (requestId: string) => void;

  connect: (deviceId: string) => Promise<void>;
  disconnect: (deviceId: string) => Promise<void>;
  respond: (accepted: boolean) => Promise<void>;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _removed, ...rest } = record;
  return rest;
}

export const useConnectionStore = create<ConnectionState>((set, get) => ({
  connections: {},
  pendingOutgoing: {},
  busy: {},
  incoming: [],
  responding: false,

  setConnections: (list) => {
    const connections: Record<string, Connection> = {};
    for (const connection of Array.isArray(list) ? list : []) {
      connections[connection.id] = connection;
    }

    // A connected device is no longer "pending".
    set((state) => {
      let pendingOutgoing = state.pendingOutgoing;
      for (const id of Object.keys(connections)) {
        if (pendingOutgoing[id]) pendingOutgoing = without(pendingOutgoing, id);
      }
      return { connections, pendingOutgoing };
    });
  },

  clearPending: (deviceId) =>
    set((state) => ({ pendingOutgoing: without(state.pendingOutgoing, deviceId) })),

  enqueueIncoming: (request) =>
    set((state) =>
      state.incoming.some((item) => item.requestId === request.requestId)
        ? state
        : { incoming: [...state.incoming, request] },
    ),

  removeIncoming: (requestId) =>
    set((state) => ({
      incoming: state.incoming.filter((item) => item.requestId !== requestId),
    })),

  connect: async (deviceId) => {
    const notify = useAppStore.getState().notify;
    set((state) => ({ busy: { ...state.busy, [deviceId]: true } }));

    try {
      const result = await api().requestConnection(deviceId);

      if (result.success) {
        set((state) => ({ pendingOutgoing: { ...state.pendingOutgoing, [deviceId]: true } }));
      } else {
        notify("error", result.error || "Unable to send connection request.");
      }
    } catch (error) {
      console.error("Connection request failed:", error);
      notify("error", errorMessage(error, "Unable to send connection request."));
    } finally {
      set((state) => ({ busy: without(state.busy, deviceId) }));
    }
  },

  disconnect: async (deviceId) => {
    const notify = useAppStore.getState().notify;
    set((state) => ({ busy: { ...state.busy, [deviceId]: true } }));

    try {
      const result = await api().disconnectDevice(deviceId);
      if (!result.success) notify("error", result.error || "Unable to disconnect.");
    } catch (error) {
      console.error("Disconnect failed:", error);
      notify("error", "Unable to disconnect.");
    } finally {
      set((state) => ({ busy: without(state.busy, deviceId) }));
    }
  },

  respond: async (accepted) => {
    const request = get().incoming[0];
    if (!request || get().responding) return;

    const notify = useAppStore.getState().notify;
    set({ responding: true });

    try {
      const result = await api().respondConnection(request.requestId, accepted);
      if (!result.success) notify("error", result.error || "Unable to respond to request.");
    } catch (error) {
      console.error(error);
      notify("error", accepted ? "Unable to accept connection." : "Unable to reject connection.");
    } finally {
      set({ responding: false });
      get().removeIncoming(request.requestId);
    }
  },
}));
