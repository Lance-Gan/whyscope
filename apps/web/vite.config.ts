import { defineConfig } from "vite";

export default defineConfig({
  // Serve only the local sample; no proxy, backend, or public deployment.
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});
