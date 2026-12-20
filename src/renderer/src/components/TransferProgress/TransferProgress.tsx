import { ArrowLeftRight, ArrowUpDown } from "lucide-react";
import { useMemo } from "react";
import { isFinished, useTransferStore } from "../../stores/transferStore";
import { EmptyState } from "../common/EmptyState";
import { TransferRow } from "./TransferRow";

interface Props {
  /** "active" = in-flight transfers (default); "finished" = history. */
  scope?: "active" | "finished";
  title?: string;
  subtitle?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function TransferProgress({
  scope = "active",
  title = "Share Progress",
  subtitle = "Monitor your incoming and outgoing transfers.",
  emptyTitle = "No active transfers",
  emptyDescription = "Your file transfer progress will appear here.",
}: Props) {
  const transfers = useTransferStore((state) => state.transfers);

  const visible = useMemo(
    () => transfers.filter((transfer) => (scope === "finished" ? isFinished(transfer) : !isFinished(transfer))),
    [transfers, scope],
  );

  return (
    <section className="share-card progress-card">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <span className="section-icon">
          <ArrowLeftRight size={18} />
        </span>
      </div>

      <div className="transfer-list">
        {visible.length ? (
          visible.map((transfer) => <TransferRow key={transfer.id} transfer={transfer} />)
        ) : (
          <EmptyState icon={<ArrowUpDown size={28} />} title={emptyTitle} description={emptyDescription} />
        )}
      </div>
    </section>
  );
}
