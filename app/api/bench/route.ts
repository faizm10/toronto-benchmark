// Historical review challenge: local Ollama models only.
import { models, run } from "@/lib/server/runner.js";
import { body, exclusive, json, local, runRequest } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = local(req);
  if (denied) return denied;
  try {
    return json(200, await models());
  } catch {
    return json(503, { error: "Start Ollama to run a model." });
  }
}

export async function POST(req: Request) {
  const denied = runRequest(req);
  if (denied) return denied;
  return exclusive(async () => {
    const { name, year } = await body(req);
    return run(name, year, AbortSignal.any([req.signal, AbortSignal.timeout(120000)]));
  });
}
