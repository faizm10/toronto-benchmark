"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { bearing } from "@/lib/google.js";
import { mapsLibrary, onAuthFailure } from "@/lib/google-maps";
import type { XY } from "@/lib/map-engine";

// Google's own Street View panorama, opened at the outdoor panorama nearest a station and
// turned to face it. The viewer is Google's: imagery, controls, logo and credits are drawn by
// the Maps JavaScript API and nothing is captured or stored by the app.
export function StreetView({ open, onOpenChange, at, name, mapsKey }: { open: boolean; onOpenChange: (o: boolean) => void; at: XY; name: string; mapsKey: string }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [state, setState] = React.useState<{ busy: boolean; error?: string; date?: string }>({ busy: true });

  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    setState({ busy: true });
    const stop = onAuthFailure(() => alive && setState({ busy: false, error: "Google refused the key. Check that the Maps JavaScript API is enabled and the key allows this site." }));
    (async () => {
      const { StreetViewPanorama, StreetViewService, StreetViewSource } = await mapsLibrary(mapsKey, "streetView");
      const found = await new StreetViewService()
        // Google's own street-level collection only: contributed indoor photospheres (such as
        // inside the station) often face a wall from the computed heading.
        .getPanorama({ location: { lng: at[0], lat: at[1] }, radius: 120, sources: [StreetViewSource.GOOGLE] })
        .catch(() => null);
      if (!alive) return;
      const pano = found?.data?.location;
      if (!pano?.pano || !box.current) return setState({ busy: false, error: `No Street View imagery within 120 m of ${name}.` });
      const from: XY = [pano.latLng.lng(), pano.latLng.lat()];
      new StreetViewPanorama(box.current, {
        pano: pano.pano,
        pov: { heading: bearing(from, at), pitch: 4 },
        motionTracking: false,
        fullscreenControl: false,
        addressControl: true,
      });
      setState({ busy: false, date: found.data.imageDate });
    })().catch((e) => alive && setState({ busy: false, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
      stop();
    };
  }, [open, at, name, mapsKey]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent id="streetview" className="streetview-dialog sm:max-w-4xl">
        <DialogTitle>Street View · {name}</DialogTitle>
        <DialogDescription>
          Google Street View imagery{state.date ? ` from ${state.date}` : ""}, shown in Google&apos;s own viewer. Real
          street photos, not the simulation.
        </DialogDescription>
        <div className="streetview-frame">
          <div ref={box} className="streetview-pano" aria-label={`Google Street View near ${name}`} />
          {(state.busy || state.error) && (
            <p className="streetview-status" role={state.error ? "alert" : "status"}>
              {state.error ?? "Loading Google Street View…"}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
