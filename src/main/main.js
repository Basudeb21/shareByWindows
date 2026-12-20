"use strict";

// ShareBy main process entry.
//
// The main process is split into small modules that are registered with
// modulejs (dependency injection). Requiring a file below only *defines* its
// module; nothing runs until modulejs.require() resolves it.

const modulejs = require("modulejs");

require("./core/electron");
require("./core/config");
require("./core/state");
require("./core/identity");
require("./core/network");
require("./core/http");
require("./core/rendererBridge");
require("./core/window");
require("./filesystem/filesystem");
require("./connections/connections");
require("./transfer/transfer");
require("./discovery/discovery");
require("./ipc/ipc");

const { app, BrowserWindow } = modulejs.require("electron");

const state = modulejs.require("state");
const identity = modulejs.require("identity");
const windowManager = modulejs.require("window");
const connectionManager = modulejs.require("connections");
const transfer = modulejs.require("transfer");
const discovery = modulejs.require("discovery");
const ipc = modulejs.require("ipc");

// IPC handlers are registered before any window exists.
ipc.register();

app.whenReady().then(() => {
    state.deviceId = identity.loadDeviceId();

    windowManager.createWindow();

    // Must be registered before the server starts accepting requests.
    transfer.register();

    connectionManager.startConnectionServer();
    discovery.start();
    connectionManager.startHeartbeat();

    app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            windowManager.createWindow();
        }
    });
});

app.on("before-quit", () => {
    transfer.stop();
    connectionManager.stop();
    discovery.stop();
});

app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
        app.quit();
    }
});
