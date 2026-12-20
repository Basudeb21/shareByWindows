"use strict";

const modulejs = require("modulejs");

// Connection management: HTTP server, requests, responses, disconnects and
// heartbeats. Protocol (endpoints, payloads, status codes) is unchanged.
modulejs.define(
    "connections",
    ["config", "state", "http", "rendererBridge"],
    (config, state, httpHelpers, bridge) => {
        const os = require("os");
        const crypto = require("crypto");

        const {
            DISCOVERY_PORT,
            REQUEST_TIMEOUT,
            HEARTBEAT_INTERVAL,
            HEARTBEAT_TIMEOUT
        } = config;

        const {
            sendJson,
            readJson,
            postJson,
            normalizeRemoteIP
        } = httpHelpers;

        const { sendToRenderer, sendConnectionUpdates } = bridge;

        const {
            peers,
            pendingIncoming,
            pendingOutgoing,
            connections,
            incomingByDevice,
            outgoingByDevice
        } = state;

        // ==================================
        // HELPERS
        // ==================================

        function clearPendingRequest(requestId) {
            const outgoing = pendingOutgoing.get(requestId);

            if (outgoing?.timer) {
                clearTimeout(outgoing.timer);
            }

            if (outgoing) {
                outgoingByDevice.delete(outgoing.device.id);
            }

            const incoming = pendingIncoming.get(requestId);

            if (incoming?.timer) {
                clearTimeout(incoming.timer);
            }

            if (incoming) {
                incomingByDevice.delete(incoming.deviceId);
            }

            pendingOutgoing.delete(requestId);
            pendingIncoming.delete(requestId);
        }

        function removeConnection(
            targetDeviceId,
            reason = "disconnected"
        ) {
            const connection = connections.get(targetDeviceId);

            if (!connection) return;

            connections.delete(targetDeviceId);

            sendConnectionUpdates();

            sendToRenderer("connection:disconnected", {
                deviceId: targetDeviceId,
                deviceName: connection.name,
                reason
            });

            console.log(
                `[CONNECTION] ${connection.name} disconnected: ${reason}`
            );
        }

        function expireOutgoingRequest(requestId) {
            const outgoing = pendingOutgoing.get(requestId);

            if (!outgoing) return;

            clearPendingRequest(requestId);

            sendToRenderer("connection:result", {
                requestId,
                deviceId: outgoing.device.id,
                deviceName: outgoing.device.name,
                accepted: false,
                timeout: true
            });

            console.log("[CONNECTION] Outgoing request timed out.");
        }

        function expireIncomingRequest(requestId) {
            const incoming = pendingIncoming.get(requestId);

            if (!incoming) return;

            clearPendingRequest(requestId);

            sendToRenderer("connection:request-expired", {
                requestId,
                deviceName: incoming.name
            });

            console.log("[CONNECTION] Incoming request expired.");
        }

        // ==================================
        // HTTP CONNECTION SERVER
        // ==================================

        function startConnectionServer() {
            state.connectionServer = httpHelpers.createServer(
                async (req, res) => {
                    try {
                        const remoteIP = normalizeRemoteIP(
                            req.socket.remoteAddress
                        );

                        // Additional protocol modules (file transfer).
                        for (const route of state.httpRoutes) {
                            if (await route(req, res, remoteIP)) return;
                        }

                        // INCOMING CONNECTION REQUEST
                        if (
                            req.method === "POST" &&
                            req.url === "/connection/request"
                        ) {
                            const data = await readJson(req);

                            if (
                                !data.requestId ||
                                !data.requesterId ||
                                !data.deviceName
                            ) {
                                return sendJson(res, 400, {
                                    error: "Invalid connection request"
                                });
                            }

                            if (data.requesterId === state.deviceId) {
                                return sendJson(res, 400, {
                                    error: "Cannot connect to yourself"
                                });
                            }

                            if (connections.has(data.requesterId)) {
                                return sendJson(res, 409, {
                                    error: "Already connected"
                                });
                            }

                            if (incomingByDevice.has(data.requesterId)) {
                                return sendJson(res, 409, {
                                    error: "Request already pending"
                                });
                            }

                            if (outgoingByDevice.has(data.requesterId)) {
                                return sendJson(res, 409, {
                                    error: "Connection request already pending"
                                });
                            }

                            const incoming = {
                                requestId: data.requestId,
                                deviceId: data.requesterId,
                                name: data.deviceName,
                                ip: remoteIP,
                                port: DISCOVERY_PORT,
                                platform: data.platform || "unknown",
                                timer: null
                            };

                            incoming.timer = setTimeout(
                                () => expireIncomingRequest(data.requestId),
                                REQUEST_TIMEOUT
                            );

                            pendingIncoming.set(data.requestId, incoming);
                            incomingByDevice.set(
                                data.requesterId,
                                data.requestId
                            );

                            console.log(
                                "[CONNECTION] Incoming request:",
                                incoming.name
                            );

                            sendToRenderer("connection:incoming", {
                                requestId: incoming.requestId,
                                deviceId: incoming.deviceId,
                                name: incoming.name,
                                ip: incoming.ip,
                                platform: incoming.platform
                            });

                            return sendJson(res, 202, { success: true });
                        }

                        // ACCEPT / REJECT RESPONSE
                        if (
                            req.method === "POST" &&
                            req.url === "/connection/response"
                        ) {
                            const data = await readJson(req);

                            const outgoing = pendingOutgoing.get(
                                data.requestId
                            );

                            if (!outgoing) {
                                return sendJson(res, 404, {
                                    error: "Request expired or not found"
                                });
                            }

                            if (outgoing.device.ip !== remoteIP) {
                                return sendJson(res, 403, {
                                    error: "Unexpected response source"
                                });
                            }

                            clearPendingRequest(data.requestId);

                            if (data.accepted === true) {
                                connections.set(outgoing.device.id, {
                                    ...outgoing.device,
                                    status: "connected",
                                    lastSeen: Date.now()
                                });
                            }

                            sendToRenderer("connection:result", {
                                requestId: data.requestId,
                                deviceId: outgoing.device.id,
                                deviceName: outgoing.device.name,
                                accepted: data.accepted === true
                            });

                            sendConnectionUpdates();

                            console.log(
                                "[CONNECTION] Response:",
                                data.accepted ? "ACCEPTED" : "REJECTED"
                            );

                            return sendJson(res, 200, { success: true });
                        }

                        // DISCONNECT
                        if (
                            req.method === "POST" &&
                            req.url === "/connection/disconnect"
                        ) {
                            const data = await readJson(req);

                            if (
                                !data.deviceId ||
                                !connections.has(data.deviceId)
                            ) {
                                return sendJson(res, 404, {
                                    error: "Connection not found"
                                });
                            }

                            const connection = connections.get(
                                data.deviceId
                            );

                            if (connection.ip !== remoteIP) {
                                return sendJson(res, 403, {
                                    error: "Unexpected disconnect source"
                                });
                            }

                            removeConnection(
                                data.deviceId,
                                "remote-disconnect"
                            );

                            return sendJson(res, 200, { success: true });
                        }

                        // HEARTBEAT
                        if (
                            req.method === "POST" &&
                            req.url === "/connection/heartbeat"
                        ) {
                            const data = await readJson(req);

                            const connection = connections.get(
                                data.deviceId
                            );

                            if (
                                !connection ||
                                connection.ip !== remoteIP
                            ) {
                                return sendJson(res, 404, {
                                    error: "Connection not found"
                                });
                            }

                            connection.lastSeen = Date.now();

                            return sendJson(res, 200, { success: true });
                        }

                        return sendJson(res, 404, {
                            error: "Endpoint not found"
                        });
                    } catch (error) {
                        console.error(
                            "[CONNECTION] Server request error:",
                            error
                        );

                        if (!res.headersSent) {
                            sendJson(res, 400, { error: error.message });
                        }
                    }
                }
            );

            // File uploads can run for many minutes. Node's default 5 minute
            // requestTimeout would cut them off, and the default 5 second
            // keep-alive would race with the sender's reused sockets.
            state.connectionServer.requestTimeout = 0;
            state.connectionServer.keepAliveTimeout = 65000;

            state.connectionServer.on("error", error => {
                console.error("[CONNECTION] Server error:", error);
            });

            state.connectionServer.listen(
                DISCOVERY_PORT,
                "0.0.0.0",
                () => {
                    console.log(
                        `[CONNECTION] Server listening on ${DISCOVERY_PORT}`
                    );
                }
            );
        }

        // ==================================
        // SEND CONNECTION REQUEST
        // ==================================

        async function requestConnection(targetDeviceId) {
            const device = Array.from(peers.values()).find(
                peer => peer.id === targetDeviceId
            );

            if (!device || !device.ip) {
                return { success: false, error: "Device unavailable" };
            }

            if (connections.has(targetDeviceId)) {
                return { success: false, error: "Already connected" };
            }

            if (outgoingByDevice.has(targetDeviceId)) {
                return { success: false, error: "Request already pending" };
            }

            if (incomingByDevice.has(targetDeviceId)) {
                return {
                    success: false,
                    error: "This device has already requested a connection"
                };
            }

            const requestId = crypto.randomUUID();

            const outgoing = { device, timer: null };

            outgoing.timer = setTimeout(
                () => expireOutgoingRequest(requestId),
                REQUEST_TIMEOUT
            );

            pendingOutgoing.set(requestId, outgoing);
            outgoingByDevice.set(targetDeviceId, requestId);

            try {
                await postJson(
                    device.ip,
                    device.port || DISCOVERY_PORT,
                    "/connection/request",
                    {
                        requestId,
                        requesterId: state.deviceId,
                        deviceName: os.hostname(),
                        platform: process.platform
                    }
                );

                console.log("[CONNECTION] Request sent:", device.name);

                return { success: true, requestId };
            } catch (error) {
                clearPendingRequest(requestId);

                return { success: false, error: error.message };
            }
        }

        // ==================================
        // ACCEPT / REJECT REQUEST
        // ==================================

        async function respondConnection(requestId, accepted) {
            const incoming = pendingIncoming.get(requestId);

            if (!incoming) {
                return {
                    success: false,
                    error: "Request expired or not found"
                };
            }

            clearPendingRequest(requestId);

            try {
                await postJson(
                    incoming.ip,
                    incoming.port,
                    "/connection/response",
                    {
                        requestId,
                        accepted: Boolean(accepted),
                        responderId: state.deviceId,
                        responderName: os.hostname()
                    }
                );

                if (accepted) {
                    connections.set(incoming.deviceId, {
                        id: incoming.deviceId,
                        name: incoming.name,
                        ip: incoming.ip,
                        port: incoming.port,
                        platform: incoming.platform,
                        status: "connected",
                        lastSeen: Date.now()
                    });
                }

                sendConnectionUpdates();

                console.log(
                    "[CONNECTION] Request",
                    accepted ? "accepted" : "rejected"
                );

                return { success: true };
            } catch (error) {
                console.error("[CONNECTION] Response failed:", error);

                return { success: false, error: error.message };
            }
        }

        // ==================================
        // DISCONNECT
        // ==================================

        async function disconnectDevice(targetDeviceId) {
            const connection = connections.get(targetDeviceId);

            if (!connection) {
                return {
                    success: false,
                    error: "Device is not connected"
                };
            }

            try {
                await postJson(
                    connection.ip,
                    connection.port || DISCOVERY_PORT,
                    "/connection/disconnect",
                    // Send the ID of the device being disconnected.
                    { deviceId: targetDeviceId }
                );
            } catch (error) {
                console.warn(
                    "[CONNECTION] Remote disconnect notification failed:",
                    error.message
                );
            }

            removeConnection(targetDeviceId, "local-disconnect");

            return { success: true };
        }

        // ==================================
        // HEARTBEAT
        // ==================================

        function startHeartbeat() {
            state.heartbeatTimer = setInterval(async () => {
                for (const [id, connection] of connections.entries()) {
                    try {
                        await postJson(
                            connection.ip,
                            connection.port || DISCOVERY_PORT,
                            "/connection/heartbeat",
                            { deviceId: state.deviceId }
                        );

                        connection.lastSeen = Date.now();
                    } catch {
                        console.warn(
                            "[CONNECTION] Heartbeat failed:",
                            connection.name
                        );

                        if (
                            Date.now() - connection.lastSeen >
                            HEARTBEAT_TIMEOUT
                        ) {
                            removeConnection(id, "device-unreachable");
                        }
                    }
                }
            }, HEARTBEAT_INTERVAL);
        }

        // ==================================
        // SHUTDOWN
        // ==================================

        function stop() {
            clearInterval(state.heartbeatTimer);

            for (const requestId of pendingIncoming.keys()) {
                clearPendingRequest(requestId);
            }

            for (const requestId of pendingOutgoing.keys()) {
                clearPendingRequest(requestId);
            }

            state.connectionServer?.close();
        }

        return {
            clearPendingRequest,
            removeConnection,
            startConnectionServer,
            requestConnection,
            respondConnection,
            disconnectDevice,
            startHeartbeat,
            stop
        };
    }
);
