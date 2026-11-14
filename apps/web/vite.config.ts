import { defineConfig } from "vite";
import { localApiPlugin } from "./local-api.ts";

export default defineConfig({
  plugins: [localApiPlugin()],
  // UI and the existing API share one loopback listener and cookie origin.
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
