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
  // Tilted camera with extruded basemap buildings. WebGL providers only; the Leaflet
  // fallback leaves it undefined and stays flat.
  view3d?: View3D;
};
export type View3D = {
  readonly on: boolean;
  // Enables rotate and tilt gestures and building extrusions, or restores the flat north-up map.
  set: (on: boolean) => void;
  // Tilted close-up of a place. `offset` moves it from the container centre toward the open map area.
  home: (at: XY, offset: [number, number]) => void;
  // Glides to a place at the current zoom, tilt and bearing (Follow mode's 3D camera).
  ease: (at: XY, offset: [number, number], animate: boolean) => void;
  // Google Photorealistic 3D Tiles in place of the basemap. Present only with a public
  // Google Maps key; turning the 3D view off also turns this off.
  photoreal?: Photoreal;
};
export type Photoreal = {
  readonly on: boolean;
  // `at` anchors the mesh's ground to the overlay's street level. Rejects when deck.gl or
  // WebGL2 is unavailable; later tile failures arrive through onError.
  set: (on: boolean, opts?: { at: XY; onCredits: (credits: string[]) => void; onError: (message: string) => void }) => Promise<void>;
};
export type Theme = "dark" | "light";

const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN || "";
const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "";
const styles = {
  mapbox: { dark: "mapbox://styles/mapbox/dark-v11", light: "mapbox://styles/mapbox/light-v11" },
  free: { dark: "https://tiles.openfreemap.org/styles/dark", light: "https://tiles.openfreemap.org/styles/positron" },
};
// Building heights come from the basemap tiles: OpenMapTiles `building` (render_height) on
// OpenFreeMap, the `composite` source's `building` layer (height, extrude) on Mapbox.
const BUILDINGS = "ttc-3d-buildings";
const buildingColour = { dark: "#3b4352", light: "#c8ced8" };
const TILT = 60;
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  let three = false;
  // Photorealistic mode: the deck.gl overlay and the basemap layers hidden under it.
  let photoOn = false;
  let photo: { remove: () => void } | null = null;
  const hidden = new Set<string>();

  // Google's mesh carries its own ground imagery, so the basemap's layers are hidden under
  // it (re-applied after a theme's new style loads) and restored afterwards.
  function hideBase() {
    if (!photoOn || !gl) return;
    try {
      for (const l of gl.getStyle()?.layers ?? []) {
        if (l.type === "background" || gl.getLayoutProperty(l.id, "visibility") === "none") continue;
        gl.setLayoutProperty(l.id, "visibility", "none");
        hidden.add(l.id);
      }
    } catch {}
  }
  function showBase() {
    for (const id of hidden)
      try {
        if (gl?.getLayer(id)) gl.setLayoutProperty(id, "visibility", "visible");
      } catch {}
    hidden.clear();
  }
  function photoOff() {
    photoOn = false;
    photo?.remove();
    photo = null;
    showBase();
    addBuildings();
  }

  // Extrudes the basemap's own building footprints below its labels. A style without a
  // known building layer stays flat; the tilted camera still works.
  // Before a style has loaded this finds no source (or addLayer throws) and waits for the
  // next styledata event.
  function addBuildings() {
    if (!three || !gl || photoOn) return;
    try {
      if (gl.getLayer(BUILDINGS)) return;
      const free = !!gl.getSource("openmaptiles");
      if (!free && !gl.getSource("composite")) return;
      const label = gl.getStyle()?.layers?.find((l: { type: string }) => l.type === "symbol")?.id;
      gl.addLayer(
        {
          id: BUILDINGS,
          type: "fill-extrusion",
          source: free ? "openmaptiles" : "composite",
          "source-layer": "building",
          minzoom: 13,
          ...(free ? {} : { filter: ["==", ["get", "extrude"], "true"] }),
          paint: {
            "fill-extrusion-color": buildingColour[theme],
            "fill-extrusion-height": ["coalesce", ["get", free ? "render_height" : "height"], 8],
            "fill-extrusion-base": ["coalesce", ["get", free ? "render_min_height" : "min_height"], 0],
            "fill-extrusion-opacity": 0.88,
          },
        },
        label,
      );
    } catch {}
  }

  async function fallback() {
    if (failed || destroyed) return;
    failed = true;
    clearTimeout(timer);
    try {
      photo?.remove();
      gl?.remove();
    } catch {}
    photo = null;
    photoOn = false;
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
      maxPitch: TILT,
      // Rotation and tilt stay off until the 3D view turns them on. pitchWithRotate only
      // lets right-drag tilt once dragRotate is enabled.
      dragRotate: false,
      pitchWithRotate: true,
      touchPitch: false,
    });
    gl.touchZoomRotate.disableRotation();
    gl.keyboard?.disableRotation?.();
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
    const view3d: View3D = {
      get on() {
        return three;
      },
      set(on) {
        if (!gl || on === three) return;
        three = on;
        const verb = on ? "enable" : "disable";
        gl.dragRotate?.[verb]();
        gl.touchPitch?.[verb]();
        gl.touchZoomRotate?.[on ? "enableRotation" : "disableRotation"]();
        gl.keyboard?.[on ? "enableRotation" : "disableRotation"]?.();
        if (on) addBuildings();
        else {
          if (photoOn) photoOff();
          if (gl.getLayer(BUILDINGS)) gl.removeLayer(BUILDINGS);
          gl.jumpTo({ pitch: 0, bearing: 0 });
        }
      },
      photoreal: googleKey
        ? {
            get on() {
              return photoOn;
            },
            async set(on, o) {
              if (!gl || on === photoOn) return;
              if (!on || !o || !three) return photoOff();
              photoOn = true;
              if (gl.getLayer(BUILDINGS)) gl.removeLayer(BUILDINGS);
              hideBase();
              try {
                const { addPhotoreal } = await import("./google-3d");
                const p = await addPhotoreal(gl, googleKey, o.at, o);
                // Turned off (or the 3D view closed) while deck.gl was loading.
                if (!photoOn) p.remove();
                else photo = p;
              } catch (e) {
                photoOff();
                throw e;
              }
            },
          }
        : undefined,
      // Block bodies: easeTo returns the map, which must never leak out as a React effect cleanup.
      home(center, offset) {
        gl.easeTo({ center, offset, zoom: 16, pitch: TILT, bearing: -24, duration: reduced() ? 0 : 1400 });
      },
      ease(center, offset, animate) {
        gl.easeTo({ center, offset, duration: animate && !reduced() ? 900 : 0 });
      },
    };
    api = {
      xy: (p) => gl.project(p),
      fit: (b, p) => gl.fitBounds(b, { padding: p, duration: 0, retainPadding: false }),
      // In 3D a station opens as a tilted close-up rather than the flat zoom-13 view.
      focus: (center) =>
        three
          ? gl.easeTo({ center, zoom: Math.max(15, gl.getZoom()), duration: reduced() ? 0 : 900 })
          : gl.jumpTo({ center, zoom: 13 }),
      panBy: (dx, dy, animate) => gl.panBy([dx, dy], { duration: animate ? 600 : 0 }),
      zoom: (d) => gl.setZoom(gl.getZoom() + d),
      size: () => gl.resize(),
      level: () => gl.getZoom() + 1,
      view3d,
    };
    gl.on("move", opts.onMove);
    // Style swaps keep the camera; our overlay is independent of the style. A new style drops
    // the building extrusions, so they are added again once it has loaded.
    gl.on("styledata", () => {
      opts.onMove();
      addBuildings();
      hideBase();
    });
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
      // Re-added in the new theme's colour once the new style has loaded.
      if (gl?.getLayer(BUILDINGS)) gl.removeLayer(BUILDINGS);
      gl?.setStyle((token ? styles.mapbox : styles.free)[next]);
    },
    destroy() {
      destroyed = true;
      clearTimeout(timer);
      try {
        photo?.remove();
        gl?.remove();
        leaflet?.remove();
      } catch {}
    },
  };
}
