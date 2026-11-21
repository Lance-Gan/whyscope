import { fileURLToPath } from "node:url";
import { FileCaseStore } from "./store.ts";
import { startApiServer } from "./server.ts";

const directory = process.env["WHYSCOPE_DATA_DIR"] ?? fileURLToPath(new URL("../../../.whyscope-data/", import.meta.url));
const port = Number(process.env["WHYSCOPE_API_PORT"] ?? "3080");
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("WHYSCOPE_API_PORT must be an integer from 0 to 65535.");
const store = await FileCaseStore.open(directory);
try {
  const googleClientId = process.env["WHYSCOPE_GOOGLE_CLIENT_ID"];
  const api = await startApiServer({ store, port, ...(googleClientId ? { auth: { googleClientId } } : {}) });
  console.log(`WhyScope local API: ${api.origin} (private local files; no sharing or deployment)`);
  let stopping: Promise<void> | undefined;
  const shutdown = () => {
    stopping ??= api.close().then(() => store.close());
    void stopping.catch(() => { process.exitCode = 1; });
  };
  // npm may forward a signal already delivered to the process group. Keep both
  // handlers installed until cleanup finishes, and perform that cleanup once.
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (error) {
  await store.close();
  throw error;
}
