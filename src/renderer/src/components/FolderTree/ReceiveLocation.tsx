import { api } from "../../services/shareBy";
import { useAppStore } from "../../stores/appStore";

const DEFAULT_LABEL = "Downloads / ShareBy";

export function ReceiveLocation() {
  const receivePath = useAppStore((state) => state.receivePath);
  const setReceivePath = useAppStore((state) => state.setReceivePath);
  const notify = useAppStore((state) => state.notify);

  const change = async () => {
    try {
      const selected = await api().selectFolder();
      if (!selected) return;

      const result = await api().setReceivePath(selected);
      if (!result.success) {
        notify("error", result.error || "Unable to use that folder.");
        return;
      }

      setReceivePath(selected);
      console.log("[FILESYSTEM] Receive destination changed:", selected);
    } catch (error) {
      console.error("[FILESYSTEM] Destination selection failed:", error);
      notify("error", "Unable to select receive location.");
    }
  };

  return (
    <div className="receive-location">
      <span className="location-label">RECEIVE LOCATION</span>
      <div className="location-path" title={receivePath ?? undefined}>
        {receivePath ?? DEFAULT_LABEL}
      </div>
      <button type="button" onClick={() => void change()}>
        Change Location
      </button>
    </div>
  );
}
