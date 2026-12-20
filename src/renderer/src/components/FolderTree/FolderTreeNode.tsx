import { ChevronDown, ChevronRight, Folder, FolderPlus, HardDrive, LayoutGrid, Loader } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "../../services/shareBy";
import { fromFolderListing } from "../../services/fileSelection";
import { useAppStore } from "../../stores/appStore";
import { useFileSelectionStore } from "../../stores/fileSelectionStore";
import type { FolderNode } from "../../types";

interface Props {
  node: FolderNode;
  level?: number;
}

function NodeIcon({ type }: { type: FolderNode["type"] }) {
  if (type === "group") return <LayoutGrid size={14} />;
  if (type === "drive") return <HardDrive size={14} />;
  return <Folder size={14} />;
}

/** One row of the recursive filesystem tree; children load lazily on expand. */
export function FolderTreeNode({ node, level = 0 }: Props) {
  const selected = useAppStore((state) => Boolean(node.path) && state.receivePath === node.path);
  const setReceivePath = useAppStore((state) => state.setReceivePath);

  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FolderNode[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");

  const isGroup = node.type === "group";
  const empty = children !== null && children.length === 0;

  const toggle = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }

    if (children === null) {
      setState("loading");
      try {
        if (isGroup) {
          setChildren(node.children ?? []);
        } else {
          const result = await api().readFolder(node.path ?? "");
          if (!result.success) throw new Error(result.error);
          setChildren(result.data);
        }
        setState("idle");
      } catch (error) {
        console.error("[FILESYSTEM] Folder expansion failed:", errorMessage(error));
        setState("error");
        return;
      }
    }

    setExpanded(true);
  };

  const select = () => {
    if (!node.path) return;
    setReceivePath(node.path);
    console.log("[FILESYSTEM] Receive destination selected:", node.path);
  };

  const [sharing, setSharing] = useState(false);
  const canShare = Boolean(node.path) && node.type !== "drive" && node.type !== "root";

  const shareFolder = async () => {
    if (!node.path || sharing) return;
    const notify = useAppStore.getState().notify;
    setSharing(true);

    try {
      const result = await api().listFolderFiles(node.path);
      if (!result.success) throw new Error(result.error);

      const files = fromFolderListing(result.data);
      if (!files.length) {
        notify("info", `"${result.data.rootName}" has no files to share.`);
        return;
      }

      useFileSelectionStore.getState().addFiles(files);
      notify(
        result.data.truncated ? "error" : "success",
        result.data.truncated
          ? `Added the first ${files.length} files of "${result.data.rootName}" (folder is too large).`
          : `Added "${result.data.rootName}" (${files.length} ${files.length === 1 ? "file" : "files"}) to Share Files.`,
      );
    } catch (error) {
      console.error("[FILESYSTEM] Share folder failed:", error);
      notify("error", errorMessage(error, "Unable to add folder."));
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="folder-node">
      <div
        className={`folder-tree-row${selected ? " selected" : ""}`}
        style={{ paddingLeft: `${8 + level * 14}px` }}
      >
        <button
          type="button"
          className="folder-expand"
          disabled={empty}
          aria-expanded={expanded}
          aria-label={expanded ? "Collapse" : "Expand"}
          onClick={() => void toggle()}
        >
          {state === "loading" ? (
            <Loader size={12} className="spin" />
          ) : state === "error" ? (
            "!"
          ) : empty ? (
            "·"
          ) : expanded ? (
            <ChevronDown size={13} />
          ) : (
            <ChevronRight size={13} />
          )}
        </button>

        <button type="button" className="folder-select" title={node.path} onClick={select}>
          <span className="folder-tree-icon">
            <NodeIcon type={node.type} />
          </span>
          <span className="folder-tree-name">{node.name}</span>
        </button>

        {canShare && (
          <button
            type="button"
            className="folder-share"
            title="Add this folder to Share Files"
            aria-label={`Add folder ${node.name} to Share Files`}
            disabled={sharing}
            onClick={() => void shareFolder()}
          >
            {sharing ? <Loader size={13} className="spin" /> : <FolderPlus size={13} />}
          </button>
        )}
      </div>

      {expanded && children && children.length > 0 && (
        <div className="folder-children">
          {children.map((child) => (
            <FolderTreeNode key={child.path ?? child.name} node={child} level={level + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
