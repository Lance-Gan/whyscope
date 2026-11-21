import { Server, type RequestListener } from "node:http";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePath, type Plugin, type PreviewServer, type ViteDevServer } from "vite";
import type { AuthRuntimeOptions } from "../api/src/auth.ts";
import { createApiHandler } from "../api/src/server.ts";
import { FileCaseStore } from "../api/src/store.ts";

const defaultDirectory = fileURLToPath(new URL("../../.whyscope-data/", import.meta.url));
// Preserve Vite 8's built-in exclusions when adding the private case directory.
const vitePrivateFiles = [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**"];

/** Mount the native API before Vite handles assets; never proxy or rewrite headers. */
export function localApiPlugin(options: { auth?: AuthRuntimeOptions; dataDirectory?: string } = {}): Plugin {
  const directory = resolve(options.dataDirectory ?? process.env["WHYSCOPE_DATA_DIR"] ?? defaultDirectory);
  const clientId = process.env["WHYSCOPE_GOOGLE_CLIENT_ID"];
  const auth = options.auth ?? (clientId ? { googleClientId: clientId } : {});
  let opened: Promise<FileCaseStore> | undefined;
  let handler: Promise<RequestListener> | undefined;
  let closing: Promise<void> | undefined;
  let shutdown: (() => void) | undefined;
  const close = (): Promise<void> => {
    closing ??= (async () => {
      try {
        const store = await opened?.catch(() => undefined);
        if (store) await store.close();
      } finally {
        if (shutdown) {
          process.off("SIGINT", shutdown);
          process.off("SIGTERM", shutdown);
        }
      }
    })();
    return closing;
  };
  const mount = (vite: ViteDevServer | PreviewServer): void => {
    const server = vite.httpServer;
    if (!(server instanceof Server)) throw new TypeError("The local API requires Vite's loopback HTTP listener.");
    server.headersTimeout = 5_000;
    server.requestTimeout = 10_000;
    server.keepAliveTimeout = 1_000;
    // Vite uses a one-shot SIGTERM listener. Keep cleanup protected when npm
    // forwards a duplicate signal, and also close private storage on Ctrl+C.
    shutdown = () => { void vite.close().catch(() => { process.exitCode = 1; }); };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
    const getOrigin = () => {
      const address = server.address();
      if (!address || typeof address === "string" || address.address !== "127.0.0.1") throw new TypeError("The local API requires an active loopback listener.");
      return `http://127.0.0.1:${address.port}`;
    };
    // Opening only on an API request avoids creating a lock when Vite fails to
    // bind its port. All requests share one opening promise and one store.
    vite.middlewares.use((request, response, next) => {
      if (!request.url?.startsWith("/api")) { next(); return; }
      if (closing) {
        response.writeHead(503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        response.end(JSON.stringify({ error: { code: "LOCAL_API_CLOSED", message: "The local API is closing." } }));
        return;
      }
      opened ??= FileCaseStore.open(directory);
      handler ??= opened.then(store => createApiHandler(store, getOrigin, auth));
      void handler.then(serve => serve(request, response)).catch(() => {
        if (response.headersSent || response.destroyed) { response.destroy(); return; }
        response.writeHead(503, {
          "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
        });
        response.end(JSON.stringify({ error: { code: "LOCAL_STORAGE_UNAVAILABLE", message: "Private local storage could not be opened." } }));
      });
    });
  };
  return {
    name: "whyscope-local-api",
    config() {
      return {
        server: {
          cors: false,
          fs: { deny: [...vitePrivateFiles, "**/.whyscope-data/**", `${normalizePath(directory)}/**`] },
          watch: { ignored: [`${normalizePath(directory)}/**`] },
        },
        preview: { cors: false },
      };
    },
    configResolved(config) {
      if (config.command !== "serve") return;
      for (const options of [config.server, config.preview]) {
        if (options.host !== "127.0.0.1" || options.https || !options.strictPort || options.cors !== false || options.proxy) {
          throw new TypeError("WhyScope requires strict-port, same-origin HTTP on 127.0.0.1, with no CORS or proxy.");
        }
      }
      if (config.server.middlewareMode) throw new TypeError("The local API requires Vite to own its HTTP listener.");
      const fromWebRoot = relative(config.root, directory);
      if (fromWebRoot === "" || (!fromWebRoot.startsWith(`..${sep}`) && fromWebRoot !== ".." && !fromWebRoot.startsWith(sep))) {
        throw new TypeError("Private case storage must remain outside the web root and its public/build assets.");
      }
    },
    configureServer: mount,
    configurePreviewServer: mount,
    closeServer: close,
    closePreviewServer: close,
  };
}
