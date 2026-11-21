import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clipSpotlightRect, placeSpotlight, planSpotlightScroll, writeSpotlightPreference, type SpotlightGeometry, type SpotlightStatus, type SpotlightRect } from "./spotlight-state.ts";
import "./SpotlightTour.css";

export interface SpotlightStep {
  id: string; title: string; body: string; target: string; unavailable: string;
  action?: { event: "click" | "toggle"; complete?: (target: HTMLElement) => boolean };
}
export interface SpotlightTourProps { steps: SpotlightStep[]; onClose: (status: SpotlightStatus) => void }
const focusable = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

function visibleTarget(selector: string): HTMLElement | null {
  try {
    return [...document.querySelectorAll<HTMLElement>(selector)].find(target => {
      if (target.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]') || target.matches(':disabled')) return false;
      const style = getComputedStyle(target), rect = target.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0" && rect.width > 0 && rect.height > 0;
    }) ?? null;
  } catch { return null; }
}
function visibleRect(target: HTMLElement): SpotlightRect | null {
  const rect = target.getBoundingClientRect(), clips = [{ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }];
  for (let parent = target.parentElement; parent; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX), clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
    if (!clipsX && !clipsY) continue;
    const bounds = parent.getBoundingClientRect();
    clips.push({ left: clipsX ? bounds.left + parent.clientLeft : 0, top: clipsY ? bounds.top + parent.clientTop : 0,
      width: clipsX ? parent.clientWidth : window.innerWidth, height: clipsY ? parent.clientHeight : window.innerHeight });
  }
  return clipSpotlightRect({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }, clips);
}
function reserveSpace(target: HTMLElement, deltaY: number): void {
  if (Math.abs(deltaY) < 1) return;
  const desiredTop = target.getBoundingClientRect().top - deltaY;
  // Moving the page preserves the target's position inside its own scroll area.
  window.scrollBy({ top: deltaY, behavior: "instant" });
  for (let parent = target.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = parent.parentElement) {
    const remaining = target.getBoundingClientRect().top - desiredTop;
    if (Math.abs(remaining) < 1) break;
    if (/^(auto|scroll)$/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) parent.scrollBy({ top: remaining, behavior: "instant" });
  }
}
function remember(status: SpotlightStatus): void {
  try { writeSpotlightPreference(window.localStorage, status); } catch { /* Optional preference; the tour still works in memory. */ }
}

