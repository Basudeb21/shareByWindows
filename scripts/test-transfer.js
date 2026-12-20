"use strict";

// Integration test for src/main/transfer/engine.js. No Electron needed:
//   node scripts/test-transfer.js

const assert = require("assert");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const engine = require("../src/main/transfer/engine");

const SENDER_ID = "sender-device-0001";

function sha256(file) {
    return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function listAll(dir, base = dir) {
    const out = [];

    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);

        if (entry.isDirectory()) out.push(...listAll(full, base));
        else out.push(path.relative(base, full).split(path.sep).join("/"));
    }

    return out.sort();
}

function rawRequest(port, method, urlPath, { headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
        const payload = body === undefined ? null : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));

        const request = http.request(
            {
                host: "127.0.0.1",
                port,
                path: urlPath,
                method,
                headers: {
                    ...(payload ? { "Content-Type": "application/json", "Content-Length": payload.length } : {}),
                    ...headers
                }
            },
            response => {
                const chunks = [];

                response.on("data", chunk => chunks.push(chunk));
                response.on("end", () => {
                    let json = {};

                    try { json = JSON.parse(Buffer.concat(chunks).toString()); } catch { /* ignore */ }

                    resolve({ status: response.statusCode, json });
                });
            }
        );

        request.on("error", reject);
        request.end(payload || undefined);
    });
}

