"use strict";

const modulejs = require("modulejs");

// Persistent device UUID stored in Electron's user data directory.
modulejs.define("identity", ["electron"], electron => {
    const path = require("path");
    const fs = require("fs");
    const crypto = require("crypto");

    function loadDeviceId() {
        const file = path.join(
            electron.app.getPath("userData"),
            "device.json"
        );

        try {
            if (fs.existsSync(file)) {
                const data = JSON.parse(
                    fs.readFileSync(file, "utf8")
                );

                if (data.deviceId) {
                    return data.deviceId;
                }
            }
        } catch (error) {
            console.error(
                "[IDENTITY] Loading failed:",
                error
            );
        }

        const id = crypto.randomUUID();

        fs.mkdirSync(path.dirname(file), {
            recursive: true
        });

        fs.writeFileSync(
            file,
            JSON.stringify({ deviceId: id }, null, 2)
        );

        return id;
    }

    return { loadDeviceId };
});
