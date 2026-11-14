import { z } from "zod";
import {
  DataSourceSchema,
  EvidenceSchema,
  ObservationSchema,
  type Evidence,
  type Observation,
} from "./model.ts";
import { redactDiagnosticText } from "./redaction.ts";

export const RecognitionContextSchema = z.strictObject({
  source: DataSourceSchema,
  caseId: ObservationSchema.shape.caseId,
  ownerId: ObservationSchema.shape.ownerId,
  observationId: ObservationSchema.shape.id,
  evidenceId: EvidenceSchema.shape.id,
  recordedAt: ObservationSchema.shape.createdAt,
});

export type RecognitionContext = z.infer<typeof RecognitionContextSchema>;
export interface SafeRecognitionAction {
  id: string;
  text: string;
  rationale: string;
  safety: "read-only-manual";
}
export interface Recognition {
  category: Observation["kind"];
  observations: Observation[];
  evidence: Evidence[];
  explanation: string;
  safeActions: SafeRecognitionAction[];
  unknowns: string[];
  redaction: { changed: boolean; warnings: string[] };
}

interface KnowledgeEntry {
  explanation: string;
  unknowns: readonly string[];
}

// These entries describe the reported signal, not an inferred failing actor.
const connectionKnowledge: Readonly<Record<string, KnowledgeEntry>> = Object.freeze({
  ERR_CONNECTION_RESET: {
    explanation: "The text reports a connection reset before completion. This code alone does not identify which endpoint or intermediary reset the connection.",
    unknowns: ["Who or what reset the connection is unknown.", "The reason for the reset is unknown."],
  },
  ERR_CONNECTION_REFUSED: {
    explanation: "The text reports a refused connection. The code alone does not establish why it was refused or which component is responsible.",
    unknowns: ["The reason for refusal is unknown.", "The responsible component is unknown."],
  },
  ERR_TIMED_OUT: {
    explanation: "The text reports that an operation exceeded its timeout. The code alone does not identify the stage or cause of the delay.",
    unknowns: ["The stage that timed out is unknown.", "The cause of the delay is unknown."],
  },
  ERR_CONNECTION_TIMED_OUT: {
    explanation: "The text reports a connection timeout. The code alone does not identify which network component or endpoint caused the delay.",
    unknowns: ["The component responsible for the delay is unknown.", "The reason for the timeout is unknown."],
  },
  ERR_NAME_NOT_RESOLVED: {
    explanation: "The text reports unsuccessful name resolution. The code alone does not establish which resolver, configuration or external condition caused it.",
    unknowns: ["The reason name resolution failed is unknown.", "The responsible resolver or component is unknown."],
  },
  ERR_CONNECTION_CLOSED: {
    explanation: "The text reports a closed connection. The code alone does not identify which side closed it or why.",
    unknowns: ["Which side closed the connection is unknown.", "The reason for closure is unknown."],
  },
  ERR_INTERNET_DISCONNECTED: {
    explanation: "The text reports that the browser considered its internet connection disconnected. This does not independently establish the state of every network path.",
    unknowns: ["The underlying network condition is unknown.", "Whether another path or service is reachable is unknown."],
  },
});

interface Signal {
  category: Exclude<Observation["kind"], "unknown">;
  code: string | null;
  httpStatus: number | null;
}

function recognizeSignals(text: string): Signal[] {
  const lines = text.split(/\r?\n/);
  const signals = new Map<string, Signal>();
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    const connection = /^(?:net::)?(ERR_[A-Z_]+)$/.exec(trimmed)
      ?? /^Failed to load resource: net::(ERR_[A-Z_]+)$/.exec(trimmed);
    const code = connection?.[1];
    if (code && Object.hasOwn(connectionKnowledge, code)) {
      signals.set(`connection:${code}`, { category: "browser-connection", code, httpStatus: null });
    }

    // Require a response-status marker, not an arbitrary number, URL, prose or quoted instruction.
    const http = /^HTTP(?:\/(?:1\.[01]|2(?:\.0)?|3(?:\.0)?))?(?:\s+status)?\s*:?\s+([45]\d{2})(?:\s+[A-Za-z][A-Za-z -]*)?$/.exec(trimmed);
    if (http?.[1]) {
      const status = Number(http[1]);
      signals.set(`http:${status}`, { category: "http", code: null, httpStatus: status });
    }

    // A message alone could be explanatory prose. Require an adjacent V8-style stack frame.
    const typeError = /^(?:Uncaught(?: \(in promise\))?\s+)?TypeError:\s+\S.*$/.test(trimmed);
    const following = lines[index + 1] ?? "";
    const stackFrame = /^\s+at\s+\S.*(?::\d+(?::\d+)?\)?|<anonymous>\)?)\s*$/.test(following);
    if (typeError && stackFrame) signals.set("javascript:TypeError", { category: "javascript", code: "TypeError", httpStatus: null });
  });
  return [...signals.values()];
}

function safeActions(category: Observation["kind"]): SafeRecognitionAction[] {
  const actions: SafeRecognitionAction[] = [{
    id: "inspect-existing-error-text",
    text: "Read the complete error or response status already visible in the existing capture.",
    rationale: "This checks the reported signal without sending another request or changing the system.",
    safety: "read-only-manual",
  }];
  if (category === "javascript") {
    actions.push({
      id: "inspect-existing-stack-frame",
      text: "Read the first application stack frame already present in the captured error.",
      rationale: "A stack location can narrow where to inspect; it does not by itself establish the cause.",
      safety: "read-only-manual",
    });
  } else {
    actions.push({
      id: "inspect-existing-context",
      text: "Read the environment and request context already shown with the existing capture.",
      rationale: "Existing context limits where the reported symptom applies; missing context should remain unknown.",
      safety: "read-only-manual",
    });
  }
  return actions;
}

