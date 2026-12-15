// One annual decision from the selected operator. Failures stop the run: no fallback.
import { operate } from "@/lib/server/operator.js";
import { body, exclusive, runRequest } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const denied = runRequest(req);
  if (denied) return denied;
  return exclusive(async () => {
    const { id, observation } = await body(req);
    return operate(id, observation, AbortSignal.any([req.signal, AbortSignal.timeout(150000)]));
  });
}
