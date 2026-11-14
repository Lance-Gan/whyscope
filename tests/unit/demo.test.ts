import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDemoSummary,
  type DemoFixture,
} from "../../packages/diagnostic-core/src/index.ts";
import { demoFixture } from "../fixtures/demo.ts";

test("the shared fixture is explicitly simulated and renders with that label", () => {
  assert.equal(demoFixture.source, "simulated");
  assert.equal(
    formatDemoSummary(demoFixture),
    "Simulated · GET /demo/example → HTTP 503",
  );
});

test("valid HTTP status boundaries remain displayable", () => {
  for (const status of [100, 599]) {
    assert.equal(
      formatDemoSummary({ ...demoFixture, status }),
      `Simulated · GET /demo/example → HTTP ${status}`,
    );
  }
});

test("invalid HTTP statuses cannot appear as valid sample evidence", () => {
  for (const status of [-1, 0, 99, 600, 200.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => formatDemoSummary({ ...demoFixture, status }), RangeError);
  }
});

test("a caller cannot relabel observed data as the simulated demo", () => {
  const unsupported = { ...demoFixture, source: "observed" } as unknown as DemoFixture;
  assert.throws(() => formatDemoSummary(unsupported), TypeError);
});