async function main() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shareby-test-"));
    const srcDir = path.join(root, "src");
    const recvDir = path.join(root, "received");

    // ---------- fixtures ----------
    fs.mkdirSync(path.join(srcDir, "Photos", "2026", "trip"), { recursive: true });
    fs.writeFileSync(path.join(srcDir, "Photos", "a.txt"), "hello");
    fs.writeFileSync(path.join(srcDir, "Photos", "2026", "b.bin"), crypto.randomBytes(300000));
    fs.writeFileSync(path.join(srcDir, "Photos", "2026", "trip", "empty.dat"), "");
    fs.writeFileSync(path.join(srcDir, "Photos", "name: with*bad?chars.txt"), "sanitise me");
    fs.writeFileSync(path.join(srcDir, "loose.pdf"), crypto.randomBytes(1000));
    fs.writeFileSync(path.join(srcDir, "big.iso"), crypto.randomBytes(40 * 1024 * 1024));

    const updates = [];
    const trusted = new Map([[SENDER_ID, "127.0.0.1"]]);
    let activity = 0;

    const receiver = engine.createReceiver({
        getReceiveDir: () => recvDir,
        authorize: (id, ip) => (trusted.get(id) === ip ? { name: "Sender PC" } : null),
        onUpdate: update => updates.push(update),
        onActivity: () => { activity += 1; }
    });

    const server = http.createServer(async (req, res) => {
        const ip = (req.socket.remoteAddress || "").replace("::ffff:", "");

        if (!(await receiver.handle(req, res, ip))) {
            res.writeHead(404).end();
        }
    });

    server.requestTimeout = 0;
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;

    const inputs = [
        ...["Photos/a.txt", "Photos/2026/b.bin", "Photos/2026/trip/empty.dat", "Photos/name: with*bad?chars.txt"].map(rel => ({
            path: path.join(srcDir, rel),
            relativePath: rel
        })),
        { path: path.join(srcDir, "loose.pdf"), relativePath: "loose.pdf" },
        { path: path.join(srcDir, "big.iso"), relativePath: "big.iso" },
        { path: path.join(srcDir, "does-not-exist.txt"), relativePath: "does-not-exist.txt" }
    ];

    const send = async (files, extra = {}) => {
        const handle = engine.startSend({
            host: "127.0.0.1",
            port,
            senderId: SENDER_ID,
            senderName: "Sender PC",
            deviceId: "receiver",
            deviceName: "Receiver",
            files,
            onUpdate: () => {},
            ...extra
        });

        return { handle, final: await handle.done };
    };

    // ---------- 1. happy path ----------
    {
        const { files, skipped } = await engine.buildManifest(inputs);

        assert.strictEqual(skipped, 1, "missing file is skipped");
        assert.strictEqual(files.length, 6);

        const started = Date.now();
        const { final } = await send(files);

        assert.strictEqual(final.status, "completed", `status: ${final.status} ${final.error || ""}`);
        assert.strictEqual(final.filesDone, 6);
        assert.strictEqual(final.transferredBytes, final.totalBytes);

        const got = listAll(recvDir);

        assert.deepStrictEqual(got, [
            "Photos/2026/b.bin",
            "Photos/2026/trip/empty.dat",
            "Photos/a.txt",
            "Photos/name_ with_bad_chars.txt",
            "big.iso",
            "loose.pdf"
        ]);

        assert.strictEqual(sha256(path.join(recvDir, "big.iso")), sha256(path.join(srcDir, "big.iso")));
        assert.strictEqual(sha256(path.join(recvDir, "Photos/2026/b.bin")), sha256(path.join(srcDir, "Photos/2026/b.bin")));
        assert.strictEqual(fs.statSync(path.join(recvDir, "Photos/2026/trip/empty.dat")).size, 0);
        assert.ok(!got.some(name => name.endsWith(engine.PART_SUFFIX)), "no .part files left");

        const last = updates[updates.length - 1];

        assert.strictEqual(last.direction, "incoming");
        assert.strictEqual(last.status, "completed");
        assert.ok(activity > 0, "onActivity called");

        const seconds = (Date.now() - started) / 1000;

        console.log(`ok 1  folder + files + 40MB file transferred intact (${seconds.toFixed(2)}s)`);
    }

    // ---------- 2. name collisions ----------
    {
        const { files } = await engine.buildManifest(inputs);
        const { final } = await send(files.slice(0, 5)); // everything except big.iso

        assert.strictEqual(final.status, "completed");

        const got = listAll(recvDir);

        assert.ok(got.includes("Photos (1)/a.txt"), "folder renamed, not merged");
        assert.ok(got.includes("loose (1).pdf"), "file renamed, not overwritten");
        assert.strictEqual(fs.readFileSync(path.join(recvDir, "Photos/a.txt"), "utf8"), "hello");

        console.log("ok 2  collisions get (1) suffix, nothing overwritten");
    }

    // ---------- 3. path traversal is rejected ----------
    {
        const attempts = ["../evil.txt", "a/../../evil.txt", "..\\evil.txt", "ok/../../x"];

        for (const relativePath of attempts) {
            const result = await rawRequest(port, "POST", "/transfer/offer", {
                body: {
                    version: 1,
                    transferId: crypto.randomUUID(),
                    senderId: SENDER_ID,
                    files: [{ index: 0, relativePath, size: 1 }]
                }
            });

            assert.strictEqual(result.status, 400, `rejects ${relativePath}`);
        }

        // Absolute paths are folded into the receive folder, never outside it.
        const id = crypto.randomUUID();
        const offer = await rawRequest(port, "POST", "/transfer/offer", {
            body: { version: 1, transferId: id, senderId: SENDER_ID, files: [{ index: 0, relativePath: "/etc/passwd-test", size: 3 }] }
        });

        assert.strictEqual(offer.status, 200);

        const put = await rawRequest(port, "PUT", `/transfer/${id}/files/0`, {
            headers: { "X-Sender-Id": SENDER_ID, "Content-Length": "3" },
            body: "abc"
        });

        assert.strictEqual(put.status, 200);
        assert.ok(fs.existsSync(path.join(recvDir, "etc", "passwd-test")), "absolute path stayed inside receive dir");
        assert.ok(!fs.existsSync("/etc/passwd-test"));

        await rawRequest(port, "POST", `/transfer/${id}/cancel`, { headers: { "X-Sender-Id": SENDER_ID }, body: {} });

        console.log("ok 3  traversal attempts rejected, absolute paths contained");
    }

    // ---------- 4. unauthorised / spoofed senders ----------
    {
        const unknown = await rawRequest(port, "POST", "/transfer/offer", {
            body: { version: 1, transferId: crypto.randomUUID(), senderId: "stranger-device-1", files: [{ index: 0, relativePath: "x", size: 1 }] }
        });

        assert.strictEqual(unknown.status, 403, "unknown device refused");

        // Valid session, wrong sender header.
        const id = crypto.randomUUID();

        await rawRequest(port, "POST", "/transfer/offer", {
            body: { version: 1, transferId: id, senderId: SENDER_ID, files: [{ index: 0, relativePath: "spoof.txt", size: 3 }] }
        });

        const spoof = await rawRequest(port, "PUT", `/transfer/${id}/files/0`, {
            headers: { "X-Sender-Id": "someone-else-0001", "Content-Length": "3" },
            body: "abc"
        });

        assert.strictEqual(spoof.status, 403, "wrong sender header refused");

        // Wrong Content-Length vs. offer.
        const mismatch = await rawRequest(port, "PUT", `/transfer/${id}/files/0`, {
            headers: { "X-Sender-Id": SENDER_ID, "Content-Length": "5" },
            body: "abcde"
        });

        assert.strictEqual(mismatch.status, 400, "size mismatch refused");

        // Connection dropped after the offer.
        trusted.delete(SENDER_ID);

        const dropped = await rawRequest(port, "PUT", `/transfer/${id}/files/0`, {
            headers: { "X-Sender-Id": SENDER_ID, "Content-Length": "3" },
            body: "abc"
        });

        assert.strictEqual(dropped.status, 403, "disconnected device refused mid-transfer");

        trusted.set(SENDER_ID, "127.0.0.1");

        await rawRequest(port, "POST", `/transfer/${id}/cancel`, { headers: { "X-Sender-Id": SENDER_ID }, body: {} });

        console.log("ok 4  unknown, spoofed and disconnected senders refused");
    }

    // ---------- 5. cancel mid-transfer cleans up ----------
    {
        // Loopback is too fast to cancel on a timer, so cancel the moment the
        // receiver has started writing the .part file of a large (sparse) file.
        const sparse = path.join(srcDir, "sparse.bin");

        fs.writeFileSync(sparse, "");
        fs.truncateSync(sparse, 300 * 1024 * 1024);

        const before = listAll(recvDir);
        const { files } = await engine.buildManifest([
            { path: sparse, relativePath: "cancel-me/sparse.bin" }
        ]);

        const handle = engine.startSend({
            host: "127.0.0.1", port, senderId: SENDER_ID, senderName: "Sender PC",
            deviceId: "receiver", deviceName: "Receiver", files,
            onUpdate: () => {}
        });

        let sawPartFile = false;

        const poll = setInterval(() => {
            const partDir = path.join(recvDir, "cancel-me");

            if (fs.existsSync(partDir) && fs.readdirSync(partDir).some(n => n.endsWith(engine.PART_SUFFIX))) {
                sawPartFile = true;
                clearInterval(poll);
                handle.cancel();
            }
        }, 1);

        const final = await handle.done;

        clearInterval(poll);

        assert.ok(sawPartFile, "cancel was triggered while the file was mid-transfer");
        assert.strictEqual(final.status, "cancelled");
        assert.ok(final.transferredBytes < final.totalBytes, "stopped before the end");

        await new Promise(resolve => setTimeout(resolve, 300));

        const after = listAll(recvDir);

        assert.deepStrictEqual(after, before, "no partial file left behind");

        const last = updates[updates.length - 1];

        assert.strictEqual(last.status, "cancelled");

        console.log("ok 5  cancel mid-file stops the transfer and removes the partial file");
    }

    // ---------- 6. receiver unreachable / refuses ----------
    {
        const { files } = await engine.buildManifest(inputs.slice(0, 1));

        trusted.delete(SENDER_ID);

        const refused = await send(files);

        assert.strictEqual(refused.final.status, "failed");
        assert.match(refused.final.error, /not connected/i);

        trusted.set(SENDER_ID, "127.0.0.1");

        server.close();
        server.closeAllConnections?.();

        const down = await send(files, { port });

        assert.strictEqual(down.final.status, "failed");

        console.log("ok 6  refusal and unreachable receiver reported as failed");
    }

    // ---------- 7. file changed while sending ----------
    {
        const server2 = http.createServer(async (req, res) => {
            const ip = (req.socket.remoteAddress || "").replace("::ffff:", "");

            if (!(await receiver.handle(req, res, ip))) res.writeHead(404).end();
        });

        await new Promise(resolve => server2.listen(0, "127.0.0.1", resolve));

        const shrinking = path.join(srcDir, "shrinks.bin");

        fs.writeFileSync(shrinking, crypto.randomBytes(5000));

        const { files } = await engine.buildManifest([{ path: shrinking, relativePath: "shrinks.bin" }]);

        fs.writeFileSync(shrinking, crypto.randomBytes(100)); // truncated after the manifest was built

        const result = await send(files, { port: server2.address().port });

        assert.strictEqual(result.final.status, "failed");

        await new Promise(resolve => setTimeout(resolve, 300)); // receiver cleans up asynchronously

        const leftovers = listAll(recvDir).filter(name => name.includes("shrinks"));

        assert.deepStrictEqual(leftovers, [], "truncated file and its .part file are gone");

        server2.close();
        server2.closeAllConnections?.();

        console.log("ok 7  file modified during send is detected and discarded");
    }

    receiver.close();
    fs.rmSync(root, { recursive: true, force: true });

    console.log("\nAll transfer engine tests passed.");
}

main().catch(error => {
    console.error("\nTEST FAILED:", error);
    process.exit(1);
});
