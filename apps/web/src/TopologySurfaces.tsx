import { memo } from "react";
import type { ComponentDescriptor } from "@whyscope/diagnostic-core";
import { EVIDENCE_LAYER_LABELS, type EvidenceLayer } from "./evidence-presentation.ts";
import { project, type TopologyLayout } from "./topology-layout.ts";
import type { Point } from "./topology-routing.ts";

const xy = (point: Point) => point.x + "," + point.y;
function Block({ x, d, z, w, depth, h }: { x: number; d: number; z: number; w: number; depth: number; h: number }) {
  const corners = (level: number) => [
    project(x, d, level), project(x + w, d, level), project(x + w, d + depth, level), project(x, d + depth, level),
  ].map(xy);
  const top = corners(z + h), base = corners(z);
  return <g strokeLinejoin="round">
    <polygon className="solid-front" points={[top[0], top[1], base[1], base[0]].join(" ")} />
    <polygon className="solid-side" points={[top[1], top[2], base[2], base[1]].join(" ")} />
    <polygon className="solid-top" points={top.join(" ")} />
  </g>;
}

function Cylinder() {
  const ring = (height: number) => Array.from({ length: 33 }, (_, i) => {
    const angle = Math.PI * 2 * i / 32;
    return project(22 + 15 * Math.cos(angle), 12 + 10 * Math.sin(angle), height);
  });
  // Front half of the cylinder follows the same projected circular footprint as its lid.
  const top = ring(27), bottom = ring(5);
  return <g><polygon className="solid-front" points={[...top.slice(16), ...bottom.slice(16).reverse()].map(xy).join(" ")} />
    <polygon className="solid-top" points={top.map(xy).join(" ")} />
    {[12, 19].map(z => <polyline className="solid-line" key={z} points={ring(z).slice(16).map(xy).join(" ")} />)}</g>;
}

const ComponentGlyph = memo(function ComponentGlyph({ kind, collection }: { kind: ComponentDescriptor["kind"]; collection: boolean }) {
  let solid;
  if (collection) solid = <>{[3, 8, 13].map((z, i) => <Block key={z} x={7+i} d={3+i} z={z} w={29} depth={17} h={2} />)}</>;
  else if (kind === "browser") solid = <>
    <Block x={13} d={3} z={3} w={17} depth={9} h={2} /><Block x={19} d={7} z={5} w={5} depth={3} h={6} />
    <Block x={3} d={8} z={10} w={36} depth={3} h={22} />
    <path className="solid-screen" d="M11 -34h29v15H11z" /><path className="solid-line" d="M14 -30h9m-9 4h17" /></>;
  else if (kind === "database") solid = <Cylinder />;
  else if (kind === "endpoint") solid = <>
    <Block x={3} d={3} z={3} w={8} depth={13} h={19} /><Block x={31} d={3} z={3} w={8} depth={13} h={19} />
    <Block x={3} d={3} z={22} w={36} depth={13} h={7} /><path className="solid-line" d="M9 -27h9m13 0h4" /></>;
  else if (kind === "queue") solid = <>{[0, 1, 2].map(n => <Block key={n} x={5+n*10} d={5+n} z={3} w={7} depth={12} h={12+n*3} />)}</>;
  else if (kind === "host") solid = <><Block x={12} d={3} z={3} w={18} depth={16} h={31} /><path className="solid-line" d="M17 -29h10m-10 6h10m-10 10h3" /></>;
  else if (kind === "service") solid = <>{[3, 13].map(z => <g key={z}><Block x={5} d={4} z={z} w={31} depth={16} h={8} />
    <path className="solid-line" d={"M11 " + (-z-6) + "h9m8 0h3"} /></g>)}</>;
  else solid = <Block x={9} d={5} z={3} w={22} depth={12} h={14} />;
  return <svg className="topology-glyph" viewBox="5 0 62 51" aria-hidden="true" focusable="false"><g transform="translate(8 46)" strokeWidth="1.1">
    <g className="solid-plinth"><Block x={0} d={0} z={0} w={43} depth={22} h={3} /></g>{solid}
  </g></svg>;
});

interface Props {
  layout: TopologyLayout;
  selectedOwner?: string;
  highlightedOwners: ReadonlySet<string> | null;
  onLayer: (layer: EvidenceLayer) => void;
  onOwner: (owner: string) => void;
}
export const TopologySurfaces = memo(function TopologySurfaces({ layout, selectedOwner, highlightedOwners, onLayer, onOwner }: Props) {
  return <div className="topology-world">
    {layout.terraces.map(terrace => {
      const { width: w, height: h, caption } = terrace;
      const back = project(0, 54), dx = back.x, dy = -back.y, lip = 6;
      const rear = Math.min(h - dy, 39);
      const face = [[dx,rear],[w,rear],[w,h-dy],[w-dx,h],[0,h],[0,rear+dy]];
      return <div key={terrace.layer} className="topology-terrace" data-layer={terrace.layer}>
        <svg className="topology-platform" style={{ left: terrace.x, top: terrace.y }} width={w+2} height={h+lip+2} aria-hidden="true">
          <path className="terrace-front" d={`M0 ${h}H${w-dx}l${dx} ${-dy}v${lip}l${-dx} ${dy}H0z`} />
          <polygon className="terrace-face" points={face.map(pair => pair.join(",")).join(" ")} />
          <path className="terrace-registration" d={`M${dx+4} ${rear+3}h14M5 ${h-3}h14`} />
        </svg>
        <button type="button" className="topology-layer-button nodrag nopan" style={{ left: caption.x, top: caption.y, width: caption.width, height: caption.height }}
          onClick={() => onLayer(terrace.layer)} aria-label={"Focus " + EVIDENCE_LAYER_LABELS[terrace.layer] + " layer"}>
          <strong>{EVIDENCE_LAYER_LABELS[terrace.layer]}</strong><small>{terrace.count} {terrace.count === 1 ? "record" : "records"}</small>
        </button>
      </div>;
    })}
    {layout.landmarks.map(mark => <button type="button" key={mark.owner.key} className="topology-landmark nodrag nopan"
      data-layer={mark.owner.layer} data-owner={mark.owner.key} data-active={selectedOwner === mark.owner.key} data-related={highlightedOwners?.has(mark.owner.key)}
      style={{ left: mark.x, top: mark.y, width: mark.width, height: mark.height }} onClick={() => onOwner(mark.owner.key)}
      aria-label={"Explore " + mark.owner.label + " · " + mark.keys.length + " records · " + mark.owner.source}
      title={mark.owner.label + " · " + mark.owner.source + " · " + mark.keys.length + " records"}>
      <ComponentGlyph kind={mark.owner.kind} collection={mark.owner.category === "collection"} />
      <strong>{mark.owner.name}</strong>{mark.owner.qualifier && <small className="topology-qualifier">{mark.owner.qualifier}</small>}
      <small className="topology-landmark-count">{mark.keys.length} {mark.keys.length === 1 ? "record" : "records"}</small>
    </button>)}
  </div>;
});
