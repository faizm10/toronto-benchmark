// Google Photorealistic 3D Tiles drawn by deck.gl on the basemap's camera (MapboxOverlay works
// with MapLibre and Mapbox). Loaded on demand: nothing here is fetched until the viewer turns
// photorealistic mode on. Tiles are requested by the browser straight from Google with the
// public key; they are not proxied, cached or stored by the app.
import { tileCredits } from "./google.js";
import type { XY } from "./map-engine";

const ROOT = "https://tile.googleapis.com/v1/3dtiles/root.json";
// Google's mesh sits at ellipsoidal heights. Street level at Union Station (Front Street,
// about 78 m above sea level, geoid about −35 m) is roughly 43 m above the WGS84 ellipsoid.
// The mesh is lowered by that much along the local vertical so its ground meets the flat SVG
// lines and stations drawn at height 0. Elsewhere in the city the fit is approximate.
const GROUND_M = 43;
// A valid tileset with nothing in it, used after Google refuses the root request.
const EMPTY = { asset: { version: "1.0" }, geometricError: 0, root: { boundingVolume: { sphere: [0, 0, 0, 1] }, geometricError: 0 } };

export type PhotorealEvents = {
  onCredits: (credits: string[]) => void;
  onError: (message: string) => void;
};

// A plain-language reason for a failed tile request.
function reason(status: number) {
  if (status === 400 || status === 403) return "Google refused the key. Check that the Map Tiles API is enabled and the key allows this site.";
  if (status === 429) return "Google's Map Tiles quota is used up for now.";
  return `Google 3D tiles failed (HTTP ${status}).`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function addPhotoreal(gl: any, key: string, at: XY, events: PhotorealEvents) {
  const [{ MapboxOverlay }, { Tile3DLayer }, { Matrix4 }] = await Promise.all([
    import("@deck.gl/mapbox"),
    import("@deck.gl/geo-layers"),
    import("@math.gl/core"),
  ]);
  // Local "up" at the anchor in Earth-centred coordinates (geodetic normal).
  const r = Math.PI / 180;
  const [lon, lat] = [at[0] * r, at[1] * r];
  const up = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const lower = new Matrix4().translate(up.map((v) => -GROUND_M * v));
  let failed = false;
  // null until the first traversal, which always reports (and ends the loading state).
  let last: string | null = null;
  const fail = (message: string) => {
    if (failed) return;
    failed = true;
    events.onError(message);
  };
  // One request path for the root tileset and every tile: the key goes in a header, and a
  // refused request turns the mode off instead of retrying.
  const fetchTile = async (url: string, init?: RequestInit) => {
    const res = await fetch(url, { ...init, headers: { ...(init?.headers ?? {}), "X-GOOG-API-KEY": key } });
    if (res.ok) return res;
    fail(reason(res.status));
    // deck.gl does not catch a failed root tileset; hand it an empty one so it stops quietly.
    // Failed child tiles are caught by the tileset and reported through onTileError.
    if (!url.startsWith(ROOT)) return res;
    const empty = new Response(JSON.stringify(EMPTY), { headers: { "Content-Type": "application/json" } });
    // The 3D Tiles loader tells a tileset from tile content by the response URL.
    Object.defineProperty(empty, "url", { value: url });
    return empty;
  };
  const layer = new Tile3DLayer({
    id: "google-photorealistic-3d",
    data: ROOT,
    loadOptions: {
      fetch: fetchTile,
      tileset: {
        modelMatrix: lower,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onTraversalComplete: (tiles: any[]) => {
          const credits = tileCredits(tiles);
          const text = credits.join(";");
          if (text !== last) {
            last = text;
            events.onCredits(credits);
          }
          return tiles;
        },
      },
    },
    onTileError: (_tile: unknown, _url: string, message: string) => fail("Google 3D tiles failed: " + message),
  });
  // Its own canvas above the basemap and below the app's SVG overlay; the map keeps all input.
  const overlay = new MapboxOverlay({ interleaved: false, layers: [layer], onError: (e: Error) => fail("Google 3D tiles failed: " + e.message) });
  gl.addControl(overlay);
  // The overlay copies the camera on each map render; render once now so its first frame
  // already matches the map instead of deck.gl's default view.
  gl.triggerRepaint();
  return {
    remove() {
      try {
        gl.removeControl(overlay);
        overlay.finalize();
      } catch {}
    },
  };
}
