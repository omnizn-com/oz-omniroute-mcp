/**
 * Size cap for upstream MCP responses.
 *
 * The SDK's StreamableHTTPClientTransport reads JSON bodies with `response.json()`
 * and SSE bodies event by event, with no limit. `cappedFetch` wraps fetch so that:
 *  - a JSON (or other non-SSE) body over the limit is replaced by a JSON-RPC error
 *    for the request(s) in the POST body, so the pending call fails at once with
 *    a clear message instead of the bridge buffering an unbounded body;
 *  - an SSE body is capped per event (one MCP message), never over the stream's
 *    lifetime: the long-lived GET stream can run for hours. An oversized event is
 *    dropped; on a POST stream (the answer to one request) the bridge then sends
 *    a JSON-RPC error for that request and closes the stream, because the dropped
 *    event was most likely the answer.
 * Each SSE event is buffered until its blank-line terminator, so the SDK's parser
 * never sees a partial event.
 */
import { BRIDGE_NAME, envName } from "./brand.js";

/** JSON-RPC error code the bridge uses for an oversized upstream response. */
export const RESPONSE_TOO_LARGE_CODE = -32603;

export type FetchFn = (url: string | URL, init?: RequestInit) => Promise<Response>;

export interface CapInfo {
  url: string;
  method: string;
  kind: "json" | "sse-event";
  limit: number;
}

export function tooLargeMessage(limit: number): string {
  return (
    `${BRIDGE_NAME}: the MCP server's response was larger than the bridge's limit (${formatBytes(limit)}; ${envName("MAX_RESPONSE_BYTES")}) and was dropped. ` +
    "Narrow the request (a filter, limit, page or smaller range) or raise the limit."
  );
}

export function formatBytes(n: number): string {
  if (n >= 1_048_576) return `${+(n / 1_048_576).toFixed(1)} MiB`;
  if (n >= 1024) return `${+(n / 1024).toFixed(1)} KiB`;
  return `${n} bytes`;
}

/** JSON-RPC request ids in a POST body (single message or batch). */
export function requestIds(body: unknown): Array<string | number> {
  if (typeof body !== "string") return [];
  try {
    const j = JSON.parse(body) as unknown;
    const msgs = Array.isArray(j) ? j : [j];
    return msgs
      .filter((m): m is { id: string | number; method: string } => Boolean(m) && typeof m === "object" && typeof (m as { method?: unknown }).method === "string" && (typeof (m as { id?: unknown }).id === "string" || typeof (m as { id?: unknown }).id === "number"))
      .map((m) => m.id);
  } catch {
    return [];
  }
}

function errorMessages(ids: Array<string | number>, limit: number): unknown[] {
  return ids.map((id) => ({ jsonrpc: "2.0", id, error: { code: RESPONSE_TOO_LARGE_CODE, message: tooLargeMessage(limit) } }));
}

const enc = new TextEncoder();
const CR = 13;
const LF = 10;

/**
 * Wrap a fetch so no single upstream MCP response (non-SSE body) or SSE event is
 * read past `maxBytes`. `onCap` is told about each cut (for logging).
 */
export function cappedFetch(maxBytes: number, base: FetchFn = fetch, onCap?: (info: CapInfo) => void): FetchFn {
  return async (url, init) => {
    const res = await base(url, init);
    // Redirects and bodiless answers pass untouched (the SDK inspects redirects itself;
    // a Response with status 204/205/304 cannot be given a body).
    if (!res.body || res.status < 200 || (res.status >= 300 && res.status < 400) || res.status === 204 || res.status === 205) return res;
    const method = (init?.method ?? "GET").toUpperCase();
    const ids = method === "POST" ? requestIds(init?.body) : [];
    const info = (kind: CapInfo["kind"]): CapInfo => ({ url: String(url), method, kind, limit: maxBytes });
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    const headers = new Headers(res.headers);
    headers.delete("content-length");
    const init2 = { status: res.status, statusText: res.statusText, headers };
    if (type === "text/event-stream") return new Response(sseCapped(res.body, maxBytes, ids, () => onCap?.(info("sse-event"))), init2);
    const jsonError = res.ok && ids.length > 0 && type === "application/json";
    return new Response(bodyCapped(res, maxBytes, jsonError ? ids : [], () => onCap?.(info("json"))), init2);
  };
}

