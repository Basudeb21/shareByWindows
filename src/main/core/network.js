"use strict";

const modulejs = require("modulejs");

modulejs.define("network", () => {
    const os = require("os");

    function getNetworkInfo() {
        const interfaces = os.networkInterfaces();
        const addresses = [];

        for (const [interfaceName, entries] of Object.entries(interfaces)) {
            for (const entry of entries || []) {
                const isIPv4 =
                    entry.family === "IPv4" ||
                    entry.family === 4;

                if (
                    !isIPv4 ||
                    entry.internal ||
                    entry.address.startsWith("169.254.")
                ) {
                    continue;
                }

                const parts = entry.address
                    .split(".")
                    .map(Number);

                const isPrivate =
                    parts[0] === 10 ||
                    (
                        parts[0] === 172 &&
                        parts[1] >= 16 &&
                        parts[1] <= 31
                    ) ||
                    (
                        parts[0] === 192 &&
                        parts[1] === 168
                    );

                addresses.push({
                    interfaceName,
                    address: entry.address,
                    isPrivate
                });
            }
        }

        addresses.sort(
            (a, b) =>
                Number(b.isPrivate) - Number(a.isPrivate)
        );

        const primary = addresses[0] || null;

        return {
            connected: Boolean(primary),
            ip: primary?.address || null,
            interfaceName: primary?.interfaceName || null,
            interfaces: addresses,
            hostname: os.hostname(),
            platform: process.platform
        };
    }

    return { getNetworkInfo };
});
