"use client";

import { useMap } from "../map-canvas";
import type { XY } from "@/lib/map-engine";
import type { Frame } from "./types";

// Engine 5: the 1 km blocks of 2021 Census residents more than 800 m from any station or
// project stop, exactly as the operator saw them that year. Residents, not riders or jobs.
export function DemandLayer({ frame, show }: { frame: Frame; show: boolean }) {
  const { proj } = useMap();
  const cells = frame.observation?.demandMap as [number, number, number, number][] | undefined;
  if (!show || !proj || !cells?.length) return null;
  const top = cells[0][2];
  // One kilometre on screen, from two points a kilometre apart.
  const a = proj.xy([cells[0][0], cells[0][1]] as XY),
    b = proj.xy([cells[0][0] + 1 / 80, cells[0][1]] as XY);
  const unit = Math.max(4, Math.abs(b.x - a.x));
  return (
    <svg id="demandmap" className="pointer-events-none absolute inset-0 z-[1] size-full" aria-hidden>
      {cells.map(([x, y, n], i) => {
        const p = proj.xy([x, y] as XY);
        return (
          <circle
            key={i}
            data-residents={n}
            cx={p.x}
            cy={p.y}
            r={(unit / 2) * Math.sqrt(n / top)}
            fill="var(--demand, #8b5cf6)"
            fillOpacity={0.32}
            stroke="var(--demand, #8b5cf6)"
            strokeOpacity={0.7}
            strokeWidth={1}
          />
        );
      })}
    </svg>
  );
}
