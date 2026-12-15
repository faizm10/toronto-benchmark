import L from "leaflet";
import "leaflet/dist/leaflet.css";
const base = document.querySelector("#base");
const provider = document.querySelector("#provider");
export async function createMap(redraw, reset) {
  let m,
    api,
    failed = false;
  function fallback() {
    if (failed) return;
    failed = true;
    m?.remove();
    provider.textContent = "Fallback map · Setup";
    const map = L.map(base, {
      zoomControl: false,
      zoomSnap: 0,
      zoomAnimation: false,
      attributionControl: false,
      minZoom: 9,
      maxZoom: 18,
    });
    L.control.attribution({ prefix: false }).addTo(map);
    const tiles = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      },
    ).addTo(map);
    let loaded = false;
    tiles.on("tileload", () => {
      loaded = true;
    });
    tiles.on("tileerror", () => {
      if (!loaded) provider.textContent = "GTFS only · Setup";
    });
    api = {
      xy: ([x, y]) => map.latLngToContainerPoint([y, x]),
      fit: (bounds, p) =>
        map.fitBounds(
          bounds.map(([x, y]) => [y, x]),
          {
            paddingTopLeft: [p.left, p.top],
            paddingBottomRight: [p.right, p.bottom],
            animate: false,
          },
        ),
      focus: ([x, y]) => map.setView([y, x], 14, { animate: false }),
      zoom: (d) => map.setZoom(map.getZoom() + d, { animate: false }),
      size: () => map.invalidateSize(),
      level: () => map.getZoom(),
    };
    map.on("move zoom", redraw);
    queueMicrotask(reset);
  }
  {
    try {
      const lib = __PUBLIC_MAP_KEY__
        ? await import("mapbox-gl")
        : await import("maplibre-gl");
      const mb = lib.default ?? lib;
      if (__PUBLIC_MAP_KEY__) await import("mapbox-gl/dist/mapbox-gl.css");
      else await import("maplibre-gl/dist/maplibre-gl.css");
      if (mb.supported && !mb.supported()) throw Error();
      m = new mb.Map({
        container: base,
        ...(__PUBLIC_MAP_KEY__
          ? {}
          : { attributionControl: { compact: true } }),
        style: __PUBLIC_MAP_KEY__
          ? "mapbox://styles/mapbox/light-v11"
          : "https://tiles.openfreemap.org/styles/positron",
        accessToken: __PUBLIC_MAP_KEY__,
        center: [-79.4, 43.7],
        zoom: 10,
        minZoom: 8,
        maxZoom: 17,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
      m.touchZoomRotate.disableRotation();
      provider.textContent = __PUBLIC_MAP_KEY__
        ? "Mapbox"
        : "OpenFreeMap · Setup";
      let ready = false;
      m.once("load", () => {
        ready = true;
        if (!__PUBLIC_MAP_KEY__) {
          for (const layer of m.getStyle().layers) {
            if (layer.type === "fill" && layer["source-layer"] === "water")
              m.setPaintProperty(layer.id, "fill-color", "#c7d8ee");
            if (layer.type === "symbol" && layer["source-layer"] === "place")
              m.setPaintProperty(layer.id, "text-opacity", 0.48);
          }
        }
      });
      m.on("error", (e) => {
        if (!ready || [401, 403].includes(e.error?.status))
          setTimeout(fallback);
      });
      setTimeout(() => {
        if (!ready) fallback();
      }, 12000);
      api = {
        xy: (p) => m.project(p),
        fit: (b, p) =>
          m.fitBounds(b, { padding: p, duration: 0, retainPadding: false }),
        focus: (center) => m.jumpTo({ center, zoom: 13 }),
        zoom: (d) => m.setZoom(m.getZoom() + d),
        size: () => m.resize(),
        level: () => m.getZoom() + 1,
      };
      m.on("move", redraw);
    } catch {
      fallback();
    }
  }
  return {
    get current() {
      return api;
    },
  };
}
