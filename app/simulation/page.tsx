import type { Metadata } from "next";
import { Suspense } from "react";
import { App } from "@/components/ttc/app";

export const metadata: Metadata = { title: "Simulator · TTC Subway Benchmark" };

// The whole experience is client-rendered: it reads browser storage and the map needs the DOM.
export default function Page() {
  return (
    <Suspense>
      <App />
    </Suspense>
  );
}
