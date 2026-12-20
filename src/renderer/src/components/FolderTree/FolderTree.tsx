import { FolderTree as FolderTreeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "../../services/shareBy";
import type { FolderNode } from "../../types";
import { FolderTreeNode } from "./FolderTreeNode";
import { ReceiveLocation } from "./ReceiveLocation";

export function FolderTree() {
  const [roots, setRoots] = useState<FolderNode[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    api()
      .getFolderRoots()
      .then((result) => {
        if (cancelled) return;
        if (!result.success) throw new Error(result.error);
        setRoots(result.data.roots);
      })
      .catch((reason: unknown) => {
        console.error("[FILESYSTEM] Root loading failed:", reason);
        if (!cancelled) setError(errorMessage(reason));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <aside className="panel folders-panel">
      <div className="panel-heading">
        <div>
          <h2>Folders</h2>
          <p>Receive destination</p>
        </div>
        <span className="folder-icon">
          <FolderTreeIcon size={16} />
        </span>
      </div>

      <div className="folder-list">
        {error ? (
          <div className="folder-error">
            Unable to load folders.
            <br />
            {error}
          </div>
        ) : roots === null ? (
          <div className="folder-loading">Loading folders...</div>
        ) : (
          roots.map((root) => <FolderTreeNode key={root.path ?? root.name} node={root} />)
        )}
      </div>

      <ReceiveLocation />
    </aside>
  );
}
