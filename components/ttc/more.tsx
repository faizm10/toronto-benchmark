"use client";

import * as React from "react";

// A <details> disclosure that remembers, per viewer, whether it was left open.
// Storage is a convenience only: it can be blocked or empty, so every access is guarded.
export function More({ id, summary, children }: { id: string; summary: React.ReactNode; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDetailsElement>(null);
  const key = "ttc-more:" + id;
  React.useEffect(() => {
    try {
      if (localStorage.getItem(key) === "1" && ref.current) ref.current.open = true;
    } catch {}
  }, [key]);
  return (
    <details
      ref={ref}
      className="more"
      onToggle={(e) => {
        try {
          localStorage.setItem(key, e.currentTarget.open ? "1" : "0");
        } catch {}
      }}
    >
      <summary>{summary}</summary>
      {children}
    </details>
  );
}
