"use strict";

// Development runner (no extra dependencies): starts the Vite dev server,
// waits for it, then launches Electron pointed at it.

const { spawn } = require("child_process");
const path = require("path");
const http = require("http");

const root = path.join(__dirname, "..");
const URL = "http://127.0.0.1:5173";
const isWin = process.platform === "win32";

const vite = spawn(
    isWin ? "npx.cmd" : "npx",
    ["vite", "--config", "src/renderer/vite.config.mts"],
    { cwd: root, stdio: "inherit", shell: isWin }
);

let electronProcess = null;

function shutdown(code = 0) {
    if (electronProcess && !electronProcess.killed) electronProcess.kill();
    if (!vite.killed) vite.kill();
    process.exit(code);
}

function waitForServer(retries = 100) {
    return new Promise((resolve, reject) => {
        const attempt = left => {
            http.get(URL, res => {
                res.resume();
                resolve();
            }).on("error", () => {
                if (left <= 0) return reject(new Error("Vite did not start"));
                setTimeout(() => attempt(left - 1), 200);
            });
        };
        attempt(retries);
    });
}

waitForServer()
    .then(() => {
        const electronBinary = require("electron");

        electronProcess = spawn(electronBinary, ["."], {
            cwd: root,
            stdio: "inherit",
            env: { ...process.env, VITE_DEV_SERVER_URL: URL }
        });

        electronProcess.on("exit", code => shutdown(code ?? 0));
    })
    .catch(error => {
        console.error(error.message);
        shutdown(1);
    });

vite.on("exit", code => {
    if (!electronProcess) process.exit(code ?? 1);
});

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));
