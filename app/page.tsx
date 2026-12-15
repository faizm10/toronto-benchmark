import { Suspense } from "react";
import { App } from "@/components/ttc/app";

// The whole experience is client-rendered: it reads browser storage and the map needs the DOM.
export default function Page() {
  return (
    <Suspense>
      <App />
    </Suspense>
  );
}
