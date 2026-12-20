import { create } from "zustand";
import type { Transfer } from "../types";

/**
 * UI state for transfers. The main-process transfer engine pushes every
 * progress/status change through `transfer:updated`; useShareByEvents feeds
 * them into this store.
 */
interface TransferState {
  transfers: Transfer[];

  upsertTransfer: (transfer: Transfer) => void;
  removeTransfer: (id: string) => void;
  clearFinished: () => void;
}

export const useTransferStore = create<TransferState>((set) => ({
  transfers: [],

  upsertTransfer: (transfer) =>
    set((state) => {
      const exists = state.transfers.some((item) => item.id === transfer.id);
      return {
        transfers: exists
          ? state.transfers.map((item) => (item.id === transfer.id ? transfer : item))
          : [...state.transfers, transfer],
      };
    }),

  removeTransfer: (id) =>
    set((state) => ({ transfers: state.transfers.filter((item) => item.id !== id) })),

  clearFinished: () =>
    set((state) => ({
      transfers: state.transfers.filter(
        (item) => item.status === "active" || item.status === "queued" || item.status === "paused",
      ),
    })),
}));

export const isFinished = (transfer: Transfer): boolean =>
  transfer.status === "completed" || transfer.status === "failed" || transfer.status === "cancelled";
