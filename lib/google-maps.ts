// Loads Google's Maps JavaScript API once, on demand, for the official Street View panorama.
// The public key is in the script URL, as Google's loader requires; the script is never
// loaded unless the viewer opens Street View.
type W = Window & {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  google?: { maps?: any };
  __ttcMapsReady?: () => void;
  gm_authFailure?: () => void;
};

let loading: Promise<void> | null = null;
let authFailed = false;
const listeners = new Set<() => void>();

// Google calls window.gm_authFailure when it refuses the key, sometimes after loading.
export function onAuthFailure(fn: () => void) {
  listeners.add(fn);
  if (authFailed) fn();
  return () => {
    listeners.delete(fn);
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function mapsLibrary(key: string, name: string): Promise<any> {
  const w = window as W;
  if (!w.google?.maps?.importLibrary) {
    loading ??= new Promise<void>((resolve, reject) => {
      w.__ttcMapsReady = () => resolve();
      w.gm_authFailure = () => {
        authFailed = true;
        listeners.forEach((fn) => fn());
      };
      const s = document.createElement("script");
      s.src =
        "https://maps.googleapis.com/maps/api/js?key=" +
        encodeURIComponent(key) +
        "&v=weekly&loading=async&callback=__ttcMapsReady";
      s.async = true;
      s.onerror = () => {
        loading = null;
        s.remove();
        reject(Error("Google Maps did not load. Check the connection and that the key allows this site."));
      };
      document.head.appendChild(s);
    });
    await loading;
  }
  return w.google!.maps!.importLibrary(name);
}
