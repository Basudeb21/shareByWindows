"use strict";

const modulejs = require("modulejs");

// Network protocol constants. These must stay identical to the values used by
// the ShareBy installation on other computers.
modulejs.define("config", () => ({
    DISCOVERY_PORT: 47621,
    REQUEST_TIMEOUT: 30000,
    HEARTBEAT_INTERVAL: 10000,
    HEARTBEAT_TIMEOUT: 30000,
    SERVICE_TYPE: "shareby"
}));
