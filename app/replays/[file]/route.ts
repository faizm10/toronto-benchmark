import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Read-only copies of the checked-in exports in replays/, so a /research story can open its
// run in the simulator (/simulation?run=<name>&year=<n>). Only the `current` run is served: the
// simulator recomputes its comparators. Generated at build time; unknown names are 404s.
const dir = () => path.join(process.cwd(), "replays");
const ok = (f: string) => /^[a-z0-9-]+\.json$/.test(f);

export const dynamicParams = false;

export function generateStaticParams() {
  return readdirSync(dir())
    .filter(ok)
    .map((file) => ({ file }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!ok(file) || !readdirSync(dir()).includes(file)) return new Response("Not found", { status: 404 });
  const { current } = JSON.parse(readFileSync(path.join(dir(), file), "utf8"));
  return Response.json({ current }, { headers: { "cache-control": "public, max-age=3600" } });
}
