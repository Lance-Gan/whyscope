import type { DemoFixture } from "../../packages/diagnostic-core/src/index.ts";

// Authored test data only: no request is sent and no real failure was captured.
export const demoFixture: DemoFixture = Object.freeze({
  id: "demo-http-503",
  label: "Synthetic HTTP response",
  source: "simulated",
  method: "GET",
  path: "/demo/example",
  status: 503,
});
