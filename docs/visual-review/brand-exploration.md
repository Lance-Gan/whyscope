# WhyScope brand exploration — 2026-11-14

Three original constructions were drawn on a 32-unit grid. The SVG study is
[brand-directions.svg](brand-directions.svg). No stock icons, copied brand assets,
external fonts, image generation or new dependency was used.

| Direction | Reason to consider | Decision |
| --- | --- | --- |
| **Trace W** | Four deliberate segments read as W; a separated square endpoint makes the otherwise familiar letter identifiable. Works in one color without a container. | **Selected.** The aperture between path and endpoint survives a small rendering and avoids implying that every route is already connected. |
| Parallel W | Interleaved tracks create a compact double-V rhythm with a strong technical quality. | Rejected: crossing strokes become a dark knot at favicon size; less open than the selected mark. |
| Trace junction | Independent paths converge on a shared record; the investigation idea is immediate. | Rejected: reads like a generic routing icon and loses the recognizable W. |

The mark is a brand metaphor, never a diagnostic graph, status indicator or claim
of observed causal relationships. A square endpoint is used instead of a lens,
document, robot, arrowhead or surrounding badge. The tracing stroke is dark slate
`#293846`, the endpoint restrained blue `#426B91`. Monochrome keeps the exact
geometry. The favicon switches to light strokes against a dark browser theme.

## Assets and usage

- `apps/web/public/brand/whyscope-mark.svg`: 32 × 32 viewBox; prefer 24 or 32px
  in a workspace, with at least 4px external clear space. 16px is the lower bound.
- `apps/web/public/brand/whyscope-mark-mono.svg`: same geometry in a single
  `currentColor`, with dark slate as the standalone default. Inline usage may
  inherit a different color; an external image does not inherit document color.
- `apps/web/public/brand/whyscope-wordmark.svg`: 224 × 44 viewBox, custom geometric
  path lettering with no font dependency. Use approximately 154 × 30px in the
  header; retain aspect ratio. Use the mark alone below 120px available width.
- `apps/web/public/brand/favicon.svg`: transparent, 32 × 32 viewBox; 16/32px
  browser favicon with a dark-theme variant. No script, external resource or
  embedded raster image.

The home link should have one accessible name (`WhyScope home`), while the SVG
image may use `alt="WhyScope"`. Do not repeat a visible text wordmark beside this
asset. Click/touch targets belong to the surrounding link, not the SVG's visible
stroke size.

## Verification scope

XML parsing passed for all four shipped assets and the direction study; the
shipped SVGs contain no scripts, linked resources, raster images or font text.
An isolated Chromium render decoded all 20 review images and was visually
inspected: 16/20/24/32px marks, the complete wordmark at 154px, one-color rendering,
three primary near-white backgrounds, and light/dark browser favicons at 16/32px.
The square terminal and the gap remain visible at the lower size. No live server,
external network resource or account was used for the standalone brand review.
This is a visual identity check, not trademark clearance or a recognition study.