/** An optional view-only guide over real controls; it never invokes diagnostic actions. */
export function SpotlightTour({ steps, onClose }: SpotlightTourProps) {
  const [phase, setPhase] = useState<"intro" | "steps" | "finished">("intro");
  const [index, setIndex] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(() => new Set());
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  const [availability, setAvailability] = useState<"waiting" | "ready" | "missing" | "offscreen">("waiting");
  const [compact, setCompact] = useState(false), [spaceConstrained, setSpaceConstrained] = useState(false);
  const [geometry, setGeometry] = useState<SpotlightGeometry>(() => placeSpotlight(null, { width: 360, height: 260 }, { width: window.innerWidth, height: window.innerHeight }));
  const dialog = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), target = useRef<HTMLElement | null>(null);
  const measureCurrent = useRef<(() => void) | null>(null);
  const resetReservation = useRef<(() => void) | null>(null);
  const opener = useRef<Element | null>(document.activeElement), closed = useRef(false);
  const latest = useRef({ steps, onClose, phase, index });
  latest.current = { steps, onClose, phase, index };
  const maskId = useId().replaceAll(":", ""), titleId = `${maskId}-title`, descriptionId = `${maskId}-description`;
  const step = phase === "steps" ? steps[index] : undefined;
  const actionComplete = Boolean(step && (!step.action || completed.has(step.id)));
  const status: SpotlightStatus = skipped.size > 0 ? "skipped" : "completed";

  const close = (result: SpotlightStatus, restore = true) => {
    if (closed.current) return;
    closed.current = true; remember(result); latest.current.onClose(result);
    if (restore) requestAnimationFrame(() => {
      const previous = opener.current;
      if (previous instanceof HTMLElement && previous !== document.body && previous.isConnected && previous.getClientRects().length > 0 && !previous.closest('[hidden], [inert]') && !previous.matches(':disabled')) previous.focus({ preventScroll: true });
      else document.querySelector<HTMLElement>('[data-tour-launcher], .site-header a[href="#how-it-works"]')?.focus({ preventScroll: true });
    });
  };
  const closeRef = useRef(close); closeRef.current = close;

  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); closeRef.current("skipped"); } };
    const outside = (event: MouseEvent) => {
      const node = event.target;
      if (!(node instanceof Node) || dialog.current?.contains(node) || target.current?.contains(node)) return;
      closeRef.current("skipped", false);
    };
    document.addEventListener("keydown", key); document.addEventListener("click", outside, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("click", outside, true); };
  }, []);

  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, [phase, index]);
  useLayoutEffect(() => {
    let frame = 0, secondFrame = 0, actionTimer = 0, scrolled: HTMLElement | null = null, reserved: HTMLElement | null = null, actionTarget: HTMLElement | null = null, toggleActivated = false, disposed = false;
    const expected = latest.current.steps[index];
    const started = performance.now();
    const settleAction = () => {
      const current = latest.current;
      if (disposed || !actionTarget || current.phase !== "steps" || current.steps[current.index]?.id !== expected?.id || !expected?.action) return;
      try {
        if (expected.action.complete && !expected.action.complete(target.current ?? actionTarget)) return;
        setCompleted(previous => previous.has(expected.id) ? previous : new Set([...previous, expected.id]));
        setSkipped(previous => { if (!previous.has(expected.id)) return previous; const next = new Set(previous); next.delete(expected.id); return next; });
      } catch { /* A changing target is not evidence of a completed interaction. */ }
    };
    const measure = () => {
      if (disposed) return;
      const found = phase === "steps" && expected ? visibleTarget(expected.target) : null;
      target.current = found;
      if (found && scrolled !== found) {
        scrolled = found;
        found.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        resize.disconnect(); if (dialog.current) resize.observe(dialog.current); resize.observe(found);
      }
      const panel = dialog.current?.getBoundingClientRect();
      // Wait for the ready card (including its focus button) to be committed.
      // Reserve space only once; subsequent user scrolling stays under user control.
      if (found && reserved !== found && dialog.current?.dataset["targetState"] === "ready" && panel) {
        reserved = found;
        const plan = planSpotlightScroll(found.getBoundingClientRect(), panel, { width: window.innerWidth, height: window.innerHeight });
        if (plan.fits) reserveSpace(found, plan.deltaY);
      }
      const rect = found ? visibleRect(found) : null;
      if (phase === "steps") setAvailability(found ? rect ? "ready" : "offscreen" : performance.now() - started >= 1200 ? "missing" : "waiting");
      const next = placeSpotlight(rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null,
        { width: panel?.width || 360, height: panel?.height || 260 }, { width: window.innerWidth, height: window.innerHeight });
      const a = next.cutout, b = next.popover;
      setSpaceConstrained(Boolean(found && reserved === found && a && a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top));
      setGeometry(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
      if (actionTarget) settleAction();
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const action = (event: Event) => {
      if (phase !== "steps" || !expected?.action || !event.isTrusted) return;
      const currentTarget = target.current, node = event.target;
      if (!currentTarget || !(node instanceof Node) || !currentTarget.contains(node)) return;
      if (expected.action.event === "toggle" && event.type === "click") { toggleActivated = true; return; }
      if (event.type !== expected.action.event || (event.type === "toggle" && !toggleActivated)) return;
      toggleActivated = false;
      actionTarget = currentTarget;
      cancelAnimationFrame(secondFrame); window.clearTimeout(actionTimer);
      secondFrame = requestAnimationFrame(() => { secondFrame = requestAnimationFrame(settleAction); });
      actionTimer = window.setTimeout(settleAction, 180);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "inert", "open", "aria-pressed", "aria-selected", "aria-disabled", "disabled", "class", "style"] });
    const resize = new ResizeObserver(schedule); if (dialog.current) resize.observe(dialog.current);
    document.addEventListener("click", action, true); document.addEventListener("toggle", action, true);
    window.addEventListener("resize", schedule); document.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize", schedule); window.visualViewport?.addEventListener("scroll", schedule);
    const missingTimer = window.setTimeout(measure, 1250);
    measureCurrent.current = measure;
    resetReservation.current = () => { reserved = null; };
    measure();
    return () => {
      disposed = true; cancelAnimationFrame(frame); cancelAnimationFrame(secondFrame); window.clearTimeout(actionTimer); window.clearTimeout(missingTimer);
      measureCurrent.current = null;
      resetReservation.current = null;
      observer.disconnect(); resize.disconnect(); target.current = null;
      document.removeEventListener("click", action, true); document.removeEventListener("toggle", action, true);
      window.removeEventListener("resize", schedule); document.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("resize", schedule); window.visualViewport?.removeEventListener("scroll", schedule);
    };
  }, [phase, index, step?.id, step?.target]);

  // Availability, status and focus controls change the card's real height. Measure
  // that committed content before paint, not a later ResizeObserver frame that
  // could temporarily cover the very target the user has been asked to activate.
  useLayoutEffect(() => { measureCurrent.current?.(); });

  function advance(skip = false) {
    if (!step || (!skip && (!actionComplete || (!step.action && availability !== "ready")))) return;
    if (skip) setSkipped(previous => new Set([...previous, step.id]));
    if (index < steps.length - 1) { setCompact(false); setAvailability("waiting"); setIndex(index + 1); }
    else { remember(skip || skipped.size > 0 ? "skipped" : "completed"); setPhase("finished"); }
  }
  function replay() { setIndex(0); setCompact(false); setCompleted(new Set()); setSkipped(new Set()); setAvailability("waiting"); setPhase("steps"); }
  function focusTarget() {
    const element = target.current;
    resetReservation.current?.();
    element?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    const control = element?.matches(focusable) ? element : element?.querySelector<HTMLElement>(focusable);
    control?.focus({ preventScroll: true });
  }
  const cutout = geometry.cutout;
  return createPortal(<div className="spotlight-tour" data-tour-state={phase}>
    <svg className="spotlight-dimmer" aria-hidden="true" width="100%" height="100%">
      <defs><mask id={maskId}><rect width="100%" height="100%" fill="white" />{cutout && <rect data-spotlight-cutout="true" x={cutout.left} y={cutout.top} width={cutout.width} height={cutout.height} rx="8" fill="black" />}</mask></defs>
      <rect width="100%" height="100%" fill="rgba(0,0,0,0.45)" mask={`url(#${maskId})`} />
      {cutout && <rect className="spotlight-outline" x={cutout.left} y={cutout.top} width={cutout.width} height={cutout.height} rx="8" />}
    </svg>
    <section ref={dialog} className="spotlight-popover" role="dialog" aria-label="Workspace tour" aria-describedby={descriptionId} data-tour-step={step?.id ?? phase} data-action-complete={actionComplete} data-target-state={availability} data-space-constrained={spaceConstrained}
      style={{ left: geometry.popover.left, top: geometry.popover.top }}>
      <div className="spotlight-eyebrow"><span>{phase === "steps" ? `Step ${index + 1} of ${steps.length}` : "WhyScope workspace"}</span><div className="spotlight-utilities">{phase === "steps" && (spaceConstrained || compact) && <button type="button" className="spotlight-exit" onClick={() => { resetReservation.current?.(); setCompact(previous => !previous); }}>{compact ? "Show guidance" : "Compact guidance"}</button>}<button type="button" className="spotlight-exit" onClick={() => close("skipped")}>Exit tour</button></div></div>
      <h2 id={titleId} ref={heading} tabIndex={-1}>{phase === "intro" ? "Take a quick workspace tour" : phase === "finished" ? status === "completed" ? "Workspace tour complete" : "Workspace tour reviewed" : step?.title ?? "This step is unavailable"}</h2>
      <p id={descriptionId} hidden={phase === "steps" && compact}>{phase === "intro" ? "Try the real controls while keeping your investigation. The tour never answers a check, saves a case or grants permission for you." : phase === "finished" ? status === "completed" ? "You explored the workspace controls. Tour progress does not verify a diagnosis or a repair." : "Some steps were skipped. Your investigation is unchanged by the guide; replay whenever you want to try those controls." : step?.body ?? "The current page no longer contains this tour step."}</p>
      {phase === "intro" ? <div className="spotlight-actions"><button type="button" onClick={replay} disabled={steps.length === 0}>Start tour</button><button type="button" onClick={() => close("skipped")}>Skip tour</button></div>
        : phase === "finished" ? <div className="spotlight-actions"><button type="button" onClick={replay} disabled={steps.length === 0}>Replay tour</button><button type="button" onClick={() => close(status)}>Done</button></div>
          : <>
            <p className="spotlight-status" role="status">{step?.action && completed.has(step.id) ? "Interaction observed. You can continue." : availability === "waiting" ? "Waiting for this control to appear…" : availability === "missing" ? step?.unavailable ?? "This control is unavailable here. You can skip this step." : availability === "offscreen" ? "This control is outside the visible area. Focus it to bring it back, or skip this step." : spaceConstrained ? "This area and the guide do not fit together here. Compact the guidance or scroll to inspect the full capture." : step?.action ? "Use the highlighted control, then choose Next." : "Inspect the highlighted area, then choose Next."}</p>
            {(availability === "ready" || availability === "offscreen") && <button type="button" className="spotlight-focus" onClick={focusTarget}>Focus highlighted control</button>}
            <div className="spotlight-actions"><button type="button" disabled={index === 0} onClick={() => { setCompact(false); setAvailability("waiting"); setIndex(Math.max(0, index - 1)); }}>Back</button><button type="button" disabled={!actionComplete || (!step?.action && availability !== "ready")} onClick={() => advance()}>Next</button><button type="button" onClick={() => advance(true)}>Skip step</button></div>
          </>}
    </section>
  </div>, document.body);
}

export default SpotlightTour;
