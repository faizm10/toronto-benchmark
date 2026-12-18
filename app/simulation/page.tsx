import type { Metadata } from "next";
import { Suspense } from "react";
import { App } from "@/components/ttc/app";
import { catalog } from "@/lib/research/catalog.js";
import type { CatalogEntry } from "@/components/ttc/replay/types";

export const metadata: Metadata = { title: "Simulator · TTC Subway Benchmark" };

// The whole experience is client-rendered: it reads browser storage and the map needs the DOM.
// The list of checked-in AI runs is read here, at build time; each run loads on demand.
export default function Page() {
  return (
    <Suspense>
      <App catalog={catalog() as CatalogEntry[]} />
    </Suspense>
  );
}
