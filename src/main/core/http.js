"use strict";

const modulejs = require("modulejs");

// HTTP helpers shared by the connection server and client.
modulejs.define("http", () => {
    const http = require("http");

    function sendJson(res, statusCode, data) {
        res.writeHead(statusCode, {
            "Content-Type": "application/json"
        });

        res.end(JSON.stringify(data));
    }

    function readJson(req) {
        return new Promise((resolve, reject) => {
            let body = "";

            req.on("data", chunk => {
                body += chunk;

                if (Buffer.byteLength(body) > 1024 * 1024) {
                    reject(new Error("Request body too large"));
                    req.destroy();
                }
            });

            req.on("end", () => {
                try {
                    resolve(JSON.parse(body));
                } catch {
                    reject(new Error("Invalid JSON"));
                }
            });

            req.on("error", reject);
        });
    }

    function postJson(ip, port, endpoint, data) {
        return new Promise((resolve, reject) => {
            const request = http.request(
                {
                    hostname: ip,
                    port,
                    path: endpoint,
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    timeout: 5000
                },
                response => {
                    let body = "";

                    response.on("data", chunk => {
                        body += chunk;
                    });

                    response.on("end", () => {
                        let result = {};

                        try {
                            result = JSON.parse(body);
                        } catch {
                            // Ignore invalid response JSON.
                        }

                        if (
                            response.statusCode >= 200 &&
                            response.statusCode < 300
                        ) {
                            resolve(result);
                        } else {
                            reject(
                                new Error(
                                    result.error ||
                                    `HTTP ${response.statusCode}`
                                )
                            );
                        }
                    });
                }
            );

            request.on("timeout", () => {
                request.destroy(new Error("Request timed out"));
            });

            request.on("error", reject);

            request.write(JSON.stringify(data));
            request.end();
        });
    }

    function normalizeRemoteIP(address) {
        if (!address) return null;

        return address.startsWith("::ffff:")
            ? address.substring(7)
            : address;
    }

    return { sendJson, readJson, postJson, normalizeRemoteIP, createServer: http.createServer };
});
