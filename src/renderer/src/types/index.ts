// ---------- Devices & connections ----------

export interface Device {
  id: string;
  name: string;
  platform: string;
  deviceType: string;
  ip: string | null;
  port: number;
  online: boolean;
}

export interface Connection {
  id: string;
  name: string;
  ip: string | null;
  port?: number;
  platform: string;
  status: "connected";
  lastSeen: number;
}

export interface IncomingConnectionRequest {
  requestId: string;
  deviceId: string;
  name: string;
  ip: string | null;
  platform: string;
}

export interface ConnectionResult {
  requestId?: string;
  deviceId: string;
  deviceName?: string;
  accepted: boolean;
  timeout?: boolean;
}

export interface ConnectionDisconnected {
  deviceId: string;
  deviceName?: string;
  reason: string;
}

export interface ConnectionRequestExpired {
  requestId: string;
  deviceName?: string;
}

export interface OperationResult {
  success: boolean;
  error?: string;
  requestId?: string;
}

// ---------- Network ----------

export interface NetworkInterfaceInfo {
  interfaceName: string;
  address: string;
  isPrivate: boolean;
}

export interface NetworkInfo {
  connected: boolean;
  ip: string | null;
  interfaceName: string | null;
  interfaces: NetworkInterfaceInfo[];
  hostname: string;
  platform: string;
}

// ---------- File selection ----------

export interface SelectedFile {
  id: string;
  name: string;
  /** Absolute path on this computer (from webUtils.getPathForFile). */
  path: string;
  size: number;
  /** Path relative to the selected folder root; equals `name` for single files. */
  relativePath: string;
  /** Top-level folder name when the file came from a folder, otherwise null. */
  groupName: string | null;
  /** Unique key of the selected folder (absolute root path when known). */
  groupId: string | null;
}

export interface SelectedFolderGroup {
  id: string;
  name: string;
  files: SelectedFile[];
  totalSize: number;
}

// ---------- Folder tree ----------

export type FolderNodeType = "group" | "drive" | "common" | "root" | "home" | "folder";

export interface FolderNode {
  name: string;
  path?: string;
  type: FolderNodeType;
  children?: FolderNode[];
}

export interface FolderRoots {
  platform: string;
  roots: FolderNode[];
}

export interface FolderFileListing {
  rootPath: string;
  rootName: string;
  files: { name: string; path: string; size: number; relativePath: string }[];
  /** True when the folder had more files than the main process will list. */
  truncated: boolean;
}

export type IpcResult<T> =
  | { success: true; data: T }
  | { success: false; error: string; data?: T };

// ---------- Transfers ----------

export type TransferDirection = "incoming" | "outgoing";
export type TransferStatus =
  | "queued"
  | "active"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface Transfer {
  id: string;
  deviceId: string;
  deviceName: string;
  direction: TransferDirection;
  name: string;
  totalBytes: number;
  transferredBytes: number;
  /** Bytes per second. */
  speed: number;
  status: TransferStatus;
  startedAt: number;
  finishedAt?: number;
  error?: string;
  /** Number of files in the batch (a folder counts all of its files). */
  fileCount?: number;
  filesDone?: number;
  /** Relative path of the file currently being transferred. */
  currentFile?: string | null;
}

/** One file handed to the main process for sending. */
export interface SendFileInput {
  /** Absolute path on this computer. */
  path: string;
  /** Path the receiver should recreate; starts with the folder name for folders. */
  relativePath: string;
}

export interface SendResult extends OperationResult {
  transferId?: string;
  /** Files that could not be read and were left out. */
  skipped?: number;
}

// ---------- App ----------

export type AppTab = "devices" | "history" | "transfers";

export interface AppNotice {
  id: string;
  kind: "info" | "success" | "error";
  text: string;
}

// ---------- window.shareBy (preload API) ----------

export type Unsubscribe = () => void;

export interface ShareByApi {
  getPathForFile(file: File): string;
  getAppInfo(): { name: string; platform: string };

  minimize(): void;
  maximize(): void;
  close(): void;

  selectFolder(): Promise<string | null>;

  getNetworkInfo(): Promise<NetworkInfo | null>;
  getDevices(): Promise<Device[]>;
  onDevicesUpdated(cb: (devices: Device[]) => void): Unsubscribe;

  requestConnection(id: string): Promise<OperationResult>;
  respondConnection(requestId: string, accepted: boolean): Promise<OperationResult>;
  disconnectDevice(id: string): Promise<OperationResult>;
  getConnections(): Promise<Connection[]>;

  onConnectionRequest(cb: (request: IncomingConnectionRequest) => void): Unsubscribe;
  onConnectionResult(cb: (result: ConnectionResult) => void): Unsubscribe;
  onConnectionsUpdated(cb: (connections: Connection[]) => void): Unsubscribe;
  onConnectionDisconnected(cb: (data: ConnectionDisconnected) => void): Unsubscribe;
  onConnectionRequestExpired(cb: (data: ConnectionRequestExpired) => void): Unsubscribe;

  sendFiles(deviceId: string, files: SendFileInput[]): Promise<SendResult>;
  cancelTransfer(transferId: string): Promise<OperationResult>;
  /** null restores the default receive folder. */
  setReceivePath(path: string | null): Promise<OperationResult>;
  onTransferUpdated(cb: (transfer: Transfer) => void): Unsubscribe;

  getFolderRoots(): Promise<IpcResult<FolderRoots>>;
  readFolder(path: string): Promise<IpcResult<FolderNode[]>>;
  listFolderFiles(path: string): Promise<IpcResult<FolderFileListing>>;
}

declare global {
  interface Window {
    shareBy: ShareByApi;
  }
}
