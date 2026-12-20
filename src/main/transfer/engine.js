"use strict";

// ShareBy transfer engine (protocol v1).
//
// Pure Node.js: no Electron, no modulejs, no globals. Everything the engine
// needs from the host app is passed in, so the same file can run inside the
// desktop app, a Node-based mobile runtime, or a test script.
//
// The wire protocol is plain HTTP on the ShareBy port and is documented in
// docs/TRANSFER_PROTOCOL.md. Any client that speaks it (including a native
// Android / iOS app) can send to or receive from the desktop app.
//
//   POST /transfer/offer                  manifest -> receiver accepts/refuses
//   PUT  /transfer/:id/files/:index       raw bytes of one file
//   POST /transfer/:id/complete           sender is done
//   POST /transfer/:id/cancel             either side aborts

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { pipeline } = require("stream/promises");
const { Transform } = require("stream");

const PROTOCOL_VERSION = 1;

const LIMITS = {
    MAX_FILES: 100000,
    MAX_MANIFEST_BYTES: 32 * 1024 * 1024,
    MAX_PATH_DEPTH: 64,
    MAX_SEGMENT_LENGTH: 255,
    MAX_PATH_LENGTH: 4096,
    SESSION_IDLE_MS: 60 * 1000,
    SWEEP_INTERVAL_MS: 10 * 1000,
    SOCKET_TIMEOUT_MS: 30 * 1000,
    OFFER_TIMEOUT_MS: 15 * 1000,
    PROGRESS_INTERVAL_MS: 200
};

const PART_SUFFIX = ".shareby-part";
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

// ==================================
// SMALL HELPERS
// ==================================

function sendJson(res, statusCode, data) {
    if (res.headersSent || res.destroyed) return;

    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
}

class HttpError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

function readJsonLimited(req, maxBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;

        req.on("data", chunk => {
            size += chunk.length;

            if (size > maxBytes) {
                reject(new HttpError(413, "Request body too large"));
                req.destroy();
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
            } catch {
                reject(new HttpError(400, "Invalid JSON"));
            }
        });

        req.on("error", reject);
    });
}

// JSON request used by the sender (offer / complete / cancel).
function requestJson({ host, port, method, urlPath, body, timeout, headers }) {
    return new Promise((resolve, reject) => {
        const payload = Buffer.from(JSON.stringify(body ?? {}));

        const request = http.request(
            {
                host,
                port,
                path: urlPath,
                method,
                headers: {
                    ...headers,
                    "Content-Type": "application/json",
                    "Content-Length": payload.length
                },
                timeout
            },
            response => {
                const chunks = [];

                response.on("data", chunk => chunks.push(chunk));

                response.on("end", () => {
                    let result = {};

                    try {
                        result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                    } catch {
                        // Non-JSON response body.
                    }

                    if (response.statusCode >= 200 && response.statusCode < 300) {
                        resolve(result);
                    } else {
                        reject(new Error(result.error || `HTTP ${response.statusCode}`));
                    }
                });
            }
        );

        request.on("timeout", () => request.destroy(new Error("Request timed out")));
        request.on("error", reject);
        request.end(payload);
    });
}

// Smoothed bytes/second estimate.
function createSpeedMeter() {
    let lastTime = Date.now();
    let lastBytes = 0;
    let speed = 0;

    return bytes => {
        const now = Date.now();
        const elapsed = (now - lastTime) / 1000;

        if (elapsed > 0) {
            const instant = Math.max(0, bytes - lastBytes) / elapsed;
            speed = speed === 0 ? instant : speed * 0.6 + instant * 0.4;
            lastTime = now;
            lastBytes = bytes;
        }

        return Math.round(speed);
    };
}

// Calls `emit(snapshot)` at most every PROGRESS_INTERVAL_MS unless forced.
function createThrottledEmitter(buildSnapshot, emit) {
    let lastEmit = 0;

    return (force = false) => {
        const now = Date.now();

        if (!force && now - lastEmit < LIMITS.PROGRESS_INTERVAL_MS) return;

        lastEmit = now;

        try {
            emit(buildSnapshot());
        } catch (error) {
            console.error("[TRANSFER] Update listener failed:", error);
        }
    };
}

// ==================================
// PATH SAFETY (receiver side)
// ==================================

