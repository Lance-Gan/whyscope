export const SPOTLIGHT_STORAGE_KEY = "whyscope.spotlight.v1";
export type SpotlightStatus = "completed" | "skipped";
export interface SpotlightPreference { version: 1; status: SpotlightStatus }
export interface SpotlightStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** Only the optional tour preference is retained; never case content or identity. */
export function readSpotlightPreference(storage: SpotlightStorage | null | undefined): SpotlightPreference | null {
  try {
    const text = storage?.getItem(SPOTLIGHT_STORAGE_KEY);
    if (!text || text.length > 128) return null;
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (Object.keys(record).sort().join(",") !== "status,version" || record["version"] !== 1 || (record["status"] !== "completed" && record["status"] !== "skipped")) return null;
    return { version: 1, status: record["status"] as SpotlightStatus };
  } catch { return null; }
}

export function writeSpotlightPreference(storage: SpotlightStorage | null | undefined, status: SpotlightStatus): boolean {
  if (status !== "completed" && status !== "skipped") return false;
  try {
    if (!storage) return false;
    storage.setItem(SPOTLIGHT_STORAGE_KEY, JSON.stringify({ version: 1, status }));
    return true;
  } catch { return false; }
}

export interface SpotlightRect { left: number; top: number; width: number; height: number }
export interface SpotlightSize { width: number; height: number }
export interface SpotlightGeometry {
  cutout: SpotlightRect | null;
  popover: SpotlightRect;
  placement: "center" | "below" | "above" | "right" | "left";
}
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));
function validSize(value: SpotlightSize): boolean {
  return Number.isFinite(value.width) && Number.isFinite(value.height) && value.width > 0 && value.height > 0;
}
function overlap(a: SpotlightRect, b: SpotlightRect): number {
  return Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
}

export function clipSpotlightRect(target: SpotlightRect, clips: SpotlightRect[]): SpotlightRect | null {
  if (!validSize(target) || !Number.isFinite(target.left) || !Number.isFinite(target.top)) return null;
  let left = target.left, top = target.top, right = left + target.width, bottom = top + target.height;
  for (const clip of clips) {
    if (!validSize(clip) || !Number.isFinite(clip.left) || !Number.isFinite(clip.top)) return null;
    left = Math.max(left, clip.left); top = Math.max(top, clip.top);
    right = Math.min(right, clip.left + clip.width); bottom = Math.min(bottom, clip.top + clip.height);
  }
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** The smallest vertical scroll that leaves room for both a full target and guide. */
export function planSpotlightScroll(target: SpotlightRect, size: SpotlightSize, viewport: SpotlightSize): { deltaY: number; fits: boolean } {
  if (!validSize(target) || !validSize(size) || !validSize(viewport) || !Number.isFinite(target.left) || !Number.isFinite(target.top)) return { deltaY: 0, fits: false };
  const current = placeSpotlight(target, size, viewport);
  const fullyVisible = target.top >= 5 && target.top + target.height <= viewport.height - 5;
  if (fullyVisible && current.cutout && overlap(current.popover, current.cutout) === 0) return { deltaY: 0, fits: true };
  // Account for the 5px halo, 12px card gap and 12px viewport margin.
  if (target.height + size.height + 46 > viewport.height) return { deltaY: 0, fits: false };
  const positions = [17, size.height + 29];
  const desiredTop = positions.sort((a, b) => Math.abs(target.top - a) - Math.abs(target.top - b))[0]!;
  return { deltaY: target.top - desiredTop, fits: true };
}

/** Viewport clipping and placement only; this does not inspect or change the page. */
export function placeSpotlight(target: SpotlightRect | null, size: SpotlightSize, viewport: SpotlightSize): SpotlightGeometry {
  const width = validSize(viewport) ? viewport.width : 320;
  const height = validSize(viewport) ? viewport.height : 480;
  const margin = Math.min(12, width / 4, height / 4);
  const popoverWidth = clamp(validSize(size) ? size.width : 360, 1, width - margin * 2);
  const popoverHeight = clamp(validSize(size) ? size.height : 260, 1, height - margin * 2);
  const bounded = (left: number, top: number): SpotlightRect => ({
    left: clamp(left, margin, width - margin - popoverWidth),
    top: clamp(top, margin, height - margin - popoverHeight), width: popoverWidth, height: popoverHeight,
  });
  const center = bounded((width - popoverWidth) / 2, (height - popoverHeight) / 2);
  if (!target || !validSize(target) || !Number.isFinite(target.left) || !Number.isFinite(target.top)) return { cutout: null, popover: center, placement: "center" };
  const left = clamp(target.left - 5, 0, width), top = clamp(target.top - 5, 0, height);
  const right = clamp(target.left + target.width + 5, 0, width), bottom = clamp(target.top + target.height + 5, 0, height);
  if (right <= left || bottom <= top) return { cutout: null, popover: center, placement: "center" };
  const cutout = { left, top, width: right - left, height: bottom - top };
  const candidates = [
    { placement: "below" as const, rect: bounded(left + (cutout.width - popoverWidth) / 2, bottom + 12) },
    { placement: "above" as const, rect: bounded(left + (cutout.width - popoverWidth) / 2, top - popoverHeight - 12) },
    { placement: "right" as const, rect: bounded(right + 12, top + (cutout.height - popoverHeight) / 2) },
    { placement: "left" as const, rect: bounded(left - popoverWidth - 12, top + (cutout.height - popoverHeight) / 2) },
  ];
  candidates.sort((a, b) => overlap(a.rect, cutout) - overlap(b.rect, cutout));
  return { cutout, popover: candidates[0]!.rect, placement: candidates[0]!.placement };
}
