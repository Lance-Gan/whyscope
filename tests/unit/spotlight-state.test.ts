import assert from "node:assert/strict";
import { test } from "node:test";
import { clipSpotlightRect, placeSpotlight, planSpotlightScroll, readSpotlightPreference, SPOTLIGHT_STORAGE_KEY, writeSpotlightPreference, type SpotlightGeometry, type SpotlightStorage } from "../../apps/web/src/spotlight-state.ts";

class MemoryStorage implements SpotlightStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

test("tour preferences persist only a strict version and completed/skipped status", () => {
  const storage = new MemoryStorage();
  for (const status of ["completed", "skipped"] as const) {
    assert.equal(writeSpotlightPreference(storage, status), true);
    assert.deepEqual(readSpotlightPreference(storage), { version: 1, status });
    assert.deepEqual([...storage.values.keys()], [SPOTLIGHT_STORAGE_KEY]);
    assert.equal(storage.getItem(SPOTLIGHT_STORAGE_KEY), JSON.stringify({ version: 1, status }));
  }
});

test("corrupt, legacy, extra private fields and coerced statuses never become a valid preference", () => {
  const storage = new MemoryStorage();
  for (const value of [null, [], "completed", { version: 2, status: "completed" }, { version: 1, status: ["completed"] },
    { version: 1, status: "active" }, { version: 1, status: "skipped", caseId: "private-case" }, { status: "completed" }]) {
    storage.setItem(SPOTLIGHT_STORAGE_KEY, JSON.stringify(value));
    assert.equal(readSpotlightPreference(storage), null);
  }
  for (const text of ["{", "x".repeat(129)]) { storage.setItem(SPOTLIGHT_STORAGE_KEY, text); assert.equal(readSpotlightPreference(storage), null); }
});

test("unavailable or denied storage does not prevent an in-memory tour", () => {
  const denied: SpotlightStorage = { getItem() { throw new Error("Authored storage denial"); }, setItem() { throw new Error("Authored storage denial"); } };
  for (const storage of [undefined, null, denied]) {
    assert.equal(readSpotlightPreference(storage), null);
    assert.equal(writeSpotlightPreference(storage, "completed"), false);
  }
  assert.equal(writeSpotlightPreference(new MemoryStorage(), "active" as "completed"), false);
});

function inside(geometry: SpotlightGeometry, width: number, height: number): void {
  for (const rect of [geometry.popover, ...(geometry.cutout ? [geometry.cutout] : [])]) {
    assert.ok(rect.left >= 0 && rect.top >= 0);
    assert.ok(rect.width > 0 && rect.height > 0);
    assert.ok(rect.left + rect.width <= width && rect.top + rect.height <= height);
  }
}
function overlaps(geometry: SpotlightGeometry): boolean {
  const a = geometry.cutout, b = geometry.popover;
  return Boolean(a && a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top);
}

test("desktop placement keeps the highlighted button bright and places the card without covering it", () => {
  const result = placeSpotlight({ left: 500, top: 300, width: 180, height: 44 }, { width: 360, height: 260 }, { width: 1440, height: 900 });
  assert.deepEqual(result.cutout, { left: 495, top: 295, width: 190, height: 54 });
  assert.equal(overlaps(result), false);
  inside(result, 1440, 900);
});

test("390px placement chooses space above a low target and never overflows the viewport", () => {
  const result = placeSpotlight({ left: 24, top: 650, width: 180, height: 44 }, { width: 360, height: 300 }, { width: 390, height: 844 });
  assert.equal(result.placement, "above");
  assert.equal(overlaps(result), false);
  inside(result, 390, 844);
});

test("an offscreen or invalid target produces no false highlighted area", () => {
  for (const target of [null, { left: 0, top: 1000, width: 180, height: 44 }, { left: -1000, top: 0, width: 30, height: 44 },
    { left: 2, top: 3, width: 0, height: 20 }, { left: Number.NaN, top: 1, width: 30, height: 40 }]) {
    const result = placeSpotlight(target, { width: 360, height: 260 }, { width: 390, height: 844 });
    assert.equal(result.cutout, null); assert.equal(result.placement, "center"); inside(result, 390, 844);
  }
});

test("partially clipped large targets and short viewports stay bounded without fabricating extra space", () => {
  const result = placeSpotlight({ left: -40, top: -100, width: 600, height: 700 }, { width: 360, height: 320 }, { width: 320, height: 220 });
  assert.deepEqual(result.cutout, { left: 0, top: 0, width: 320, height: 220 });
  assert.equal(result.popover.height, 196);
  inside(result, 320, 220);
  assert.equal(overlaps(result), true, "An oversized real target cannot falsely promise non-overlap");
});

test("geometry remains finite and in bounds across viewport edges and resize sizes", () => {
  for (const width of [240, 390, 768, 1440]) for (const height of [220, 640, 900]) {
    for (const left of [-30, 0, width / 2, width - 10]) for (const top of [-20, 0, height / 2, height - 10]) {
      inside(placeSpotlight({ left, top, width: 80, height: 44 }, { width: 360, height: 280 }, { width, height }), width, height);
    }
  }
});

test("scroll-container clipping never highlights the hidden portion of a timeline target", () => {
  const target = { left: 120, top: 200, width: 180, height: 44 };
  const viewport = { left: 0, top: 0, width: 390, height: 844 };
  assert.deepEqual(clipSpotlightRect(target, [viewport, { left: 100, top: 220, width: 200, height: 120 }]), { left: 120, top: 220, width: 180, height: 24 });
  assert.equal(clipSpotlightRect(target, [viewport, { left: 100, top: 260, width: 200, height: 120 }]), null);
  assert.equal(clipSpotlightRect(target, [{ left: 0, top: 0, width: 0, height: 100 }]), null);
});

test("a readable mobile capture and guide get separate space by the smallest initial scroll", () => {
  const target = { left: 30, top: 200, width: 330, height: 450 }, card = { width: 360, height: 340 }, viewport = { width: 390, height: 844 };
  assert.equal(overlaps(placeSpotlight(target, card, viewport)), true);
  const plan = planSpotlightScroll(target, card, viewport);
  assert.deepEqual(plan, { deltaY: -169, fits: true });
  const arranged = placeSpotlight({ ...target, top: target.top - plan.deltaY }, card, viewport);
  assert.equal(overlaps(arranged), false); inside(arranged, 390, 844);
  assert.deepEqual(planSpotlightScroll({ ...target, top: target.top - plan.deltaY }, card, viewport), { deltaY: 0, fits: true });
});

test("oversized capture planning reports a real limit instead of pretending an unclipped view fits", () => {
  const target = { left: 20, top: 100, width: 350, height: 600 }, viewport = { width: 390, height: 844 };
  assert.deepEqual(planSpotlightScroll(target, { width: 360, height: 340 }, viewport), { deltaY: 0, fits: false });
  const compact = planSpotlightScroll(target, { width: 360, height: 180 }, viewport);
  assert.equal(compact.fits, true);
  assert.equal(overlaps(placeSpotlight({ ...target, top: target.top - compact.deltaY }, { width: 360, height: 180 }, viewport)), false);
});
