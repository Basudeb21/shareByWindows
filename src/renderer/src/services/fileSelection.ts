import type { FolderFileListing, SelectedFile } from "../types";
import { api } from "./shareBy";

export interface ReadResult {
  added: SelectedFile[];
  failed: number;
}

function newId(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

/** Absolute path of a File, via Electron's webUtils.getPathForFile (preload). */
export function getActualFilePath(file: File): string | null {
  try {
    return api().getPathForFile(file) || null;
  } catch (error) {
    console.error("[FILES] Path retrieval failed:", error);
    return null;
  }
}

/** Builds the folder identity: absolute root path when derivable, else its name. */
function folderIdentity(filePath: string, relativePath: string, groupName: string): string {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const normalizedRelative = relativePath.replace(/\\/g, "/");

  if (normalizedPath.endsWith(normalizedRelative)) {
    return normalizedPath.slice(0, normalizedPath.length - normalizedRelative.length) + groupName;
  }
  return groupName;
}

/** Converts a File (plus optional relative path) to selection metadata. */
export function toSelectedFile(file: File, relativePath?: string | null): SelectedFile | null {
  const path = getActualFilePath(file);
  if (!path) return null;

  const itemRelativePath = relativePath || file.webkitRelativePath || file.name;
  const parts = itemRelativePath.split(/[\\/]/);
  const groupName = parts.length > 1 ? parts[0] : null;

  return {
    id: newId(),
    name: file.name,
    path,
    size: file.size,
    relativePath: itemRelativePath,
    groupName,
    groupId: groupName ? folderIdentity(path, itemRelativePath, groupName) : null,
  };
}

/** Files listed by the main process for a folder chosen in the tree. */
export function fromFolderListing(listing: FolderFileListing): SelectedFile[] {
  return listing.files.map((file) => ({
    id: newId(),
    name: file.name,
    path: file.path,
    size: file.size,
    relativePath: file.relativePath,
    groupName: listing.rootName,
    groupId: listing.rootPath.replace(/\\/g, "/"),
  }));
}

/** Files from <input type="file"> (including webkitdirectory selections). */
export function readFileList(files: FileList | File[]): ReadResult {
  const added: SelectedFile[] = [];
  let failed = 0;

  for (const file of Array.from(files)) {
    const selected = toSelectedFile(file);
    if (selected) added.push(selected);
    else failed++;
  }

  return { added, failed };
}

// ---------- Drag and drop ----------

interface DroppedItem {
  entry: FileSystemEntry | null;
  file: File | null;
}

/**
 * DataTransferItems are only valid during the drop event, so every entry/file
 * must be captured synchronously, before any `await`.
 */
export function captureDroppedItems(dataTransfer: DataTransfer): DroppedItem[] {
  const captured: DroppedItem[] = [];

  for (const item of Array.from(dataTransfer.items)) {
    if (item.kind !== "file") continue;
    captured.push({
      entry: item.webkitGetAsEntry?.() ?? null,
      file: item.getAsFile(),
    });
  }

  return captured;
}

function entryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

function readBatch(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

async function walkEntry(
  entry: FileSystemEntry,
  parentPath: string,
  out: ReadResult,
): Promise<void> {
  if (entry.isFile) {
    const file = await entryFile(entry as FileSystemFileEntry);
    const relativePath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const selected = toSelectedFile(file, relativePath);
    if (selected) out.added.push(selected);
    else out.failed++;
    return;
  }

  if (entry.isDirectory) {
    const directoryPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const reader = (entry as FileSystemDirectoryEntry).createReader();

    // readEntries returns results in batches; read until empty.
    for (;;) {
      const batch = await readBatch(reader);
      if (!batch.length) break;
      for (const child of batch) {
        await walkEntry(child, directoryPath, out);
      }
    }
  }
}

/** Recursively reads dropped files and folders. */
export async function readDroppedItems(items: DroppedItem[]): Promise<ReadResult> {
  const out: ReadResult = { added: [], failed: 0 };

  for (const { entry, file } of items) {
    try {
      if (entry) {
        await walkEntry(entry, "", out);
      } else if (file) {
        const selected = toSelectedFile(file);
        if (selected) out.added.push(selected);
        else out.failed++;
      }
    } catch (error) {
      console.error("[FILES] Dropped item failed:", error);
      out.failed++;
    }
  }

  return out;
}

const ICONS: Record<string, string> = {
  pdf: "📕", doc: "📘", docx: "📘", txt: "📄", xls: "📗", xlsx: "📗", csv: "📊",
  png: "🖼️", jpg: "🖼️", jpeg: "🖼️", webp: "🖼️", gif: "🖼️",
  mp4: "🎬", mkv: "🎬", mp3: "🎵", wav: "🎵",
  zip: "📦", rar: "📦", exe: "⚙️", py: "🐍", js: "📜", json: "📜",
};

export function getFileIcon(fileName: string): string {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return ICONS[extension] ?? "📄";
}