function describe(signal: Signal | undefined, signals: Signal[]): KnowledgeEntry {
  if (!signal) {
    if (signals.length > 1) {
      const labels = signals.map((item) => item.code ?? `HTTP ${item.httpStatus}`).sort();
      const preview = labels.slice(0, 4).join(", ");
      const remaining = labels.length > 4 ? ` and ${labels.length - 4} more` : "";
      return {
        explanation: `The text contains multiple diagnostic signals (${preview}${remaining}). Their relationship is unknown, so the classification is ambiguous.`,
        unknowns: ["Which signal describes the selected failure is unknown.", "Whether these signals share an event or cause is unknown."],
      };
    }
    return {
      explanation: "The text does not match a supported diagnostic signature with enough context. Its failure category remains unknown.",
      unknowns: ["The failure category is unknown.", "The failure's cause is unknown."],
    };
  }
  if (signal.category === "browser-connection" && signal.code) return connectionKnowledge[signal.code]!;
  if (signal.category === "javascript") {
    return {
      explanation: "The text reports a JavaScript TypeError with a stack frame. It indicates an operation encountered an incompatible value; the stack alone does not establish the cause or a fix.",
      unknowns: ["The actual runtime value and why it reached this operation are unknown.", "The correctness of a proposed fix is unverified."],
    };
  }
  const serverError = signal.httpStatus !== null && signal.httpStatus >= 500;
  return {
    explanation: `The text reports an HTTP ${signal.httpStatus} response in the ${serverError ? "server" : "client"} error class. The status alone does not identify the failing component or root cause.`,
    unknowns: ["The response's underlying cause is unknown.", "Whether application code, configuration or another component is responsible is unknown."],
  };
}

/** Pure recognition of redacted, untrusted text; never executes text or contacts a system. */
export function classify(input: unknown, context: RecognitionContext): Recognition {
  if (typeof input !== "string") throw new TypeError("Diagnostic input must be text.");
  const parsed = RecognitionContextSchema.parse(context);
  const source = parsed.source;
  if (source.caseId !== parsed.caseId || source.ownerId !== parsed.ownerId) throw new TypeError("Recognition source must belong to the specified case and owner.");
  if (new Set([parsed.caseId, source.id, parsed.observationId, parsed.evidenceId]).size !== 4) throw new TypeError("Recognition requires distinct case, source, observation and evidence identities.");
  if (source.revokedAt !== null) throw new TypeError("Recognition cannot use a revoked source.");
  if (source.origin === "model" || source.kind === "model") throw new TypeError("Model output is not a diagnostic capture source.");
  if ((source.origin === "fixture" || source.kind === "fixture") && source.epistemicState !== "simulated") throw new TypeError("Fixture sources must remain explicitly simulated.");
  const redacted = redactDiagnosticText(input);
  const truncated = redacted.warnings.some((warning) => /truncated/i.test(warning));
  const signals = recognizeSignals(redacted.text);
  const signal = !truncated && signals.length === 1 ? signals[0] : undefined;
  const category = signal?.category ?? "unknown";
  const knowledge = truncated ? {
    explanation: "The redacted preview was truncated to stay within the input limit. The complete diagnostic signature cannot be established from this preview.",
    unknowns: ["Additional diagnostic signals may be missing from the truncated preview.", "The failure category and cause remain unknown."],
  } : describe(signal, signals);
  const epistemicState = source.epistemicState === "simulated" ? "simulated" : "derived";
  const common = {
    caseId: parsed.caseId,
    ownerId: parsed.ownerId,
    origin: "rule" as const,
    createdAt: parsed.recordedAt,
    occurredAt: null,
    epistemicState,
    redacted: true,
    sourceIds: [source.id],
  };
  const evidence = EvidenceSchema.parse({
    ...common,
    id: parsed.evidenceId,
    kind: category === "javascript" ? "stack" : category === "http" ? "http" : "text",
    content: redacted.text,
    scope: "Only the supplied diagnostic text; no live system was accessed",
    collectedAt: parsed.recordedAt,
    qualityFlags: ["redacted", ...(truncated ? ["partial"] : []), ...(epistemicState === "simulated" ? ["synthetic"] : source.kind === "user-report" ? ["user-reported"] : [])],
    derivedFrom: [],
    traceId: null,
  });
  const summary = category === "unknown" ? "Unclassified diagnostic text" : `Reported ${signal?.code ?? `HTTP ${signal?.httpStatus}`} signature`;
  const observation = ObservationSchema.parse({
    ...common,
    id: parsed.observationId,
    kind: category,
    summary,
    details: knowledge.explanation,
    precision: "inferred",
    code: signal?.code ?? null,
    httpStatus: signal?.httpStatus ?? null,
    evidenceIds: [evidence.id],
  });
  return {
    category,
    observations: [observation],
    evidence: [evidence],
    explanation: knowledge.explanation,
    safeActions: safeActions(category),
    unknowns: [...knowledge.unknowns],
    redaction: { changed: redacted.changed, warnings: [...redacted.warnings] },
  };
}
