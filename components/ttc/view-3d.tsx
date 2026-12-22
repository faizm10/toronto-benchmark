"use client";

import { Box } from "lucide-react";
import { Button } from "@/components/ui/button";

// The 3D view's toggle, shared by the replay's results pill and the data view's map tools.
// `home` returns the camera to the tilted Union Station close-up. `photo` and `streetView`
// exist only when a public Google Maps key is configured.
export type View3DControl = {
  on: boolean;
  can: boolean;
  toggle: () => void;
  home: () => void;
  photo?: PhotoControl;
  streetView?: () => void;
  // The schematic Underground scene, opened from the 3D view (?view=underground).
  under: boolean;
  underground: (on: boolean) => void;
};
// Google Photorealistic 3D Tiles: on, still loading its first tiles, or turned off by an error.
export type PhotoControl = { on: boolean; busy: boolean; error?: string; toggle: () => void };

export function View3DButton({ view, className, id = "view3d" }: { view: View3DControl; className?: string; id?: string }) {
  const why = "3D view unavailable: it needs the WebGL map, and the fallback map is flat";
  return (
    <Button
      variant="ghost"
      size="sm"
      id={id}
      className={className}
      aria-pressed={view.on}
      disabled={!view.can}
      aria-label={view.can ? (view.on ? "Back to the flat map" : "3D view of Union Station") : why}
      title={view.can ? (view.on ? "Flat map" : "3D view · Union Station") : why}
      onClick={view.toggle}
    >
      <Box className="bench-icon" />
      <span>3D</span>
    </Button>
  );
}
