import { Laptop, Monitor, Smartphone } from "lucide-react";
import { useConnectionStore } from "../../stores/connectionStore";
import type { Device } from "../../types";
import { platformLabel } from "../../utils/format";

function DeviceIcon({ device }: { device: Device }) {
  if (device.platform === "android" || device.deviceType.toLowerCase() === "phone") {
    return <Smartphone size={17} />;
  }
  if (device.deviceType.toLowerCase() === "laptop") return <Laptop size={17} />;
  return <Monitor size={17} />;
}

const AVATAR_CLASS: Record<string, string> = {
  linux: "orange",
  darwin: "purple",
  android: "green",
};

export function DeviceCard({ device }: { device: Device }) {
  const connected = useConnectionStore((state) => Boolean(state.connections[device.id]));
  const pending = useConnectionStore((state) => Boolean(state.pendingOutgoing[device.id]));
  const busy = useConnectionStore((state) => Boolean(state.busy[device.id]));
  const connect = useConnectionStore((state) => state.connect);
  const disconnect = useConnectionStore((state) => state.disconnect);

  let label = "Connect";
  if (connected) label = busy ? "Disconnecting..." : "Disconnect";
  else if (busy) label = "Sending...";
  else if (pending) label = "Pending...";

  return (
    <div className="device-card">
      <div className={`device-avatar ${AVATAR_CLASS[device.platform] ?? ""}`}>
        <DeviceIcon device={device} />
      </div>

      <div className="device-info">
        <h3>{device.name}</h3>
        <p>
          {device.deviceType} • {platformLabel(device.platform)}
        </p>
        <span className="online-status">● {device.online ? "Online" : "Offline"}</span>
      </div>

      <button
        type="button"
        className={`connect-btn${connected ? " connected" : ""}`}
        disabled={busy || (pending && !connected)}
        onClick={() => (connected ? disconnect(device.id) : connect(device.id))}
      >
        {label}
      </button>
    </div>
  );
}
