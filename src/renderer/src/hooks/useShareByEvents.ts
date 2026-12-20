import { useEffect } from "react";
import { api } from "../services/shareBy";
import { useAppStore } from "../stores/appStore";
import { useConnectionStore } from "../stores/connectionStore";
import { useDeviceStore } from "../stores/deviceStore";
import { isFinished, useTransferStore } from "../stores/transferStore";
import { formatFileSize } from "../utils/format";

/**
 * Loads initial state and subscribes to every main-process event, feeding the
 * Zustand stores. Mounted once in <App/>.
 */
export function useShareByEvents(): void {
  useEffect(() => {
    const bridge = api();
    const notify = useAppStore.getState().notify;
    const connectionStore = useConnectionStore.getState();
    const deviceStore = useDeviceStore.getState();

    const unsubscribe = [
      bridge.onDevicesUpdated(deviceStore.setDevices),
      bridge.onConnectionsUpdated(connectionStore.setConnections),

      bridge.onConnectionRequest((request) => {
        console.log("[UI] Incoming connection request:", request);
        useConnectionStore.getState().enqueueIncoming(request);
      }),

      bridge.onConnectionRequestExpired((data) => {
        useConnectionStore.getState().removeIncoming(data.requestId);
      }),

      bridge.onConnectionResult((result) => {
        useConnectionStore.getState().clearPending(result.deviceId);

        const name = result.deviceName;
        if (result.timeout) {
          notify(
            "error",
            name ? `Connection request to ${name} timed out.` : "Connection request timed out.",
          );
        } else if (result.accepted) {
          notify("success", `${name ?? "Device"} accepted your request.`);
        } else {
          notify("error", `${name ?? "Device"} rejected your request.`);
        }
      }),

      bridge.onTransferUpdated((transfer) => {
        const store = useTransferStore.getState();
        const previous = store.transfers.find((item) => item.id === transfer.id);
        store.upsertTransfer(transfer);

        // Toast once, when a transfer first reaches a final state.
        if (isFinished(transfer) && !(previous && isFinished(previous))) {
          const who = transfer.deviceName;
          const incoming = transfer.direction === "incoming";

          if (transfer.status === "completed") {
            notify(
              "success",
              incoming
                ? `Received ${transfer.name} (${formatFileSize(transfer.totalBytes)}) from ${who}.`
                : `Sent ${transfer.name} (${formatFileSize(transfer.totalBytes)}) to ${who}.`,
            );
          } else if (transfer.status === "failed") {
            notify(
              "error",
              `${incoming ? "Receiving from" : "Sending to"} ${who} failed${transfer.error ? `: ${transfer.error}` : "."}`,
            );
          } else if (transfer.status === "cancelled") {
            notify("info", `Transfer ${incoming ? "from" : "to"} ${who} was cancelled.`);
          }
        }
      }),

      bridge.onConnectionDisconnected((data) => {
        const name = data.deviceName ?? "Device";
        if (data.reason === "device-unreachable") {
          notify("error", `${name} is no longer reachable.`);
        } else if (data.reason === "remote-disconnect") {
          notify("info", `${name} disconnected.`);
        }
      }),
    ];

    // Initial state (main also pushes current state after the page loads).
    bridge.getDevices().then(deviceStore.setDevices).catch(console.error);
    bridge.getConnections().then(connectionStore.setConnections).catch(console.error);

    return () => unsubscribe.forEach((off) => off());
  }, []);
}
