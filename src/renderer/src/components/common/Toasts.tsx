import { X } from "lucide-react";
import { useAppStore } from "../../stores/appStore";

/** Non-blocking replacement for the old alert() dialogs. */
export function Toasts() {
  const notices = useAppStore((state) => state.notices);
  const dismiss = useAppStore((state) => state.dismissNotice);

  if (!notices.length) return null;

  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {notices.map((notice) => (
        <div key={notice.id} className={`toast ${notice.kind}`}>
          <span>{notice.text}</span>
          <button type="button" aria-label="Dismiss" onClick={() => dismiss(notice.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
