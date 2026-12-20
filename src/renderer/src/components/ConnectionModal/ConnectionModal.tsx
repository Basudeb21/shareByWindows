import { ArrowLeftRight } from "lucide-react";
import { useConnectionStore } from "../../stores/connectionStore";
import { platformLabel } from "../../utils/format";

/** Shows the oldest pending incoming request. Accept / reject go through IPC. */
export function ConnectionModal() {
  const request = useConnectionStore((state) => state.incoming[0]);
  const queued = useConnectionStore((state) => state.incoming.length - 1);
  const responding = useConnectionStore((state) => state.responding);
  const respond = useConnectionStore((state) => state.respond);

  if (!request) return null;

  return (
    <div className="modal-overlay show" role="dialog" aria-modal="true" aria-labelledby="connection-modal-title">
      <div className="modal">
        <div className="modal-icon">
          <ArrowLeftRight size={22} />
        </div>

        <h2 id="connection-modal-title">Connection Request</h2>

        <p>
          Connect with <strong>{request.name || "Unknown device"}</strong>?
        </p>
        <p className="modal-meta">
          {platformLabel(request.platform)}
          {request.ip ? ` • ${request.ip}` : ""}
          {queued > 0 ? ` • ${queued} more waiting` : ""}
        </p>

        <div className="modal-actions">
          <button type="button" className="reject-btn" disabled={responding} onClick={() => void respond(false)}>
            Cancel
          </button>
          <button type="button" className="accept-btn" disabled={responding} onClick={() => void respond(true)}>
            Connect
          </button>
        </div>
      </div>
    </div>
  );
}