function sanitizeSegment(segment) {
    let clean = segment
        // eslint-disable-next-line no-control-regex
        .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
        .replace(/[. ]+$/, "");

    if (clean === "" || clean === "." || clean === "..") return null;

    if (WINDOWS_RESERVED.test(clean)) clean = `_${clean}`;

    if (clean.length > LIMITS.MAX_SEGMENT_LENGTH) {
        clean = clean.slice(0, LIMITS.MAX_SEGMENT_LENGTH);
    }

    return clean;
}

// Returns a list of safe path segments, or null when the path is unusable.
// Accepts "/" and "\" as separators. Any ".." makes the whole path invalid.
function sanitizeRelativePath(relativePath) {
    if (
        typeof relativePath !== "string" ||
        relativePath.length === 0 ||
        relativePath.length > LIMITS.MAX_PATH_LENGTH
    ) {
        return null;
    }

    const rawSegments = relativePath
        .split(/[\\/]+/)
        .filter(segment => segment !== "" && segment !== ".");

    if (
        rawSegments.length === 0 ||
        rawSegments.length > LIMITS.MAX_PATH_DEPTH ||
        rawSegments.includes("..")
    ) {
        return null;
    }

    const segments = rawSegments.map(sanitizeSegment);

    return segments.includes(null) ? null : segments;
}

async function pathExists(target) {
    try {
        await fs.promises.lstat(target);
        return true;
    } catch {
        return false;
    }
}

// "photo.jpg" -> "photo (1).jpg", "Folder" -> "Folder (1)".
async function uniqueName(directory, name, taken, isFile) {
    const extension = isFile ? path.extname(name) : "";
    const base = extension ? name.slice(0, -extension.length) : name;

    let candidate = name;
    let counter = 0;

    while (
        taken.has(candidate.toLowerCase()) ||
        (await pathExists(path.join(directory, candidate)))
    ) {
        counter += 1;
        candidate = `${base} (${counter})${extension}`;
    }

    taken.add(candidate.toLowerCase());

    return candidate;
}

function isInside(root, target) {
    const relative = path.relative(root, target);

    return (
        relative !== "" &&
        !relative.startsWith("..") &&
        !path.isAbsolute(relative)
    );
}

async function removeQuietly(target) {
    try {
        await fs.promises.unlink(target);
    } catch {
        // Already gone.
    }
}

// ==================================
// SENDER-SIDE HELPERS
// ==================================

// inputs: [{ path, relativePath }] -> files ready to send.
// Unreadable entries and non-files are skipped and counted.
async function buildManifest(inputs) {
    const files = [];
    let skipped = 0;

    for (const input of inputs) {
        try {
            const stat = await fs.promises.stat(input.path);

            if (!stat.isFile()) {
                skipped += 1;
                continue;
            }

            const relativePath =
                String(input.relativePath || path.basename(input.path))
                    .replace(/\\/g, "/");

            files.push({
                index: files.length,
                path: input.path,
                relativePath,
                size: stat.size
            });
        } catch {
            skipped += 1;
        }
    }

    return { files, skipped };
}

// A short label for the transfer list.
function describeBatch(files) {
    if (files.length === 1) {
        return files[0].relativePath.split("/").pop();
    }

    const folders = new Set();
    let loose = 0;

    for (const file of files) {
        const parts = file.relativePath.split("/");

        if (parts.length > 1) folders.add(parts[0]);
        else loose += 1;
    }

    if (loose === 0 && folders.size === 1) {
        return `${Array.from(folders)[0]} (${files.length} files)`;
    }

    return `${files.length} files`;
}

// ==================================
// RECEIVER
// ==================================