/** Whole-body cap: pass through up to maxBytes; over it, a JSON-RPC error for ids (or an erroring stream). */
function bodyCapped(res: Response, maxBytes: number, ids: Array<string | number>, onCap: () => void): ReadableStream<Uint8Array> {
  const declared = Number(res.headers.get("content-length"));
  const src = res.body!;
  const reader = src.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const fail = async (controller: ReadableStreamDefaultController<Uint8Array>) => {
    onCap();
    await reader.cancel().catch(() => undefined);
    if (ids.length) {
      const msgs = errorMessages(ids, maxBytes);
      controller.enqueue(enc.encode(JSON.stringify(msgs.length === 1 ? msgs[0] : msgs)));
      controller.close();
    } else {
      controller.error(new Error(tooLargeMessage(maxBytes)));
    }
  };
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      if (Number.isFinite(declared) && declared > maxBytes) await fail(controller);
    },
    async pull(controller) {
      // JSON is buffered until complete (≤ maxBytes), so a cut never hands the SDK half a body.
      for (;;) {
        let r: ReadableStreamReadResult<Uint8Array>;
        try {
          r = await reader.read();
        } catch (e) {
          controller.error(e);
          return;
        }
        if (r.done) {
          if (chunks.length) controller.enqueue(chunks.length === 1 ? chunks[0] : Buffer.concat(chunks));
          controller.close();
          return;
        }
        size += r.value.byteLength;
        if (size > maxBytes) {
          chunks.length = 0;
          await fail(controller);
          return;
        }
        chunks.push(r.value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason).catch(() => undefined);
    },
  });
}

/**
 * Per-event SSE cap. Bytes of the current event are held until the event ends
 * (an empty line: LF LF, CR CR or CRLF CRLF), then passed on whole.
 */
function sseCapped(src: ReadableStream<Uint8Array>, maxBytes: number, ids: Array<string | number>, onCap: () => void): ReadableStream<Uint8Array> {
  const reader = src.getReader();
  let held: Uint8Array[] = [];
  let heldSize = 0;
  let lineLen = 0;
  let lastCR = false;
  let skipping = false; // inside an oversized event: drop bytes until it ends
  let finished = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        if (finished) return;
        let r: ReadableStreamReadResult<Uint8Array>;
        try {
          r = await reader.read();
        } catch (e) {
          controller.error(e);
          return;
        }
        if (r.done) {
          // A trailing event without its blank line is incomplete; the SSE parser drops it too.
          if (!skipping && heldSize > 0) controller.enqueue(Buffer.concat(held));
          controller.close();
          return;
        }
        const chunk = r.value;
        let start = 0; // first byte of chunk not yet held/emitted
        let emitted = false;
        for (let i = 0; i < chunk.length; i++) {
          const b = chunk[i];
          let terminator = false;
          if (b === LF) {
            if (lastCR) {
              lastCR = false;
              continue; // second half of CRLF: the line already ended at CR
            }
            terminator = true;
          } else if (b === CR) {
            lastCR = true;
            terminator = true;
          } else {
            lastCR = false;
            lineLen++;
          }
          if (!skipping && heldSize + (i - start + 1) > maxBytes) {
            // This event is too big: drop what is held and skip to its end.
            onCap();
            held = [];
            heldSize = 0;
            skipping = true;
            if (ids.length) {
              // POST stream: answer the request with an error and stop reading.
              finished = true;
              const lines = errorMessages(ids, maxBytes).map((m) => `event: message\ndata: ${JSON.stringify(m)}\n\n`);
              controller.enqueue(enc.encode(lines.join("")));
              controller.close();
              await reader.cancel().catch(() => undefined);
              return;
            }
          }
          if (terminator) {
            const eventEnd = lineLen === 0;
            lineLen = 0;
            if (eventEnd) {
              if (skipping) {
                skipping = false;
              } else {
                held.push(chunk.subarray(start, i + 1));
                controller.enqueue(held.length === 1 ? held[0] : Buffer.concat(held));
                emitted = true;
              }
              held = [];
              heldSize = 0;
              start = i + 1;
              // After CR the next LF (if any) belongs to it; keep it with the next event's bytes harmlessly.
            }
          }
          if (skipping) start = i + 1;
        }
        if (!skipping && start < chunk.length) {
          const rest = chunk.subarray(start);
          held.push(rest);
          heldSize += rest.byteLength;
        }
        if (emitted) return;
      }
    },
    cancel(reason) {
      finished = true;
      return reader.cancel(reason).catch(() => undefined);
    },
  });
}
