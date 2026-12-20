"use strict";

const modulejs = require("modulejs");

modulejs.define("window", ["electron", "state", "rendererBridge"], (electron, state, bridge) => {
    const path = require("path");
    const { BrowserWindow, shell } = electron;

    // Set by scripts/dev.js while the Vite dev server is running.
    const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || null;

    function createWindow() {
        const win = new BrowserWindow({
            width: 1400,
            height: 850,
            minWidth: 1000,
            minHeight: 650,
            frame: false,
            backgroundColor: "#080D18",

            webPreferences: {
                preload: path.join(__dirname, "../../preload/preload.js"),
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true,
                webSecurity: true
            }
        });

        state.mainWindow = win;

        if (DEV_SERVER_URL) {
            win.loadURL(DEV_SERVER_URL);
        } else {
            win.loadFile(
                path.join(__dirname, "../../../dist/renderer/index.html")
            );
        }

        // The renderer must never navigate away or open new windows.
        win.webContents.setWindowOpenHandler(({ url }) => {
            if (/^https?:\/\//i.test(url)) {
                shell.openExternal(url);
            }

            return { action: "deny" };
        });

        win.webContents.on("will-navigate", (event, url) => {
            const allowed = DEV_SERVER_URL
                ? url.startsWith(DEV_SERVER_URL)
                : url.startsWith("file://");

            if (!allowed) {
                event.preventDefault();
            }
        });

        win.webContents.on("did-finish-load", () => {
            // Deliver events that arrived while loading.
            bridge.flushRendererMessages();

            // Send the latest application state.
            bridge.sendDevices();
            bridge.sendConnectionUpdates();
        });

        win.on("closed", () => {
            state.mainWindow = null;
        });

        return win;
    }

    return { createWindow };
});
