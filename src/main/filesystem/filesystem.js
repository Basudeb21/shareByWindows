"use strict";

const modulejs = require("modulejs");

// Filesystem browser used by the folder tree (read-only: directories only).
modulejs.define("filesystem", ["electron"], electron => {
    const os = require("os");
    const path = require("path");
    const fs = require("fs");

    const { app } = electron;

    function getCommonFolders() {
        const folders = [
            { key: "desktop", name: "Desktop" },
            { key: "documents", name: "Documents" },
            { key: "downloads", name: "Downloads" },
            { key: "pictures", name: "Pictures" },
            { key: "videos", name: "Videos" },
            { key: "music", name: "Music" }
        ];

        return folders
            .map(folder => {
                try {
                    return {
                        name: folder.name,
                        path: app.getPath(folder.key),
                        type: "common"
                    };
                } catch (error) {
                    console.warn(
                        `[FILESYSTEM] Could not resolve ${folder.name}:`,
                        error.message
                    );

                    return null;
                }
            })
            .filter(Boolean);
    }

    // Get available Windows drives.
    async function getWindowsDrives() {
        const driveLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

        const results = await Promise.all(
            driveLetters.map(async letter => {
                const drivePath = `${letter}:\\`;

                try {
                    await fs.promises.readdir(drivePath);

                    return {
                        name: `${letter}:`,
                        path: drivePath,
                        type: "drive"
                    };
                } catch {
                    return null;
                }
            })
        );

        return results.filter(Boolean);
    }

    // Get filesystem roots for the current operating system.
    async function getFolderRoots() {
        const commonFolders = getCommonFolders();

        if (process.platform === "win32") {
            const drives = await getWindowsDrives();

            return {
                platform: "win32",
                roots: [
                    {
                        name: "This PC",
                        type: "group",
                        children: drives
                    },
                    {
                        name: "Quick Access",
                        type: "group",
                        children: commonFolders
                    }
                ]
            };
        }

        return {
            platform: process.platform,
            roots: [
                {
                    name: "Filesystem",
                    path: path.parse(path.resolve("/")).root,
                    type: "root"
                },
                {
                    name: "Home",
                    path: os.homedir(),
                    type: "home"
                },
                {
                    name: "Quick Access",
                    type: "group",
                    children: commonFolders
                }
            ]
        };
    }

    // Read only immediate child directories.
    // Subdirectories are loaded when the user expands a folder.
    async function readFolderDirectories(folderPath) {
        if (
            typeof folderPath !== "string" ||
            folderPath.length === 0 ||
            folderPath.length > 4096 ||
            folderPath.includes("\0") ||
            !path.isAbsolute(folderPath)
        ) {
            throw new Error("Invalid folder path");
        }

        const entries = await fs.promises.readdir(
            folderPath,
            { withFileTypes: true }
        );

        return entries
            .filter(entry => entry.isDirectory())
            .map(entry => ({
                name: entry.name,
                path: path.join(folderPath, entry.name),
                type: "folder"
            }))
            .sort((a, b) =>
                a.name.localeCompare(b.name, undefined, {
                    sensitivity: "base"
                })
            );
    }

    const MAX_FILES = 50000;

    function assertFolderPath(folderPath) {
        if (
            typeof folderPath !== "string" ||
            folderPath.length === 0 ||
            folderPath.length > 4096 ||
            folderPath.includes("\0") ||
            !path.isAbsolute(folderPath)
        ) {
            throw new Error("Invalid folder path");
        }
    }

    // Recursively lists the files inside a folder so it can be added to the
    // share selection. Symlinks are skipped; unreadable entries are ignored.
    // `relativePath` starts with the folder's own name and uses "/".
    async function listFolderFiles(folderPath) {
        assertFolderPath(folderPath);

        const resolved = path.resolve(folderPath);

        if (path.parse(resolved).root === resolved) {
            throw new Error("Choose a folder, not a drive or filesystem root");
        }

        const rootName = path.basename(resolved);
        const files = [];
        let truncated = false;
        const pending = [{ dir: resolved, rel: rootName }];

        while (pending.length > 0 && !truncated) {
            const { dir, rel } = pending.pop();

            let entries;

            try {
                entries = await fs.promises.readdir(dir, {
                    withFileTypes: true
                });
            } catch {
                continue;
            }

            for (const entry of entries) {
                if (entry.isDirectory()) {
                    pending.push({
                        dir: path.join(dir, entry.name),
                        rel: `${rel}/${entry.name}`
                    });
                } else if (entry.isFile()) {
                    if (files.length >= MAX_FILES) {
                        truncated = true;
                        break;
                    }

                    const filePath = path.join(dir, entry.name);

                    try {
                        const stat = await fs.promises.stat(filePath);

                        files.push({
                            name: entry.name,
                            path: filePath,
                            size: stat.size,
                            relativePath: `${rel}/${entry.name}`
                        });
                    } catch {
                        // Unreadable file: skip.
                    }
                }
            }
        }

        files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

        return { rootPath: resolved, rootName, files, truncated };
    }

    return { getFolderRoots, readFolderDirectories, listFolderFiles };
});
