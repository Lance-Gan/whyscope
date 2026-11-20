/** A synthetic fixture for checking repository wiring, not a diagnostic case. */
export interface DemoFixture {
  readonly id: string;
  readonly label: string;
  readonly source: "simulated";
  readonly method: "GET";
  readonly path: string;
  readonly status: number;
}

/** Return plain text for the sample app without claiming an observed failure. */
export function formatDemoSummary(fixture: DemoFixture): string {
  if (fixture.source !== "simulated") {
    throw new TypeError("The sample app only accepts explicitly simulated fixtures.");
  }

  if (!Number.isInteger(fixture.status) || fixture.status < 100 || fixture.status > 599) {
    throw new RangeError("The fixture HTTP status must be an integer from 100 to 599.");
  }

  return `Simulated · ${fixture.method} ${fixture.path} → HTTP ${fixture.status}`;
}

export * from "./model.ts";
export * from "./recognition.ts";
export * from "./redaction.ts";
export * from "./engine.ts";
export * from "./intake.ts";
export * from "./demo-catalog.ts";
export * from "./architecture-demo.ts";
export * from "./evidence-view.ts";
export * from "./import.ts";
export * from "./report.ts";
export * from "./advice.ts";
export * from "./browser-capture.ts";
export * from "./telemetry.ts";
export * from "./code-context.ts";
export * from "./repair-verification.ts";
