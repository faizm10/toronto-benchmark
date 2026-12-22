// Optional Google Maps Platform content for the 3D view: Photorealistic 3D Tiles (Map Tiles API)
// and the official Street View panorama (Maps JavaScript API). Both run in the browser with
// a public key restricted by HTTP referrer and API. Nothing from Google is downloaded,
// cached, stitched or turned into models here; the app only shows Google's own renderers'
// output with Google's attribution.

// Browser keys for Google Maps Platform look like AIza followed by 35 characters.
const KEY = /^AIza[0-9A-Za-z_-]{35}$/;

// The public key, or "" when it is missing, malformed, or the same value as the server-only
// Gemini key (which must never reach the browser).
export function publicMapsKey(env = process.env) {
  const key = (env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "").trim();
  if (!key) return "";
  if (!KEY.test(key)) return "";
  if (key === (env.GOOGLE_GENERATIVE_AI_API_KEY || "").trim()) return "";
  return key;
}

// Data attribution for the tiles in view, as Google asks custom renderers to show it: every
// glTF asset.copyright, split on ";", most frequent first.
export function tileCredits(tiles) {
  const seen = new Map();
  for (const tile of tiles ?? []) {
    const text = tile?.content?.gltf?.asset?.copyright;
    if (typeof text !== "string") continue;
    for (const part of text.split(";")) {
      const credit = part.trim();
      if (credit) seen.set(credit, (seen.get(credit) ?? 0) + 1);
    }
  }
  return [...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([credit]) => credit);
}

// Compass bearing in degrees from one [longitude, latitude] to another (Street View heading).
export function bearing([x1, y1], [x2, y2]) {
  const r = Math.PI / 180;
  const y = Math.sin((x2 - x1) * r) * Math.cos(y2 * r);
  const x = Math.cos(y1 * r) * Math.sin(y2 * r) - Math.sin(y1 * r) * Math.cos(y2 * r) * Math.cos((x2 - x1) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
