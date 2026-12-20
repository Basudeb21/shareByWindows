"use strict";

const modulejs = require("modulejs");

// mDNS / DNS-SD discovery with bonjour-service. Advertised TXT record and
// service type are unchanged so existing installations keep discovering us.
modulejs.define(
    "discovery",
    ["config", "state", "network", "connections", "rendererBridge"],
    (config, state, network, connectionManager, bridge) => {
        const os = require("os");
        const { Bonjour } = require("bonjour-service");

        const { peers, outgoingByDevice } = state;
        const { sendToRenderer, sendDevices } = bridge;

        function getDeviceKey(service) {
            return (
                service.txt?.deviceId ||
                `${service.name}-${service.host}`
            );
        }

        function start() {
            try {
                state.bonjour = new Bonjour();

                const info = network.getNetworkInfo();

                console.log("========== SHAREBY DISCOVERY ==========");
                console.log("Device:", os.hostname());
                console.log("Device ID:", state.deviceId);
                console.log("Network IP:", info.ip);

                const service = state.bonjour.publish({
                    name: `${os.hostname()}-ShareBy`,
                    type: config.SERVICE_TYPE,
                    port: config.DISCOVERY_PORT,
                    txt: {
                        deviceId: state.deviceId,
                        deviceName: os.hostname(),
                        platform: process.platform,
                        deviceType: "Desktop",
                        ip: info.ip || ""
                    }
                });

                service.on("up", () => {
                    console.log("[DISCOVERY] Service published.");
                });

                service.on("error", error => {
                    console.error("[DISCOVERY] Publish error:", error);
                });

                state.browser = state.bonjour.find({
                    type: config.SERVICE_TYPE
                });

                state.browser.on("up", found => {
                    const remoteId = found.txt?.deviceId;

                    if (!remoteId || remoteId === state.deviceId) {
                        return;
                    }

                    const remoteIP =
                        found.addresses?.find(address =>
                            /^\d{1,3}(\.\d{1,3}){3}$/.test(address)
                        ) ||
                        found.txt?.ip ||
                        null;

                    const peer = {
                        id: remoteId,
                        name: found.txt?.deviceName || found.name,
                        platform: found.txt?.platform || "unknown",
                        deviceType: found.txt?.deviceType || "Desktop",
                        ip: remoteIP,
                        port: found.port,
                        online: true
                    };

                    peers.set(remoteId, peer);

                    console.log("[DISCOVERY] Online:", peer.name, peer.ip);

                    sendDevices();
                });

                state.browser.on("down", found => {
                    const key = getDeviceKey(found);

                    const peer = peers.get(key);

                    if (!peer) return;

                    peers.delete(key);

                    const pendingId = outgoingByDevice.get(key);

                    if (pendingId) {
                        connectionManager.clearPendingRequest(pendingId);

                        sendToRenderer("connection:result", {
                            deviceId: key,
                            deviceName: peer.name,
                            accepted: false,
                            timeout: true
                        });
                    }

                    console.log("[DISCOVERY] Offline:", peer.name);

                    sendDevices();
                });
            } catch (error) {
                console.error("[DISCOVERY] Initialization failed:", error);
            }
        }

        function stop() {
            state.browser?.stop();
            state.bonjour?.destroy();
        }

        return { start, stop };
    }
);
