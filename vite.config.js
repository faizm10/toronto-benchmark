import { localApi } from "./local-api.js";
import { defineConfig, loadEnv } from "vite";
export default defineConfig(({ mode }) => {
  const key =
    loadEnv(
      mode,
      process.cwd(),
      "MAPBOX_PUBLIC_TOKEN",
    ).MAPBOX_PUBLIC_TOKEN?.trim() || "";
  // Reject secret, temporary, malformed or pasted multi-token values before bundling.
  const valid = /^pk\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key);
  if (key && !valid)
    console.warn("Invalid public Mapbox token format. Using fallback.");
  return {
    plugins: [
      {
        name: "local-ollama",
        configureServer: localApi,
        configurePreviewServer: localApi,
      },
    ],
    define: { __PUBLIC_MAP_KEY__: JSON.stringify(valid ? key : "") },
    server: {
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/raw/**",
          "**/.venv/**",
        ],
      },
    },
  };
});
