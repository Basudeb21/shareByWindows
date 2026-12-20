import { create } from "zustand";
import type { SelectedFile, SelectedFolderGroup } from "../types";

interface FileSelectionState {
  items: SelectedFile[];
  /** IDs of folder groups that are expanded in the list. */
  expandedGroups: Record<string, true>;
  notice: string;

  addFiles: (files: SelectedFile[], failed?: number) => void;
  removeFile: (id: string) => void;
  removeGroup: (groupId: string) => void;
  clearAll: () => void;
  toggleGroup: (groupId: string) => void;
}

export const useFileSelectionStore = create<FileSelectionState>((set) => ({
  items: [],
  expandedGroups: {},
  notice: "",

  addFiles: (files, failed = 0) =>
    set((state) => {
      const known = new Set(state.items.map((item) => item.path));
      const fresh: SelectedFile[] = [];

      for (const file of files) {
        if (known.has(file.path)) continue; // prevent duplicates
        known.add(file.path);
        fresh.push(file);
      }

      return {
        items: fresh.length ? [...state.items, ...fresh] : state.items,
        notice: failed
          ? `${failed} item(s) could not be added. Check the console for details.`
          : "",
      };
    }),

  removeFile: (id) =>
    set((state) => ({ items: state.items.filter((item) => item.id !== id) })),

  removeGroup: (groupId) =>
    set((state) => {
      const { [groupId]: _removed, ...expandedGroups } = state.expandedGroups;
      return {
        items: state.items.filter((item) => item.groupId !== groupId),
        expandedGroups,
      };
    }),

  clearAll: () => set({ items: [], expandedGroups: {}, notice: "" }),

  toggleGroup: (groupId) =>
    set((state) => {
      if (state.expandedGroups[groupId]) {
        const { [groupId]: _removed, ...rest } = state.expandedGroups;
        return { expandedGroups: rest };
      }
      return { expandedGroups: { ...state.expandedGroups, [groupId]: true } };
    }),
}));

/** Splits the flat selection into folder groups and individually chosen files. */
export function groupSelection(items: SelectedFile[]): {
  groups: SelectedFolderGroup[];
  individual: SelectedFile[];
} {
  const groups = new Map<string, SelectedFolderGroup>();
  const individual: SelectedFile[] = [];

  for (const item of items) {
    if (item.groupId && item.groupName) {
      let group = groups.get(item.groupId);
      if (!group) {
        group = { id: item.groupId, name: item.groupName, files: [], totalSize: 0 };
        groups.set(item.groupId, group);
      }
      group.files.push(item);
      group.totalSize += item.size;
    } else {
      individual.push(item);
    }
  }

  return { groups: Array.from(groups.values()), individual };
}
