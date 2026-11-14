// Captured by npm run capture:demos from the intentionally faulty local application.
// Chromium 159.0.8154.6; all evidence is SIMULATED, redacted, and not customer telemetry.
// Re-run the controlled app/headless capture to reproduce; timestamps/IDs are actual emitted values.
export const capturedDemos: unknown = [
  {
    "scenario": "connection",
    "provenance": "simulated",
    "rawText": "SIMULATED — controlled browser network failure\nnet::ERR_CONNECTION_RESET\nGET /api/reset\nCollector received this browser event at: 2026-11-14T07:23:17.002Z\nThe resetting side is known only in this controlled lab; this code alone does not identify it in real inputs.",
    "recordedAt": "2026-11-14T07:23:17.002Z",
    "eventTime": null,
    "source": "Chromium requestfailed event from the controlled loopback TCP reset"
  },
  {
    "scenario": "javascript",
    "provenance": "simulated",
    "rawText": "SIMULATED — controlled browser runtime\nBrowser error event received at: 2026-11-14T07:23:17.045Z\nSource: http://127.0.0.1:55252/client.mjs:45:26\nTypeError: Cannot read properties of undefined (reading 'message')\n    at triggerControlledTypeError (http://127.0.0.1:55252/client.mjs:45:26)\n    at HTMLButtonElement.<anonymous> (http://127.0.0.1:55252/client.mjs:50:3)",
    "recordedAt": "2026-11-14T07:23:17.045Z",
    "eventTime": null,
    "source": "browser-error-event"
  },
  {
    "scenario": "http",
    "provenance": "simulated",
    "rawText": "SIMULATED — controlled local API response\nResponse body received at: 2026-11-14T07:23:17.111Z\nGET /api/failure\nHTTP 500 Internal Server Error\n{\n  \"provenance\": \"simulated\",\n  \"scenario\": \"http\",\n  \"error\": {\n    \"name\": \"Error\",\n    \"message\": \"Controlled demo API failure: the example operation intentionally threw.\",\n    \"stack\": \"Error: Controlled demo API failure: the example operation intentionally threw.\\n    at failControlledRequest (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:44:9)\\n    at runHttpFailure (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:63:5)\\n    at Server.<anonymous> (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:90:28)\\n    at Server.emit (node:events:514:20)\\n    at parserOnIncoming (node:_http_server:1394:12)\\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)\"\n  },\n  \"events\": [\n    {\n      \"eventId\": \"00967ccd-21dc-4205-a4f7-b163dec351d5\",\n      \"correlationId\": \"a5fc0c83-25b4-4b81-8af5-e9f411fe0cb9\",\n      \"timestamp\": \"2026-11-14T07:23:17.096Z\",\n      \"source\": \"demo-server\",\n      \"kind\": \"request-received\",\n      \"provenance\": \"simulated\",\n      \"message\": \"GET /api/failure received by the controlled demo server.\"\n    },\n    {\n      \"eventId\": \"a203660e-76b1-4826-8451-f31439c02ac5\",\n      \"correlationId\": \"a5fc0c83-25b4-4b81-8af5-e9f411fe0cb9\",\n      \"timestamp\": \"2026-11-14T07:23:17.097Z\",\n      \"source\": \"demo-server\",\n      \"kind\": \"controlled-error\",\n      \"provenance\": \"simulated\",\n      \"message\": \"The intentional demo exception was caught; the response status is HTTP 500.\",\n      \"error\": {\n        \"name\": \"Error\",\n        \"message\": \"Controlled demo API failure: the example operation intentionally threw.\",\n        \"stack\": \"Error: Controlled demo API failure: the example operation intentionally threw.\\n    at failControlledRequest (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:44:9)\\n    at runHttpFailure (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:63:5)\\n    at Server.<anonymous> (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:90:28)\\n    at Server.emit (node:events:514:20)\\n    at parserOnIncoming (node:_http_server:1394:12)\\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)\"\n      }\n    }\n  ]\n}",
    "recordedAt": "2026-11-14T07:23:17.111Z",
    "eventTime": null,
    "source": "browser-http-response",
    "events": [
      {
        "eventId": "00967ccd-21dc-4205-a4f7-b163dec351d5",
        "correlationId": "a5fc0c83-25b4-4b81-8af5-e9f411fe0cb9",
        "timestamp": "2026-11-14T07:23:17.096Z",
        "source": "demo-server",
        "kind": "request-received",
        "provenance": "simulated",
        "message": "GET /api/failure received by the controlled demo server."
      },
      {
        "eventId": "a203660e-76b1-4826-8451-f31439c02ac5",
        "correlationId": "a5fc0c83-25b4-4b81-8af5-e9f411fe0cb9",
        "timestamp": "2026-11-14T07:23:17.097Z",
        "source": "demo-server",
        "kind": "controlled-error",
        "provenance": "simulated",
        "message": "The intentional demo exception was caught; the response status is HTTP 500.",
        "error": {
          "name": "Error",
          "message": "Controlled demo API failure: the example operation intentionally threw.",
          "stack": "Error: Controlled demo API failure: the example operation intentionally threw.\n    at failControlledRequest (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:44:9)\n    at runHttpFailure (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:63:5)\n    at Server.<anonymous> (file:///Users/[USER]/Desktop/WhyScope/apps/demo-app/src/server.ts:90:28)\n    at Server.emit (node:events:514:20)\n    at parserOnIncoming (node:_http_server:1394:12)\n    at HTTPParser.parserOnHeadersComplete (node:_http_common:125:17)"
        }
      }
    ]
  }
];
