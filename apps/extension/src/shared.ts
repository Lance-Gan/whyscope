import type { BrowserCaptureEvent } from "../../../packages/diagnostic-core/src/browser-capture.ts";

export interface CaptureTarget { tabId: number; origin: string; pattern: string }
export interface CaptureState {
  target: CaptureTarget | null;
  armed: boolean;
  startedAt: number;
  events: BrowserCaptureEvent[];
  revision: string;
  notice: string;
}
export const STATE_KEY = "whyscope.quick-capture.v1";
export const HANDOFF_KEY = "whyscope.quick-capture.handoff.v1";
export const MAX_COLLECTION_BYTES = 16_384;
export const CAPTURE_TTL_MS = 5 * 60_000;
export const emptyState = (notice = "Open Quick Capture from the toolbar on the tab you want to inspect."): CaptureState => ({
  target: null, armed: false, startedAt: 0, events: [], revision: crypto.randomUUID(), notice,
});

export function httpOrigin(input: string): string {
  const url = new URL(input);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hostname.length > 253) throw new TypeError("Unsupported page");
  return url.origin;
}
export function hostPattern(origin: string): string {
  const url = new URL(origin);
  return `${url.protocol}//${url.hostname}/*`;
}
export function workspaceOrigin(input: unknown): string {
  if (typeof input !== "string" || input.length > 100) throw new TypeError("Invalid workspace");
  const url = new URL(input);
  if (url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new TypeError("Use a local WhyScope workspace address");
  return url.origin;
}
