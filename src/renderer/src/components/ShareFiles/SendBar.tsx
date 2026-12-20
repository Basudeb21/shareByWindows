import { Send } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { errorMessage } from "../../services/shareBy";
import { sendSelection } from "../../services/transfers";
import { useAppStore } from "../../stores/appStore";
import { useConnectionStore } from "../../stores/connectionStore";
import { useFileSelectionStore } from "../../stores/fileSelectionStore";

/** Chooses a connected device and starts sending the current selection. */
export function SendBar() {
  const items = useFileSelectionStore((state) => state.items);
  const connections = useConnectionStore((state) => state.connections);
  const notify = useAppStore((state) => state.notify);

  const devices = useMemo(() => Object.values(connections), [connections]);
  const [selectedId, setSelectedId] = useState("");
  const [sending, setSending] = useState(false);

  // Keep the chosen device valid as connections come and go.
  useEffect(() => {
    if (!devices.some((device) => device.id === selectedId)) {
      setSelectedId(devices[0]?.id ?? "");
    }
  }, [devices, selectedId]);

  if (!items.length) return null;

  const target = devices.find((device) => device.id === selectedId);

  const send = async () => {
    if (!target || sending) return;
    setSending(true);

    try {
      const result = await sendSelection(target.id, items);

      if (!result.success) {
        notify("error", result.error || "Unable to start the transfer.");
        return;
      }

      notify(
        "info",
        `Sending ${items.length} file${items.length === 1 ? "" : "s"} to ${target.name}.` +
          (result.skipped ? ` ${result.skipped} unreadable file(s) were skipped.` : ""),
      );
    } catch (error) {
      console.error("[TRANSFER] Send failed:", error);
      notify("error", errorMessage(error, "Unable to start the transfer."));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="send-bar">
      {devices.length > 1 && (
        <select
          className="send-target"
          value={selectedId}
          onChange={(event) => setSelectedId(event.target.value)}
          aria-label="Send to device"
        >
          {devices.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name}
            </option>
          ))}
        </select>
      )}

      <button type="button" className="send-btn" disabled={!target || sending} onClick={() => void send()}>
        <Send size={14} />
        {target ? (sending ? "Starting..." : `Send to ${target.name}`) : "Connect to a device to send"}
      </button>
    </div>
  );
}
