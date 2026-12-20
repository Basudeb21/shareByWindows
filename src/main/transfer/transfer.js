"use strict";

const modulejs = require("modulejs");

// Connects the platform-neutral transfer engine (./engine.js) to this app:
// the connection server, the list of connected devices, the receive folder
// and the renderer. All protocol logic lives in the engine.
modulejs.define(
    "transfer",
    ["config", "state", "rendererBridge", "electron"],
    (config, state, bridge, electron) => {
        const os = require("os");
        const fs = require("fs");
        const path = require("path");
        const engine = require("./engine");

        const { app } = electron;
        const { sendToRenderer } = bridge;

        function getReceiveDir() {
            return (
                state.receivePath ||
                path.join(app.getPath("downloads"), "ShareBy")
            );
        }

        // Only devices the user has connected to may send files.
        function authorize(deviceId, ip) {
            const connection = state.connections.get(deviceId);

            if (!connection || connection.ip !== ip) return null;

            return { name: connection.name };
        }

        // Moving data counts as proof of life, so a busy link is never
        // dropped by the heartbeat checker.
        function markAlive(deviceId) {
            const connection = state.connections.get(deviceId);

            if (connection) connection.lastSeen = Date.now();
        }

        function publish(transfer) {
            sendToRenderer("transfer:updated", transfer);
        }

        const receiver = engine.createReceiver({
            getReceiveDir,
            authorize,
            onUpdate: publish,
            onActivity: markAlive
        });

        // Call once before the connection server starts.
        function register() {
            state.httpRoutes.push((req, res, remoteIP) =>
                receiver.handle(req, res, remoteIP)
            );
        }

        // inputs: [{ path, relativePath }] chosen in the renderer.
        async function send(deviceId, inputs) {
            const connection = state.connections.get(deviceId);

            if (!connection || !connection.ip) {
                return { success: false, error: "Device is not connected" };
            }

            const { files, skipped } = await engine.buildManifest(inputs);

            if (files.length === 0) {
                return {
                    success: false,
                    error: "None of the selected files could be read"
                };
            }

            const handle = engine.startSend({
                host: connection.ip,
                port: connection.port || config.DISCOVERY_PORT,
                senderId: state.deviceId,
                senderName: os.hostname(),
                deviceId,
                deviceName: connection.name,
                files,
                onUpdate: transfer => {
                    markAlive(deviceId);
                    publish(transfer);
                }
            });

            state.activeSends.set(handle.id, handle);

            handle.done.finally(() => {
                state.activeSends.delete(handle.id);
            });

            return { success: true, transferId: handle.id, skipped };
        }

        function cancel(transferId) {
            const handle = state.activeSends.get(transferId);

            if (!handle) {
                return {
                    success: false,
                    error: "Transfer is not running"
                };
            }

            handle.cancel();

            return { success: true };
        }

        // `folderPath` null restores the default (Downloads/ShareBy).
        async function setReceivePath(folderPath) {
            if (folderPath === null) {
                state.receivePath = null;
                return { success: true };
            }

            try {
                const stat = await fs.promises.stat(folderPath);

                if (!stat.isDirectory()) {
                    return { success: false, error: "Not a folder" };
                }

                await fs.promises.access(
                    folderPath,
                    fs.constants.W_OK
                );
            } catch {
                return {
                    success: false,
                    error: "That folder is not writable"
                };
            }

            state.receivePath = path.resolve(folderPath);

            return { success: true };
        }

        function stop() {
            for (const handle of state.activeSends.values()) {
                handle.cancel();
            }

            receiver.close();
        }

        return { register, send, cancel, setReceivePath, stop };
    }
);
