"use strict";

// Secure API bridge. Only the methods below are exposed to the renderer;
// ipcRenderer itself is never exposed. The API surface is the same one the
// original ShareBy renderer used. Keep this file self-contained: sandboxed
// preload scripts can only require a small set of Electron modules.

const { contextBridge, ipcRenderer, webUtils } = require("electron");

function subscribe(channel, callback) {
    if (typeof callback !== "function") {
        return () => {};
    }

    const listener = (_event, data) => callback(data);

    ipcRenderer.on(channel, listener);

    return () => {
        ipcRenderer.removeListener(channel, listener);
    };
}

contextBridge.exposeInMainWorld("shareBy", {
    // App / files
    getPathForFile: file => webUtils.getPathForFile(file),
    getAppInfo: () => ({
        name: "ShareBy",
        platform: process.platform
    }),

    // Window controls
    minimize: () => ipcRenderer.send("window:minimize"),
    maximize: () => ipcRenderer.send("window:maximize"),
    close: () => ipcRenderer.send("window:close"),

    // Folder selection
    selectFolder: () => ipcRenderer.invoke("folder:select"),

    // Network / devices
    getNetworkInfo: () => ipcRenderer.invoke("network:get-info"),
    getDevices: () => ipcRenderer.invoke("devices:get"),
    onDevicesUpdated: callback => subscribe("devices:updated", callback),

    // Connection operations
    requestConnection: id => ipcRenderer.invoke("connection:request", id),
    respondConnection: (id, accepted) =>
        ipcRenderer.invoke("connection:respond", id, accepted),
    disconnectDevice: id => ipcRenderer.invoke("connection:disconnect", id),
    getConnections: () => ipcRenderer.invoke("connections:get"),

    // Connection events
    onConnectionRequest: callback =>
        subscribe("connection:incoming", callback),
    onConnectionResult: callback =>
        subscribe("connection:result", callback),
    onConnectionsUpdated: callback =>
        subscribe("connections:updated", callback),
    onConnectionDisconnected: callback =>
        subscribe("connection:disconnected", callback),
    onConnectionRequestExpired: callback =>
        subscribe("connection:request-expired", callback),

    // File transfers
    sendFiles: (deviceId, files) =>
        ipcRenderer.invoke("transfer:send", deviceId, files),
    cancelTransfer: id => ipcRenderer.invoke("transfer:cancel", id),
    setReceivePath: folderPath =>
        ipcRenderer.invoke("receive:set-path", folderPath),
    onTransferUpdated: callback => subscribe("transfer:updated", callback),

    // Filesystem browser
    getFolderRoots: () => ipcRenderer.invoke("filesystem:get-roots"),
    readFolder: folderPath =>
        ipcRenderer.invoke("filesystem:read-folder", folderPath),
    listFolderFiles: folderPath =>
        ipcRenderer.invoke("filesystem:list-files", folderPath)
});
