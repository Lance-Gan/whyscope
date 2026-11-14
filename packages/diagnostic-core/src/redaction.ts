export const MAX_DIAGNOSTIC_INPUT_BYTES = 8_192;
const replacement = "[REDACTED]";
const encoder = new TextEncoder();

export interface RedactedDiagnosticText {
  text: string;
  changed: boolean;
  warnings: string[];
}

/** Local, deterministic preview only. This neither executes input nor authorizes sharing. */
export function redactDiagnosticText(input: unknown): RedactedDiagnosticText {
  if (typeof input !== "string") throw new TypeError("Diagnostic input must be text.");
  if (encoder.encode(input).byteLength > MAX_DIAGNOSTIC_INPUT_BYTES) {
    throw new TypeError("Diagnostic input exceeds the 8192-byte limit.");
  }
  let text = input.replace(/\r\n?/g, "\n")
    // Remove control/bidi characters before matching, so they cannot split secret labels.
    // eslint-disable-next-line no-control-regex -- Deliberately remove untrusted control characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F]/gu, "");
  text = text
    .replace(/-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z]+ )?PRIVATE KEY-----|$)/g, replacement)
    // Redact the entire header line rather than guessing a credential's token format.
    .replace(/\b(?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-access-token|api-key)["']?[ \t]*:[ \t]*[^\n]*(?:\n[ \t]+[^\n]*)*/gi, (header) => `${header.slice(0, header.indexOf(":"))}: ${replacement}`)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, `Bearer ${replacement}`)
    .replace(/(["']?(?:password|passwd|pwd|secret|client[_-]?secret|access[_-]?token|refresh[_-]?token|token|api[_-]?key|session[_-]?id|email)["']?\s*[:=]\s*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&<>"']+)/gi, (_match, label: string, value: string) => {
      const quote = value.startsWith('"') ? '"' : value.startsWith("'") ? "'" : "";
      return `${label}${quote}${replacement}${quote}`;
    })
    // Strip all query values and URL fragments, including unknown/custom secret keys.
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${replacement}@`)
    .replace(/([?&][^?&#=\s"'<>]*=)[^&#\s"'<>]*/g, `$1${replacement}`)
    .replace(/(https?:\/\/[^\s#<>"']*)#[^\s<>"']*/gi, `$1#${replacement}`)
    .replace(/\b[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9.-]*[A-Z0-9])?\.[A-Z]{2,63}\b/gi, replacement)
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, replacement)
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, replacement)
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16})\b/g, replacement)
    .replace(/\/(Users|home)\/[^/\s]+\//g, "/$1/[USER]/")
    .replace(/\b([A-Z]:\\Users\\)[^\\\s]+\\/gi, "$1[USER]\\");

  const warnings = ["Automatic redaction is best effort; review the preview before sharing outside this device."];
  if (encoder.encode(text).byteLength > MAX_DIAGNOSTIC_INPUT_BYTES) {
    const suffix = "\n[preview truncated]";
    const limit = MAX_DIAGNOSTIC_INPUT_BYTES - encoder.encode(suffix).byteLength;
    let bytes = 0;
    let end = 0;
    for (const character of text) {
      const size = encoder.encode(character).byteLength;
      if (bytes + size > limit) break;
      bytes += size;
      end += character.length;
    }
    text = text.slice(0, end) + suffix;
    warnings.push("Preview truncated after redaction to stay within the input boundary.");
  }
  return { text, changed: text !== input, warnings };
}
