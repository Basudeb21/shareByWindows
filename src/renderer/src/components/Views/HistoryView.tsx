import { TransferProgress } from "../TransferProgress/TransferProgress";

export function HistoryView() {
  return (
    <main className="single-view">
      <TransferProgress
        scope="finished"
        title="Transfer History"
        subtitle="Completed and failed transfers."
        emptyTitle="No history yet"
        emptyDescription="Finished transfers will be listed here."
      />
    </main>
  );
}
