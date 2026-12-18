// Basemap with a projection API for our own SVG/DOM overlay. Mapbox runs only with a
// restricted public token. MapLibre with OpenFreeMap is the default. Leaflet with
// OpenStreetMap raster tiles is the last fallback (no WebGL or failed style).
export type XY = [number, number];
export type Projector = {
  xy: (p: XY) => { x: number; y: number };
  fit: (bounds: [XY, XY], padding: { left: number; right: number; top: number; bottom: number }) => void;
  focus: (p: XY) => void;
  // Moves the view by screen pixels at the current zoom (Follow mode's camera).
  panBy: (dx: number, dy: number, animate: boolean) => void;
  zoom: (d: number) => void;
  size: () => void;
  level: () => number;
};
export type Theme = "dark" | "light";

const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
const styles = {
  mapbox: { dark: "mapbox://styles/mapbox/dark-v11", light: "mapbox://styles/mapbox/light-v11" },
  free: { dark: "https://tiles.openfreemap.org/styles/dark", light: "https://tiles.openfreemap.org/styles/positron" },
};

export async function createMap(
  base: HTMLElement,
  opts: { onMove: () => void; onReady: () => void; onProvider: (label: string) => void; theme: Theme },
) {
  let api: Projector | null = null;
  let leaflet: { remove: () => void } | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let gl: any = null;
  let failed = false;
  let destroyed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let theme = opts.theme;

  async function fallback() {
    if (failed || destroyed) return;
    failed = true;
    clearTimeout(timer);
    try {
      gl?.remove();
    } catch {}
    gl = null;
    opts.onProvider("Fallback map · Setup");
    const L = (await import("leaflet")).default;
    await import("leaflet/dist/leaflet.css");
    if (destroyed) return;
    const map = L.map(base, {
      zoomControl: false,
      zoomSnap: 0,
      zoomAnimation: false,
      attributionControl: false,
      minZoom: 9,
      maxZoom: 18,
    });
    L.control.attribution({ prefix: false }).addTo(map);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
      className: "osm-tiles",
    }).addTo(map);
    let loaded = false;
    tiles.on("tileload", () => (loaded = true));
    tiles.on("tileerror", () => {
      if (!loaded) opts.onProvider("GTFS only · Setup");
    });
    api = {
      xy: ([x, y]) => map.latLngToContainerPoint([y, x]),
      fit: (bounds, p) =>
        map.fitBounds(
          bounds.map(([x, y]) => [y, x]) as [[number, number], [number, number]],
          { paddingTopLeft: [p.left, p.top], paddingBottomRight: [p.right, p.bottom], animate: false },
        ),
      focus: ([x, y]) => map.setView([y, x], 14, { animate: false }),
      panBy: (dx, dy, animate) => map.panBy([dx, dy], { animate }),
      zoom: (d) => map.setZoom(map.getZoom() + d, { animate: false }),
      size: () => map.invalidateSize(),
      level: () => map.getZoom(),
    };
    map.on("move zoom", opts.onMove);
    leaflet = map;
    queueMicrotask(opts.onReady);
  }

  try {
    const lib = token ? await import("mapbox-gl") : await import("maplibre-gl");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mb: any = (lib as any).default ?? lib;
    if (token) await import("mapbox-gl/dist/mapbox-gl.css");
    else await import("maplibre-gl/dist/maplibre-gl.css");
    if (mb.supported && !mb.supported()) throw Error("No WebGL");
    gl = new mb.Map({
      container: base,
      ...(token ? {} : { attributionControl: { compact: true } }),
      style: (token ? styles.mapbox : styles.free)[theme],
      accessToken: token,
      center: [-79.4, 43.7],
      zoom: 10,
      minZoom: 8,
      maxZoom: 17,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
    });
    gl.touchZoomRotate.disableRotation();
    opts.onProvider(token ? "Mapbox" : "OpenFreeMap · Setup");
    let ready = false;
    gl.once("load", () => {
      ready = true;
      opts.onReady();
    });
    gl.on("error", (e: { error?: { status?: number } }) => {
      if (!ready || [401, 403].includes(e.error?.status ?? 0)) setTimeout(fallback);
    });
    timer = setTimeout(() => {
      if (!ready) fallback();
    }, 12000);
    api = {
      xy: (p) => gl.project(p),
      fit: (b, p) => gl.fitBounds(b, { padding: p, duration: 0, retainPadding: false }),
      focus: (center) => gl.jumpTo({ center, zoom: 13 }),
      panBy: (dx, dy, animate) => gl.panBy([dx, dy], { duration: animate ? 600 : 0 }),
      zoom: (d) => gl.setZoom(gl.getZoom() + d),
      size: () => gl.resize(),
      level: () => gl.getZoom() + 1,
    };
    gl.on("move", opts.onMove);
    // Style swaps keep the camera; our overlay is independent of the style.
    gl.on("styledata", opts.onMove);
  } catch {
    await fallback();
  }

  return {
    get current() {
      return api;
    },
    setTheme(next: Theme) {
      if (next === theme) return;
      theme = next;
      gl?.setStyle((token ? styles.mapbox : styles.free)[next]);
    },
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      try {
        gl?.remove();
        leaflet?.remove();
      } catch {}
    },
  };
}
