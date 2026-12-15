"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { createMap, type Projector, type Theme, type XY } from "@/lib/map-engine";

type MapState = { proj: Projector | null; tick: number };
const MapContext = React.createContext<MapState>({ proj: null, tick: 0 });
export const useMap = () => React.useContext(MapContext);

export type MapHandle = {
  fit: (points: XY[], padding: { left: number; right: number; top: number; bottom: number }) => void;
  focus: (xy: XY) => void;
  zoom: (d: number) => void;
  get proj(): Projector | null;
};

export function MapCanvas({
  theme,
  onProvider,
  onReady,
  ref,
  children,
}: {
  theme: Theme;
  onProvider: (label: string) => void;
  onReady: () => void;
  ref: React.Ref<MapHandle>;
  children: React.ReactNode;
}) {
  const base = React.useRef<HTMLDivElement>(null);
  const controller = React.useRef<Awaited<ReturnType<typeof createMap>> | null>(null);
  const [state, setState] = React.useState<MapState>({ proj: null, tick: 0 });
  const latest = React.useRef({ onProvider, onReady, theme });
  React.useEffect(() => {
    latest.current = { onProvider, onReady, theme };
  });

  React.useEffect(() => {
    let alive = true;
    let pending = false;
    // The basemap fires `move` inside its own animation frame, just before it paints.
    // Re-project the overlay in a microtask of that same task and commit it synchronously,
    // so stations and lines paint in the same frame as the tiles instead of trailing a frame
    // behind while dragging. The microtask also coalesces several moves and keeps flushSync
    // out of React lifecycles when a move is triggered from an effect (fit, focus).
    const bump = () => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (!alive) return;
        flushSync(() => setState({ proj: controller.current?.current ?? null, tick: performance.now() }));
      });
    };
    createMap(base.current!, {
      theme: latest.current.theme,
      onMove: bump,
      onProvider: (p) => latest.current.onProvider(p),
      onReady: () => {
        bump();
        latest.current.onReady();
      },
    }).then((c) => {
      if (!alive) return c.destroy();
      controller.current = c;
      bump();
    });
    const ro = new ResizeObserver(() => {
      controller.current?.current?.size();
      bump();
    });
    ro.observe(base.current!);
    return () => {
      alive = false;
      ro.disconnect();
      controller.current?.destroy();
    };
  }, []);

  React.useEffect(() => controller.current?.setTheme(theme), [theme]);

  React.useImperativeHandle(ref, () => ({
    get proj() {
      return controller.current?.current ?? null;
    },
    fit(points, padding) {
      const p = controller.current?.current;
      if (!p || !points.length) return;
      const extent = (fn: (...v: number[]) => number) =>
        [0, 1].map((i) => fn(...points.map((pt) => pt[i]))) as XY;
      p.fit([extent(Math.min), extent(Math.max)], padding);
    },
    focus: (xy) => controller.current?.current?.focus(xy),
    zoom: (d) => controller.current?.current?.zoom(d),
  }));

  return (
    <MapContext.Provider value={state}>
      <div ref={base} id="base" className="absolute inset-0" />
      {children}
    </MapContext.Provider>
  );
}
