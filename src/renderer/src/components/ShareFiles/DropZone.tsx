import { FolderOpen, Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { captureDroppedItems, readDroppedItems, readFileList, type ReadResult } from "../../services/fileSelection";

interface Props {
  onSelected: (result: ReadResult) => void;
}

// Non-standard but supported by Chromium/Electron: folder selection via <input>.
const FOLDER_INPUT_ATTRS = { webkitdirectory: "", directory: "" } as Record<string, string>;

export function DropZone({ onSelected }: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length) onSelected(readFileList(files));
    event.target.value = ""; // allow re-selecting the same item
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);

    // Must happen synchronously: dataTransfer items die after this handler returns.
    const items = captureDroppedItems(event.dataTransfer);
    if (!items.length) return;

    void readDroppedItems(items).then(onSelected);
  };

  return (
    <div
      className={`drop-zone${dragging ? " drag-active" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={handleDrop}
    >
      <div className="upload-icon">
        <Upload size={30} />
      </div>

      <h3>Drop your files here</h3>
      <p>Drag and drop files or folders from your computer</p>
      <span className="or-text">OR</span>

      <div className="browse-actions">
        <button type="button" className="browse-btn" onClick={() => fileInput.current?.click()}>
          Browse Files
        </button>
        <button type="button" className="browse-btn" onClick={() => folderInput.current?.click()}>
          <FolderOpen size={13} /> Browse Folders
        </button>
      </div>

      <input ref={fileInput} type="file" multiple hidden onChange={handleInput} />
      <input ref={folderInput} type="file" multiple hidden onChange={handleInput} {...FOLDER_INPUT_ATTRS} />
    </div>
  );
}
