"use strict";

const modulejs = require("modulejs");

// Registers every IPC channel. Channel names and return shapes are the ones
// the existing renderer already used; inputs are now validated here.
modulejs.define(
    "ipc",
    ["electron", "state", "network", "filesystem", "connections", "transfer"],
    (electron, state, network, filesystem, connectionManager, transfer) => {
        const path = require("path");

        const { ipcMain, dialog } = electron;

        const MAX_ID_LENGTH = 128;
        const MAX_PATH_LENGTH = 4096;
        const MAX_SEND_FILES = 100000;

        function isTrustedSender(event) {
            return (
                Boolean(state.mainWindow) &&
                !state.mainWindow.isDestroyed() &&
                event.sender === state.mainWindow.webContents
            );
        }

        function isValidId(value) {
            return (
                typeof value === "string" &&
                value.length > 0 &&
                value.length <= MAX_ID_LENGTH
            );
        }

        function isValidAbsolutePath(value) {
            return (
                typeof value === "string" &&
                value.length > 0 &&
                value.length <= MAX_PATH_LENGTH &&
                !value.includes("\0") &&
                path.isAbsolute(value)
            );
        }

        function isValidSendItem(item) {
            return (
                item !== null &&
                typeof item === "object" &&
                isValidAbsolutePath(item.path) &&
                typeof item.relativePath === "string" &&
                item.relativePath.length > 0 &&
                item.relativePath.length <= MAX_PATH_LENGTH
            );
        }

        const invalid = message => ({ success: false, error: message });
        const untrusted = () => invalid("Untrusted sender");

        function register() {
            // ==================================
            // WINDOW CONTROLS
            // ==================================

            ipcMain.on("window:minimize", event => {
                if (!isTrustedSender(event)) return;
                state.mainWindow.minimize();
            });

            ipcMain.on("window:maximize", event => {
                if (!isTrustedSender(event)) return;

                if (state.mainWindow.isMaximized()) {
                    state.mainWindow.unmaximize();
                } else {
                    state.mainWindow.maximize();
                }
            });

            ipcMain.on("window:close", event => {
                if (!isTrustedSender(event)) return;
                state.mainWindow.close();
            });

            // ==================================
            // NETWORK / DEVICES
            // ==================================

            ipcMain.handle("network:get-info", event => {
                if (!isTrustedSender(event)) return null;
                return network.getNetworkInfo();
            });

            ipcMain.handle("devices:get", event => {
                if (!isTrustedSender(event)) return [];
                return Array.from(state.peers.values());
            });

            // ==================================
            // CONNECTIONS
            // ==================================

            ipcMain.handle("connection:request", (event, id) => {
                if (!isTrustedSender(event)) return untrusted();
                if (!isValidId(id)) return invalid("Invalid device ID");

                return connectionManager.requestConnection(id);
            });

            ipcMain.handle("connection:respond", (event, id, accepted) => {
                if (!isTrustedSender(event)) return untrusted();
                if (!isValidId(id)) return invalid("Invalid request ID");
                if (typeof accepted !== "boolean") {
                    return invalid("Invalid response");
                }

                return connectionManager.respondConnection(id, accepted);
            });

            ipcMain.handle("connections:get", event => {
                if (!isTrustedSender(event)) return [];
                return Array.from(state.connections.values());
            });

            ipcMain.handle("connection:disconnect", (event, id) => {
                if (!isTrustedSender(event)) return untrusted();
                if (!isValidId(id)) return invalid("Invalid device ID");

                return connectionManager.disconnectDevice(id);
            });

            // ==================================
            // FILE TRANSFERS
            // ==================================

            ipcMain.handle("transfer:send", async (event, deviceId, files) => {
                if (!isTrustedSender(event)) return untrusted();
                if (!isValidId(deviceId)) return invalid("Invalid device ID");

                if (
                    !Array.isArray(files) ||
                    files.length === 0 ||
                    files.length > MAX_SEND_FILES ||
                    !files.every(isValidSendItem)
                ) {
                    return invalid("Invalid file selection");
                }

                try {
                    return await transfer.send(
                        deviceId,
                        files.map(file => ({
                            path: file.path,
                            relativePath: file.relativePath
                        }))
                    );
                } catch (error) {
                    console.error("[TRANSFER] Send failed to start:", error);

                    return invalid(error.message);
                }
            });

            ipcMain.handle("transfer:cancel", (event, transferId) => {
                if (!isTrustedSender(event)) return untrusted();
                if (!isValidId(transferId)) return invalid("Invalid transfer ID");

                return transfer.cancel(transferId);
            });

            // null restores the default receive folder.
            ipcMain.handle("receive:set-path", (event, folderPath) => {
                if (!isTrustedSender(event)) return untrusted();

                if (folderPath !== null && !isValidAbsolutePath(folderPath)) {
                    return invalid("Invalid folder");
                }

                return transfer.setReceivePath(folderPath);
            });

            // ==================================
            // FILESYSTEM BROWSER
            // ==================================

            ipcMain.handle("filesystem:get-roots", async event => {
                if (!isTrustedSender(event)) return untrusted();

                try {
                    return {
                        success: true,
                        data: await filesystem.getFolderRoots()
                    };
                } catch (error) {
                    console.error("[FILESYSTEM] Root loading failed:", error);

                    return { success: false, error: error.message };
                }
            });

            ipcMain.handle("filesystem:read-folder", async (event, folderPath) => {
                if (!isTrustedSender(event)) {
                    return { ...untrusted(), data: [] };
                }

                try {
                    return {
                        success: true,
                        data: await filesystem.readFolderDirectories(folderPath)
                    };
                } catch (error) {
                    console.error(
                        "[FILESYSTEM] Directory reading failed:",
                        folderPath,
                        error.message
                    );

                    return {
                        success: false,
                        error: error.message,
                        data: []
                    };
                }
            });

            ipcMain.handle("filesystem:list-files", async (event, folderPath) => {
                if (!isTrustedSender(event)) return untrusted();

                try {
                    return {
                        success: true,
                        data: await filesystem.listFolderFiles(folderPath)
                    };
                } catch (error) {
                    console.error(
                        "[FILESYSTEM] File listing failed:",
                        folderPath,
                        error.message
                    );

                    return { success: false, error: error.message };
                }
            });

            // ==================================
            // FOLDER SELECTION
            // ==================================

            ipcMain.handle("folder:select", async event => {
                if (!isTrustedSender(event)) return null;

                const result = await dialog.showOpenDialog(
                    state.mainWindow,
                    { properties: ["openDirectory", "createDirectory"] }
                );

                if (result.canceled || !result.filePaths.length) {
                    return null;
                }

                return result.filePaths[0];
            });
        }

        return { register };
    }
);
