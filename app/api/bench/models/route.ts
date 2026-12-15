// Operators for the replay: local Ollama models plus hosted models whose key is set.
import { operators } from "@/lib/server/operator.js";
import { json, local } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return local(req) ?? json(200, await operators());
}
