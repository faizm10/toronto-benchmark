// Loopback-only guard for inference routes. `npm run dev` / `npm start` also bind to
// 127.0.0.1, so other machines cannot connect. These checks stop DNS rebinding and
// cross-site requests from a browser on this machine.
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

export const json = (status: number, data: unknown) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export function local(req: Request): Response | null {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  const forwarded = req.headers.get("x-forwarded-for");
  if (
    !HOST.test(host) ||
    (origin && origin !== "http://" + host) ||
    (forwarded && !forwarded.split(",").every((a) => LOOPBACK.has(a.trim())))
  )
    return json(403, { error: "Local only" });
  return null;
}

export function runRequest(req: Request): Response | null {
  return (
    local(req) ??
    (req.headers.get("content-type") !== "application/json" ||
    req.headers.get("x-ttc-run") !== "1"
      ? json(400, { error: "Invalid request" })
      : null)
  );
}

export async function body(req: Request) {
  const text = await req.text();
  if (text.length > 60000) throw Error("Request too long");
  return JSON.parse(text);
}

// One active inference run per server process.
let busy = false;
export async function exclusive<T>(fn: () => Promise<T>): Promise<Response> {
  if (busy) return json(409, { error: "Another run is active." });
  busy = true;
  try {
    return json(200, await fn());
  } catch (e) {
    return json(422, { error: e instanceof Error ? e.message : "Run failed" });
  } finally {
    busy = false;
  }
}
