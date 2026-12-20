import { useMemo } from "react";
import { groupSelection, useFileSelectionStore } from "../../stores/fileSelectionStore";
import { formatFileSize } from "../../utils/format";
import { FileRow } from "./FileRow";
import { FolderGroup } from "./FolderGroup";

export function SelectionList() {
  const items = useFileSelectionStore((state) => state.items);
  const expandedGroups = useFileSelectionStore((state) => state.expandedGroups);
  const notice = useFileSelectionStore((state) => state.notice);
  const { removeFile, removeGroup, clearAll, toggleGroup } = useFileSelectionStore.getState();

  const { groups, individual } = useMemo(() => groupSelection(items), [items]);
  const totalSize = useMemo(() => items.reduce((sum, item) => sum + item.size, 0), [items]);

  if (!items.length) {
    return notice ? <div className="selected-files has-items"><div className="selection-notice">{notice}</div></div> : null;
  }

  return (
    <div className="selected-files has-items">
      <div className="selection-header">
        <div className="selection-summary-info">
          <strong>{items.length} items selected</strong>
          <span>{formatFileSize(totalSize)}</span>
        </div>
        <button type="button" className="clear-selection" onClick={clearAll}>
          Clear all
        </button>
      </div>

      <div className="selection-list">
        {groups.map((group) => (
          <FolderGroup
            key={group.id}
            group={group}
            expanded={Boolean(expandedGroups[group.id])}
            onToggle={toggleGroup}
            onRemoveGroup={removeGroup}
            onRemoveFile={removeFile}
          />
        ))}

        {individual.map((file) => (
          <FileRow key={file.id} file={file} variant="individual" onRemove={removeFile} />
        ))}
      </div>

      {notice && <div className="selection-notice">{notice}</div>}
    </div>
  );
}
