"use strict";

const modulejs = require("modulejs");

// Main -> renderer events. Messages are queued while the renderer is loading.
modulejs.define("rendererBridge", ["state"], state => {
    function isReady() {
        return (
            state.mainWindow &&
            !state.mainWindow.isDestroyed() &&
            !state.mainWindow.webContents.isLoading()
        );
    }

    function sendToRenderer(channel, data) {
        if (!isReady()) {
            state.pendingRendererMessages.push({ channel, data });
            return;
        }

        state.mainWindow.webContents.send(channel, data);
    }

    function flushRendererMessages() {
        if (!isReady()) return;

        while (state.pendingRendererMessages.length > 0) {
            const message = state.pendingRendererMessages.shift();

            try {
                state.mainWindow.webContents.send(
                    message.channel,
                    message.data
                );
            } catch (error) {
                console.error(
                    "[IPC] Message delivery failed:",
                    error
                );
            }
        }
    }

    function sendDevices() {
        sendToRenderer(
            "devices:updated",
            Array.from(state.peers.values())
        );
    }

    function sendConnectionUpdates() {
        sendToRenderer(
            "connections:updated",
            Array.from(state.connections.values())
        );
    }

    return {
        sendToRenderer,
        flushRendererMessages,
        sendDevices,
        sendConnectionUpdates
    };
});
