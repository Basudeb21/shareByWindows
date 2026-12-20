import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Strict Content-Security-Policy for the packaged app. It is only injected in
// production builds because the Vite dev server needs inline scripts for HMR.
const productionCsp: Plugin = {
  name: "shareby-production-csp",
  apply: "build",
  transformIndexHtml() {
    return [
      {
        tag: "meta",
        attrs: {
          "http-equiv": "Content-Security-Policy",
          content:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
        },
        injectTo: "head-prepend",
      },
    ];
  },
};

export default defineConfig({
  root: here,
  // Relative asset URLs so the build loads from file:// inside Electron.
  base: "./",
  plugins: [react(), productionCsp],
  build: {
    outDir: path.resolve(here, "../../dist/renderer"),
    emptyOutDir: true,
    target: "chrome140",
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
});
