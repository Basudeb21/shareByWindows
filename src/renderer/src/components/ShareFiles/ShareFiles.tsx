import { Upload } from "lucide-react";
import type { ReadResult } from "../../services/fileSelection";
import { useFileSelectionStore } from "../../stores/fileSelectionStore";
import { DropZone } from "./DropZone";
import { SelectionList } from "./SelectionList";
import { SendBar } from "./SendBar";

export function ShareFiles() {
  const hasSelection = useFileSelectionStore((state) => state.items.length > 0);
  const addFiles = useFileSelectionStore((state) => state.addFiles);

  const handleSelected = ({ added, failed }: ReadResult) => {
    addFiles(added, failed);
    console.log(`[FILES] Added ${added.length} item(s), ${failed} failed.`);
  };

  return (
    <section className={`share-card drop-card${hasSelection ? " has-selection" : ""}`}>
      <div className="section-heading">
        <div>
          <h1>Share Files</h1>
          <p>Send files to nearby devices.</p>
        </div>
        <span className="section-icon">
          <Upload size={18} />
        </span>
      </div>

      <DropZone onSelected={handleSelected} />
      <SelectionList />
      <SendBar />

      <div className="share-footer">
        <span>SUPPORTED: ALL FILE TYPES</span>
        <span>DIRECT LAN TRANSFER</span>
      </div>
    </section>
  );
}
