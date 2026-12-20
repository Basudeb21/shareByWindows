import { X } from "lucide-react";
import { getFileIcon } from "../../services/fileSelection";
import { formatFileSize } from "../../utils/format";
import type { SelectedFile } from "../../types";

interface Props {
  file: SelectedFile;
  /** Name to show; defaults to the file name. Used for paths inside a folder. */
  label?: string;
  variant: "individual" | "nested";
  onRemove: (id: string) => void;
}

export function FileRow({ file, label, variant, onRemove }: Props) {
  return (
    <div className={variant === "individual" ? "selection-individual" : "selection-file-row"}>
      <span className="selection-file-icon">{getFileIcon(file.name)}</span>
      <span className="selection-file-name" title={file.path}>
        {label || file.name}
      </span>
      <span className="selection-file-size">{formatFileSize(file.size)}</span>
      <button
        type="button"
        className="selection-remove-file"
        aria-label={`Remove ${file.name}`}
        title="Remove file"
        onClick={() => onRemove(file.id)}
      >
        <X size={13} />
      </button>
    </div>
  );
}
