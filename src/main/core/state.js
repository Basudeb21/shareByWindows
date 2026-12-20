"use strict";

const modulejs = require("modulejs");

// Single shared, mutable state container for the main process.
modulejs.define("state", () => ({
    // Identity / lifecycle (assigned during startup).
    deviceId: null,
    mainWindow: null,
    bonjour: null,
    browser: null,
    connectionServer: null,
    heartbeatTimer: null,

    // Discovered devices, keyed by device ID.
    peers: new Map(),

    // Connection requests.
    pendingIncoming: new Map(),
    pendingOutgoing: new Map(),
    incomingByDevice: new Map(),
    outgoingByDevice: new Map(),

    // Active connections, keyed by device ID.
    connections: new Map(),

    // File transfers.
    receivePath: null,          // null = Downloads/ShareBy
    activeSends: new Map(),     // transferId -> { id, done, cancel }
    // Extra HTTP route handlers on the connection server:
    // (req, res, remoteIP) => Promise<boolean> (true = handled).
    httpRoutes: [],

    // Messages waiting for the renderer to finish loading.
    pendingRendererMessages: []
}));
