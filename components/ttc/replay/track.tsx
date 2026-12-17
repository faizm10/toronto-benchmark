"use client";

import { useMap } from "../map-canvas";
import type { XY } from "@/lib/map-engine";
import type { Frame, Run } from "./types";

// Engine 4 slow zones, drawn station to station over the GTFS lines. Simulator output only.
export function SlowZoneLayer({ run, frame }: { run: Run; frame: Frame }) {
  const { proj } = useMap();
  const sections = run.initial?.lines?.map((l: { sections?: { name: string; keys: string[] }[] }) => l.sections ?? []);
  if (!proj || !sections || !frame.lines[0]?.track) return null;
  const xy = new Map<string, XY>(
    (frame.observation.geography as [string, number, number][][]).flatMap((line, j) =>
      line.map((g) => [j + ":" + g[0], [g[1], g[2]] as XY] as const),
    ),
  );
  return (
    <svg id="slowzones" className="pointer-events-none absolute inset-0 z-[2] size-full" aria-hidden>
      {frame.lines.flatMap((l, j) =>
        (l.track ?? []).map((t, i) => {
          if (t.condition >= 40) return null;
          const pts = sections[j][i].keys
            .map((k: string) => proj.xy(xy.get(j + ":" + k)!))
            .map((p: { x: number; y: number }) => p.x + "," + p.y)
            .join(" ");
          return (
            <polyline
              key={j + "-" + i}
              data-zone={l.line + ":" + i}
              points={pts}
              fill="none"
              stroke={t.condition < 20 ? "#e5484d" : "#f97316"}
              strokeWidth={t.condition < 20 ? 9 : 7}
              strokeOpacity={0.55}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }),
      )}
    </svg>
  );
}
