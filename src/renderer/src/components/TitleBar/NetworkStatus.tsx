import { useAppStore } from "../../stores/appStore";

export function NetworkStatus() {
  const network = useAppStore((state) => state.network);

  const checking = network === null;
  const online = Boolean(network?.connected);

  const label = checking ? "CHECKING" : online ? "CONNECTED" : "OFFLINE";
  const ip = checking ? "Detecting IP..." : network?.ip ?? "No network";

  return (
    <div className="titlebar-right">
      <span className={`connection-dot${online || checking ? "" : " offline"}`} />
      <span className={`network-status${online || checking ? "" : " offline"}`}>{label}</span>
      <span className="network-divider" />
      <span className="network-ip" title={network?.interfaceName ?? undefined}>{ip}</span>
    </div>
  );
}
