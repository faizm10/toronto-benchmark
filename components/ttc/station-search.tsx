"use client";

import * as React from "react";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { LineBadge } from "./line-badge";
import { ontarioLine } from "@/lib/engine/ontario.js";
import { stationKeys, stationName, type Network } from "@/lib/ttc";

// cmdk assigns the input its own id, so tests target #station-search input.
// Type-ahead station finder (⌘K / Ctrl+K focuses it). Enter picks the highlighted match.
export function StationSearch({ net, onPick }: { net: Network; onPick: (k: string) => void }) {
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const keys = React.useMemo(() => stationKeys(net), [net]);
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !document.querySelector("[role=dialog]")) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const pick = (k: string) => {
    setQuery("");
    setOpen(false);
    input.current?.blur();
    onPick(k);
  };
  return (
    <Command id="station-search" className="station-search relative overflow-visible bg-transparent" label="Station search" loop>
      <CommandInput
        ref={input}
        value={query}
        placeholder="Search stations  ⌘K"
        onValueChange={(v) => {
          setQuery(v);
          setOpen(!!v);
        }}
        onFocus={() => query && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => e.key === "Escape" && (setQuery(""), setOpen(false))}
      />
      <CommandList hidden={!open} className="glass absolute top-full right-0 left-0 z-50 mt-1 max-h-72 rounded-xl p-1">
        <CommandEmpty>No station matches.</CommandEmpty>
        <CommandGroup heading="TTC stations · GTFS">
          {keys.map((k) => (
            <CommandItem key={k} value={stationName(net, k) + " " + k} onSelect={() => pick(k)}>
              <span className="flex-1">{stationName(net, k)}</span>
              {[1, 2]
                .filter((n) => net[n].stations[k])
                .map((n) => (
                  <LineBadge key={n} n={n} />
                ))}
              {ontarioLine.stations.some((s) => s.ttc === k) && <span className="ol-chip">OL</span>}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
