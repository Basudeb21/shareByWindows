import type { SelectedFile, SendResult } from "../types";
import { api } from "./shareBy";

/**
 * Sends the current selection to a connected device.
 *
 * The UI only talks to this service (and through it to `window.shareBy`), so
 * a mobile build can swap in its own `ShareByApi` implementation without any
 * component changes.
 */
export async function sendSelection(deviceId: string, items: SelectedFile[]): Promise<SendResult> {
  return api().sendFiles(
    deviceId,
    items.map((item) => ({ path: item.path, relativePath: item.relativePath })),
  );
}

export function cancelTransfer(transferId: string) {
  return api().cancelTransfer(transferId);
}
