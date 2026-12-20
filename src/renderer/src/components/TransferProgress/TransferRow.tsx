import { ArrowDownToLine, ArrowUpFromLine, X } from "lucide-react";
import { cancelTransfer } from "../../services/transfers";
import type { Transfer } from "../../types";
import { formatFileSize, formatSpeed } from "../../utils/format";

export function TransferRow({ transfer }: { transfer: Transfer }) {
  const percent =
    transfer.totalBytes > 0
      ? Math.min(100, Math.round((transfer.transferredBytes / transfer.totalBytes) * 100))
      : 0;

  const Icon = transfer.direction === "incoming" ? ArrowDownToLine : ArrowUpFromLine;

  return (
    <div className="transfer-item">
      <div className="transfer-top">
        <span className="transfer-name">
          <Icon size={13} /> {transfer.name}
        </span>
        <span className="transfer-percent">
          {percent}%
          {transfer.direction === "outgoing" && (transfer.status === "active" || transfer.status === "queued") && (
            <button
              type="button"
              className="transfer-cancel"
              title="Cancel transfer"
              onClick={() => void cancelTransfer(transfer.id)}
            >
              <X size={13} />
            </button>
          )}
        </span>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${percent}%` }} />
      </div>

      <div className="transfer-details">
        <span>
          {transfer.direction === "incoming" ? "From" : "To"} {transfer.deviceName}
          {transfer.fileCount && transfer.fileCount > 1
            ? ` · ${transfer.filesDone ?? 0}/${transfer.fileCount} files`
            : ""}
        </span>
        <span>
          {formatFileSize(transfer.transferredBytes)} / {formatFileSize(transfer.totalBytes)}
          {transfer.status === "active" && transfer.speed > 0 ? ` · ${formatSpeed(transfer.speed)}` : ""}
          {transfer.status !== "active" ? ` · ${transfer.status}` : ""}
        </span>
      </div>
    </div>
  );
}