// options:
//   getReceiveDir()              -> absolute destination directory (may be async)
//   authorize(senderId, ip)      -> { name } for a trusted peer, otherwise null
//   onUpdate(transfer)           -> progress / status for the UI
//   onActivity(senderId)         -> optional, called while data is flowing
function createReceiver(options) {
    const { getReceiveDir, authorize, onUpdate, onActivity } = options;

    const sessions = new Map();
    let sweeper = null;

    function snapshot(session) {
        return {
            id: session.id,
            deviceId: session.senderId,
            deviceName: session.senderName,
            direction: "incoming",
            name: session.name,
            totalBytes: session.totalBytes,
            transferredBytes: session.transferredBytes,
            speed: session.status === "active" ? session.measureSpeed(session.transferredBytes) : 0,
            status: session.status,
            startedAt: session.startedAt,
            finishedAt: session.finishedAt,
            error: session.error,
            fileCount: session.files.length,
            filesDone: session.filesDone,
            currentFile: session.currentFile
        };
    }

    function notify(session, force = false) {
        session.emit(force);

        if (onActivity && session.status === "active") {
            onActivity(session.senderId);
        }
    }

    async function cleanupPartialFiles(session) {
        await Promise.all(
            session.files
                .filter(file => !file.done)
                .map(file => removeQuietly(file.target + PART_SUFFIX))
        );
    }

    async function finish(session, status, error) {
        if (!sessions.has(session.id)) return;

        session.status = status;
        session.finishedAt = Date.now();
        session.currentFile = null;

        if (error) session.error = error;

        sessions.delete(session.id);

        // Emit before cleanup so the UI never waits on the disk.
        session.emit(true);

        if (status !== "completed") {
            await cleanupPartialFiles(session);
        }
    }

    function startSweeper() {
        if (sweeper) return;

        sweeper = setInterval(() => {
            const now = Date.now();

            for (const session of sessions.values()) {
                if (now - session.lastActivity > LIMITS.SESSION_IDLE_MS) {
                    void finish(session, "failed", "Transfer timed out");
                }
            }
        }, LIMITS.SWEEP_INTERVAL_MS);

        sweeper.unref?.();
    }

    function requireSession(req, remoteIP, transferId) {
        const session = sessions.get(transferId);

        if (!session) throw new HttpError(404, "Transfer not found");

        const senderId = req.headers["x-sender-id"];

        if (senderId !== session.senderId || remoteIP !== session.ip) {
            throw new HttpError(403, "Unexpected transfer source");
        }

        // The connection may have been dropped since the offer was accepted.
        if (!authorize(session.senderId, remoteIP)) {
            throw new HttpError(403, "Device is not connected");
        }

        session.lastActivity = Date.now();

        return session;
    }

    // ---------- POST /transfer/offer ----------

    async function handleOffer(req, res, remoteIP) {
        const offer = await readJsonLimited(req, LIMITS.MAX_MANIFEST_BYTES);

        if (
            !offer ||
            typeof offer.transferId !== "string" ||
            !ID_PATTERN.test(offer.transferId) ||
            typeof offer.senderId !== "string" ||
            !Array.isArray(offer.files) ||
            offer.files.length === 0 ||
            offer.files.length > LIMITS.MAX_FILES
        ) {
            throw new HttpError(400, "Invalid transfer offer");
        }

        if (!Number.isInteger(offer.version) || offer.version > PROTOCOL_VERSION) {
            throw new HttpError(400, "Unsupported protocol version");
        }

        const peer = authorize(offer.senderId, remoteIP);

        if (!peer) throw new HttpError(403, "Device is not connected");

        if (sessions.has(offer.transferId)) {
            throw new HttpError(409, "Transfer already exists");
        }

        const receiveDir = path.resolve(await getReceiveDir());

        await fs.promises.mkdir(receiveDir, { recursive: true });

        // Map every file to a safe, collision-free location.
        const taken = new Set();
        const topFolderNames = new Map();
        const seenTargets = new Set();
        const files = [];
        let totalBytes = 0;

        for (let position = 0; position < offer.files.length; position += 1) {
            const entry = offer.files[position];

            if (
                !entry ||
                entry.index !== position ||
                !Number.isSafeInteger(entry.size) ||
                entry.size < 0
            ) {
                throw new HttpError(400, "Invalid file entry in offer");
            }

            const segments = sanitizeRelativePath(entry.relativePath);

            if (!segments) {
                throw new HttpError(400, `Invalid file path: ${String(entry.relativePath).slice(0, 120)}`);
            }

            let top;

            if (segments.length > 1) {
                const key = segments[0].toLowerCase();

                if (!topFolderNames.has(key)) {
                    topFolderNames.set(
                        key,
                        await uniqueName(receiveDir, segments[0], taken, false)
                    );
                }

                top = topFolderNames.get(key);
            } else {
                top = await uniqueName(receiveDir, segments[0], taken, true);
            }

            const target = path.join(receiveDir, top, ...segments.slice(1));

            if (!isInside(receiveDir, target)) {
                throw new HttpError(400, "Invalid file path");
            }

            const targetKey = target.toLowerCase();

            if (seenTargets.has(targetKey)) {
                throw new HttpError(400, `Duplicate file path: ${segments.join("/")}`);
            }

            seenTargets.add(targetKey);
            totalBytes += entry.size;

            files.push({
                index: position,
                size: entry.size,
                displayPath: segments.join("/"),
                target,
                bytes: 0,
                receiving: false,
                done: false
            });
        }

        // Refuse early when the disk obviously cannot hold the batch.
        try {
            const stats = await fs.promises.statfs(receiveDir);

            if (stats.bavail * stats.bsize < totalBytes) {
                throw new HttpError(507, "Not enough free space on the receiving device");
            }
        } catch (error) {
            if (error instanceof HttpError) throw error;
            // statfs unsupported: carry on.
        }

        const name =
            typeof offer.name === "string" && offer.name.trim()
                ? offer.name.trim().slice(0, 200)
                : describeBatch(
                    files.map(file => ({ relativePath: file.displayPath }))
                );

        const session = {
            id: offer.transferId,
            senderId: offer.senderId,
            senderName: peer.name || String(offer.senderName || "Device").slice(0, 100),
            ip: remoteIP,
            name,
            files,
            totalBytes,
            transferredBytes: 0,
            filesDone: 0,
            currentFile: null,
            status: "active",
            startedAt: Date.now(),
            finishedAt: undefined,
            error: undefined,
            lastActivity: Date.now(),
            measureSpeed: createSpeedMeter(),
            emit: null
        };

        session.emit = createThrottledEmitter(() => snapshot(session), onUpdate);

        sessions.set(session.id, session);
        startSweeper();
        notify(session, true);

        console.log(
            `[TRANSFER] Receiving ${files.length} file(s) (${totalBytes} bytes) from ${session.senderName}`
        );

        sendJson(res, 200, { accepted: true, protocolVersion: PROTOCOL_VERSION });
    }

    // ---------- PUT /transfer/:id/files/:index ----------

    async function handleFile(req, res, remoteIP, transferId, indexText) {
        const session = requireSession(req, remoteIP, transferId);

        if (session.status !== "active") {
            throw new HttpError(409, "Transfer is not active");
        }

        const index = Number(indexText);
        const file = Number.isInteger(index) ? session.files[index] : undefined;

        if (!file) throw new HttpError(404, "File not found in transfer");
        if (file.done) throw new HttpError(409, "File already received");
        if (file.receiving) throw new HttpError(409, "File is already being received");

        const declaredLength = req.headers["content-length"];

        if (declaredLength === undefined) {
            throw new HttpError(411, "Content-Length is required");
        }

        if (Number(declaredLength) !== file.size) {
            throw new HttpError(400, "Content-Length does not match the offer");
        }

        const partPath = file.target + PART_SUFFIX;

        file.receiving = true;
        file.bytes = 0;
        session.currentFile = file.displayPath;

        const counter = new Transform({
            transform(chunk, _encoding, callback) {
                file.bytes += chunk.length;
                session.transferredBytes += chunk.length;
                session.lastActivity = Date.now();

                if (file.bytes > file.size) {
                    callback(new Error("More data than declared"));
                    return;
                }

                notify(session);
                callback(null, chunk);
            }
        });

        try {
            await fs.promises.mkdir(path.dirname(file.target), { recursive: true });

            await pipeline(req, counter, fs.createWriteStream(partPath));

            if (file.bytes !== file.size) {
                throw new Error("Incomplete file data");
            }

            if (session.status !== "active") {
                throw new Error("Transfer ended");
            }

            await fs.promises.rename(partPath, file.target);
        } catch (error) {
            session.transferredBytes -= file.bytes;
            file.bytes = 0;
            file.receiving = false;

            await removeQuietly(partPath);

            console.warn(`[TRANSFER] Receiving ${file.displayPath} failed:`, error.message);

            // The sender normally cancels the whole transfer; the idle timer
            // covers the case where it just disappears.
            throw new HttpError(500, error.message);
        }

        file.receiving = false;
        file.done = true;
        session.filesDone += 1;
        notify(session, true);

        sendJson(res, 200, { success: true });
    }

    // ---------- POST /transfer/:id/complete ----------

    async function handleComplete(req, res, remoteIP, transferId) {
        const session = requireSession(req, remoteIP, transferId);

        // Drain the (empty) JSON body.
        await readJsonLimited(req, 64 * 1024).catch(() => ({}));

        if (session.files.some(file => !file.done)) {
            throw new HttpError(409, "Not all files were received");
        }

        await finish(session, "completed");

        console.log(`[TRANSFER] Received "${session.name}" from ${session.senderName}`);

        sendJson(res, 200, { success: true });
    }

    // ---------- POST /transfer/:id/cancel ----------

    async function handleCancel(req, res, remoteIP, transferId) {
        const session = requireSession(req, remoteIP, transferId);

        await readJsonLimited(req, 64 * 1024).catch(() => ({}));

        await finish(session, "cancelled");

        sendJson(res, 200, { success: true });
    }

    // ---------- Router ----------

    // Returns true when the request belonged to the transfer protocol.
    async function handle(req, res, remoteIP) {
        let url;

        try {
            url = new URL(req.url, "http://shareby.local");
        } catch {
            return false;
        }

        const parts = url.pathname.split("/").filter(Boolean);

        if (parts[0] !== "transfer") return false;

        try {
            if (req.method === "POST" && parts.length === 2 && parts[1] === "offer") {
                await handleOffer(req, res, remoteIP);
            } else if (
                req.method === "PUT" &&
                parts.length === 4 &&
                parts[2] === "files"
            ) {
                await handleFile(req, res, remoteIP, parts[1], parts[3]);
            } else if (
                req.method === "POST" &&
                parts.length === 3 &&
                parts[2] === "complete"
            ) {
                await handleComplete(req, res, remoteIP, parts[1]);
            } else if (
                req.method === "POST" &&
                parts.length === 3 &&
                parts[2] === "cancel"
            ) {
                await handleCancel(req, res, remoteIP, parts[1]);
            } else {
                throw new HttpError(404, "Endpoint not found");
            }
        } catch (error) {
            if (!(error instanceof HttpError)) {
                console.error("[TRANSFER] Receiver error:", error);
            }

            // Make sure an unread request body does not stall the socket.
            if (!req.complete) req.resume();

            sendJson(res, error.statusCode || 500, { error: error.message });
        }

        return true;
    }

    function cancelAll() {
        for (const session of Array.from(sessions.values())) {
            void finish(session, "cancelled", "Application closed");
        }
    }

    function close() {
        if (sweeper) clearInterval(sweeper);
        sweeper = null;
        cancelAll();
    }

    return { handle, close };
}

