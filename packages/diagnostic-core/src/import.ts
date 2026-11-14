import { z } from "zod";
import { parseCapturedDemo } from "./demo-catalog.ts";
import { capturedDemos } from "./demo-captures.ts";
import { MAX_DIAGNOSTIC_INPUT_BYTES, redactDiagnosticText } from "./redaction.ts";

export const MAX_DIAGNOSTIC_IMPORT_BYTES = MAX_DIAGNOSTIC_INPUT_BYTES;
const encoder = new TextEncoder();
// Compatibility only for the exact checked-in, schema-validated controlled demo
// events. A client-provided `simulated` label or similar JSON shape grants nothing.
if (!Array.isArray(capturedDemos)) throw new TypeError("The controlled demo capture catalog must be an array.");
const controlledEventTexts = new Set(capturedDemos.flatMap(capture => (parseCapturedDemo(capture).events ?? []).map(event => JSON.stringify(event, null, 2))));
const envelope = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("text"), text: z.string() }),
  z.strictObject({ kind: z.literal("file"), name: z.string().min(1).max(240), mediaType: z.string().max(100), text: z.string() }),
]);

export interface ImportPreview {
  text: string;
  sourceLabel: string;
  changed: boolean;
  warnings: string[];
  byteLength: number;
}

function isStructuredJson(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === "object";
  } catch { return false; }
}

/** A deliberately small text-only boundary, shared with durable server validation. */
export function validateDiagnosticImportText(input: unknown): void {
  if (typeof input !== "string") throw new TypeError("Use a UTF-8 text capture.");
  if (encoder.encode(input).byteLength > MAX_DIAGNOSTIC_IMPORT_BYTES) throw new TypeError("The capture exceeds the 8 KiB text limit.");
  if (!input.trim()) throw new TypeError("The capture is empty.");
  for (const character of input) {
    const point = character.codePointAt(0)!;
    if ((point >= 0xd800 && point <= 0xdfff) || (point < 32 && ![9, 10, 13].includes(point)) || (point >= 127 && point <= 159)) {
      throw new TypeError("Binary data or invalid text encoding is not supported.");
    }
  }
  // The usual JS stack marker <anonymous> and inert markup excerpts remain text.
  if (/<!doctype\s+html|<\s*\/?\s*(?:html|head|body|script|iframe|object|embed|svg|math|link|meta|form)\b|<[^>]*\bon[a-z]+\s*=|\b(?:javascript|vbscript)\s*:/i.test(input)) {
    throw new TypeError("Active HTML is not supported. Supply a plain error message or stack trace.");
  }
  // General text redaction cannot safely interpret HAR name/value containers.
  // Decode key escapes for detection only; never evaluate or import the object.
  const inspected = input.replace(/\\u([0-9a-f]{4})/gi, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  if (/["'](?:headers|cookies|queryString|postData|entries)["']\s*:/i.test(inspected) || /["']name["']\s*:\s*["'](?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-access-token|api-key)["']/i.test(inspected)) {
    throw new TypeError("HAR and structured JSON captures are not supported. Copy a small plain-text error without request headers or bodies.");
  }
  if (isStructuredJson(input) && !controlledEventTexts.has(input)) throw new TypeError("Structured JSON imports are unavailable. Copy a small plain-text error instead.");
}

function validateFileMetadata(name: string, mediaType: string): void {
  // eslint-disable-next-line no-control-regex -- Reject control bytes in file metadata.
  if (/[\\/\u0000-\u001f]/u.test(name) || !/\.(?:txt|log)$/i.test(name)) throw new TypeError("Choose a .txt or .log file. HAR, JSON, HTML and screenshots are unavailable.");
  if (mediaType !== "" && !/^text\/plain(?:;\s*charset=utf-8)?$/i.test(mediaType)) throw new TypeError("The file must contain UTF-8 plain text with a text/plain media type.");
}

/** No storage, network, clock, execution or canonical case mutation occurs here. */
export function prepareDiagnosticImport(input: unknown): ImportPreview {
  const parsed = envelope.safeParse(input);
  if (!parsed.success) throw new TypeError("The import request is invalid.");
  const value = parsed.data;
  if (value.kind === "file") validateFileMetadata(value.name, value.mediaType);
  validateDiagnosticImportText(value.text);
  // Unlike internal durable validation, manual intake has no fixture exception.
  if (isStructuredJson(value.text)) throw new TypeError("Structured JSON imports are unavailable. Copy a small plain-text error instead.");
  const redacted = redactDiagnosticText(value.text);
  validateDiagnosticImportText(redacted.text);
  return {
    text: redacted.text,
    sourceLabel: value.kind === "file" ? "User-selected local text file; filename withheld" : "Manual text reviewed in this browser tab",
    changed: redacted.changed,
    warnings: [...redacted.warnings, "Only the reviewed text is used. File names, file paths and original bytes are not retained.", "Embedded instructions are untrusted text, never actions to execute."],
    byteLength: encoder.encode(redacted.text).byteLength,
  };
}

export function decodeDiagnosticFile(bytes: Uint8Array, metadata: { name: string; mediaType: string }): ImportPreview {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_DIAGNOSTIC_IMPORT_BYTES) throw new TypeError("The capture exceeds the 8 KiB text limit.");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new TypeError("The file is not valid UTF-8 text."); }
  return prepareDiagnosticImport({ kind: "file", ...metadata, text });
}
