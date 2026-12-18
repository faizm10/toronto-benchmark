"use client";

import * as React from "react";

export type NavItem = { id: string; label: string };

// Sticky numbered contents for /research/methodology. The section in the reading band is marked
// with aria-current; below 1000px the list becomes a horizontal strip.
export function MethodNav({ items }: { items: NavItem[] }) {
  const [active, setActive] = React.useState(items[0]?.id);
  const list = React.useRef<HTMLOListElement>(null);
  // On narrow screens the list is a horizontal strip: keep the current section's chip in view.
  React.useEffect(() => {
    const ol = list.current;
    const a = ol?.querySelector<HTMLElement>("[aria-current]");
    if (!ol || !a || ol.scrollWidth <= ol.clientWidth) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ol.scrollTo({ left: a.offsetLeft - (ol.clientWidth - a.offsetWidth) / 2, behavior: reduce ? "auto" : "smooth" });
  }, [active]);
  React.useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [items]);
  return (
    <nav className="mt-nav" aria-label="Methodology sections">
      <ol ref={list}>
        {items.map((it, i) => (
          <li key={it.id}>
            <a href={"#" + it.id} aria-current={active === it.id ? "location" : undefined}>
              <span className="mt-nav-n">{String(i + 1).padStart(2, "0")}</span>
              {it.label}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// Copies a citation to the clipboard and says so in a live region.
export function CopyButton({ text, label = "Copy BibTeX" }: { text: string; label?: string }) {
  const [state, setState] = React.useState<"idle" | "done" | "fail">("idle");
  React.useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), 2200);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <>
      <button
        type="button"
        className="mt-copy"
        onClick={() =>
          navigator.clipboard
            .writeText(text)
            .then(() => setState("done"))
            .catch(() => setState("fail"))
        }
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
          {state === "done" ? (
            <path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M5.5 5.5V3.8c0-.7.6-1.3 1.3-1.3h5.4c.7 0 1.3.6 1.3 1.3v5.4c0 .7-.6 1.3-1.3 1.3h-1.7M3.8 5.5h5.4c.7 0 1.3.6 1.3 1.3v5.4c0 .7-.6 1.3-1.3 1.3H3.8c-.7 0-1.3-.6-1.3-1.3V6.8c0-.7.6-1.3 1.3-1.3Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
          )}
        </svg>
        {state === "done" ? "Copied" : label}
      </button>
      <span className="mt-sr" role="status" aria-live="polite">
        {state === "done" ? "Citation copied to the clipboard." : state === "fail" ? "Copy failed. Select the text and copy it instead." : ""}
      </span>
    </>
  );
}