// ==================================
// SENDER
// ==================================

// options:
//   host, port                 receiver address
//   senderId, senderName       identity sent in the offer
//   deviceId, deviceName       receiver identity (for the UI)
//   files                      from buildManifest()
//   name                       optional transfer label
//   onUpdate(transfer)         progress / status for the UI
//
// Returns { id, done, cancel }. `done` always resolves with the final
// transfer object; it never rejects.
function startSend(options) {
    const {
        host,
        port,
        senderId,
        senderName,
        deviceId,
        deviceName,
        files,
        onUpdate
    } = options;

    const id = crypto.randomUUID();
    const controller = new AbortController();
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    const measureSpeed = createSpeedMeter();

    const state = {
        id,
        deviceId,
        deviceName,
        direction: "outgoing",
        name: options.name || describeBatch(files),
        totalBytes,
        transferredBytes: 0,
        speed: 0,
        status: "queued",
        startedAt: Date.now(),
        finishedAt: undefined,
        error: undefined,
        fileCount: files.length,
        filesDone: 0,
        currentFile: null
    };

    const emit = createThrottledEmitter(
        () => ({
            ...state,
            speed: state.status === "active" ? measureSpeed(state.transferredBytes) : 0
        }),
        onUpdate
    );

    function sendFile(file, baseBytes) {
        return new Promise((resolve, reject) => {
            if (controller.signal.aborted) {
                reject(new Error("Cancelled"));
                return;
            }

            let readStream = null;

            const request = http.request(
                {
                    host,
                    port,
                    path: `/transfer/${id}/files/${file.index}`,
                    method: "PUT",
                    agent,
                    headers: {
                        "Content-Type": "application/octet-stream",
                        "Content-Length": file.size,
                        "X-Sender-Id": senderId
                    },
                    timeout: LIMITS.SOCKET_TIMEOUT_MS
                },
                response => {
                    const chunks = [];

                    response.on("data", chunk => chunks.push(chunk));

                    response.on("end", () => {
                        cleanup();

                        let result = {};

                        try {
                            result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
                        } catch {
                            // Ignore.
                        }

                        if (response.statusCode >= 200 && response.statusCode < 300) {
                            resolve();
                        } else {
                            reject(new Error(result.error || `HTTP ${response.statusCode}`));
                        }
                    });
                }
            );

            const onAbort = () => {
                readStream?.destroy();
                request.destroy(new Error("Cancelled"));
            };

            function cleanup() {
                controller.signal.removeEventListener("abort", onAbort);
            }

            controller.signal.addEventListener("abort", onAbort, { once: true });

            request.on("timeout", () => request.destroy(new Error("Connection timed out")));

            request.on("error", error => {
                cleanup();
                readStream?.destroy();
                reject(error);
            });

            if (file.size === 0) {
                request.end();
                return;
            }

            let sent = 0;

            // `end` bounds the read, so a file that grew cannot overrun
            // Content-Length.
            readStream = fs.createReadStream(file.path, { start: 0, end: file.size - 1 });

            readStream.on("data", chunk => {
                sent += chunk.length;
                state.transferredBytes = baseBytes + sent;
                emit();
            });

            readStream.on("end", () => {
                if (sent !== file.size) {
                    request.destroy(new Error(`${file.relativePath} changed while sending`));
                }
            });

            readStream.on("error", error => {
                request.destroy(error);
            });

            readStream.pipe(request);
        });
    }

    async function run() {
        emit(true);

        try {
            await requestJson({
                host,
                port,
                method: "POST",
                urlPath: "/transfer/offer",
                timeout: LIMITS.OFFER_TIMEOUT_MS,
                body: {
                    version: PROTOCOL_VERSION,
                    transferId: id,
                    senderId,
                    senderName,
                    name: state.name,
                    totalBytes,
                    files: files.map(file => ({
                        index: file.index,
                        relativePath: file.relativePath,
                        size: file.size
                    }))
                }
            });

            state.status = "active";
            emit(true);

            let completedBytes = 0;

            for (const file of files) {
                if (controller.signal.aborted) throw new Error("Cancelled");

                state.currentFile = file.relativePath;

                await sendFile(file, completedBytes);

                completedBytes += file.size;
                state.transferredBytes = completedBytes;
                state.filesDone += 1;
                emit(true);
            }

            await requestJson({
                host,
                port,
                method: "POST",
                urlPath: `/transfer/${id}/complete`,
                body: { senderId },
                timeout: LIMITS.OFFER_TIMEOUT_MS,
                headers: { "X-Sender-Id": senderId }
            });

            state.status = "completed";
        } catch (error) {
            const cancelled = controller.signal.aborted;

            state.status = cancelled ? "cancelled" : "failed";
            state.error = cancelled ? undefined : error.message;

            // Tell the receiver so it can drop partial files right away.
            await requestJson({
                host,
                port,
                method: "POST",
                urlPath: `/transfer/${id}/cancel`,
                body: { senderId },
                timeout: 3000,
                headers: { "X-Sender-Id": senderId }
            }).catch(() => {});

            if (!cancelled) {
                console.warn(`[TRANSFER] Sending "${state.name}" failed:`, error.message);
            }
        }

        state.currentFile = null;
        state.finishedAt = Date.now();
        agent.destroy();
        emit(true);

        return { ...state, speed: 0 };
    }

    return {
        id,
        done: run(),
        cancel: () => controller.abort()
    };
}

module.exports = {
    PROTOCOL_VERSION,
    LIMITS,
    PART_SUFFIX,
    sanitizeRelativePath,
    buildManifest,
    describeBatch,
    createReceiver,
    startSend
};
