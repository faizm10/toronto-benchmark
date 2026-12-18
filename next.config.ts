import type { NextConfig } from "next";

// Only a restricted public Mapbox token may reach the browser. Reject secret, temporary,
// malformed or pasted multi-token values. MAPBOX_PUBLIC_TOKEN is kept for older .env files.
const key = (
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
  process.env.MAPBOX_PUBLIC_TOKEN ||
  ""
).trim();
const valid = /^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key);
if (key && !valid) console.warn("Invalid public Mapbox token format. Using fallback.");

const config: NextConfig = {
  env: { NEXT_PUBLIC_MAPBOX_TOKEN: valid ? key : "" },
  turbopack: { root: import.meta.dirname },
  // Keep project docs owned by the project: do not let `next dev` rewrite AGENTS.md.
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  outputFileTracingExcludes: { "*": ["raw/**", ".venv/**", "replays/**"] },
  // The research write-up is the home page and the simulator lives at /simulation. Keep older
  // links working: /research, and simulator deep links that used to point at / (query strings
  // are passed through to the destination).
  async redirects() {
    return [
      { source: "/research", destination: "/", permanent: false },
      { source: "/", has: [{ type: "query", key: "run" }], destination: "/simulation", permanent: false },
      { source: "/", has: [{ type: "query", key: "history" }], destination: "/simulation", permanent: false },
    ];
  },
};
export default config;
