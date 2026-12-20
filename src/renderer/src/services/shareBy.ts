import type { ShareByApi } from "../types";

/**
 * Typed access to the preload bridge. The renderer never touches Node.js or
 * ipcRenderer directly; everything privileged goes through window.shareBy.
 */
export function api(): ShareByApi {
  if (!window.shareBy) {
    throw new Error("ShareBy preload API is unavailable. Run the app through Electron.");
  }
  return window.shareBy;
}

export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
