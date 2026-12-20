import { ChevronDown, ChevronRight, Folder, X } from "lucide-react";
import { formatFileSize } from "../../utils/format";
import type { SelectedFile, SelectedFolderGroup } from "../../types";
import { FileRow } from "./FileRow";

interface Props {
  group: SelectedFolderGroup;
  expanded: boolean;
  onToggle: (groupId: string) => void;
  onRemoveGroup: (groupId: string) => void;
  onRemoveFile: (fileId: string) => void;
}

/** Path shown inside the group: everything after the folder's own name. */
function nestedLabel(file: SelectedFile): string {
  return file.relativePath.split(/[\\/]/).slice(1).join("/") || file.name;
}

export function FolderGroup({ group, expanded, onToggle, onRemoveGroup, onRemoveFile }: Props) {
  return (
    <div className="selection-group">
      <div className="selection-group-header">
        <button
          type="button"
          className="selection-toggle"
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse folder" : "Expand folder"}
          onClick={() => onToggle(group.id)}
        >
          {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        <span className="selection-folder-icon">
          <Folder size={16} />
        </span>

        <div className="selection-group-details">
          <strong title={group.id}>{group.name}</strong>
          <span>
            {group.files.length} {group.files.length === 1 ? "file" : "files"} · {formatFileSize(group.totalSize)}
          </span>
        </div>

        <button
          type="button"
          className="selection-remove"
          aria-label={`Remove folder ${group.name}`}
          title="Remove folder"
          onClick={() => onRemoveGroup(group.id)}
        >
          <X size={14} />
        </button>
      </div>

      {expanded && (
        <div className="selection-group-files">
          {group.files.map((file) => (
            <FileRow key={file.id} file={file} label={nestedLabel(file)} variant="nested" onRemove={onRemoveFile} />
          ))}
        </div>
      )}
    </div>
  );
}
