import { create } from "zustand";
import type { AppNotice, AppTab, NetworkInfo } from "../types";

interface AppState {
  activeTab: AppTab;
  network: NetworkInfo | null;
  /** Chosen receive destination; null means the default (Downloads / ShareBy). */
  receivePath: string | null;
  notices: AppNotice[];

  setActiveTab: (tab: AppTab) => void;
  setNetwork: (network: NetworkInfo | null) => void;
  setReceivePath: (path: string | null) => void;
  notify: (kind: AppNotice["kind"], text: string) => void;
  dismissNotice: (id: string) => void;
}

const NOTICE_LIFETIME_MS = 6000;

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: "devices",
  network: null,
  receivePath: null,
  notices: [],

  setActiveTab: (activeTab) => set({ activeTab }),
  setNetwork: (network) => set({ network }),
  setReceivePath: (receivePath) => set({ receivePath }),

  notify: (kind, text) => {
    const id = crypto.randomUUID();
    set((state) => ({ notices: [...state.notices, { id, kind, text }].slice(-4) }));
    setTimeout(() => get().dismissNotice(id), NOTICE_LIFETIME_MS);
  },

  dismissNotice: (id) =>
    set((state) => ({ notices: state.notices.filter((notice) => notice.id !== id) })),
}));
