"use client";

import * as React from "react";

export type RailItem = { id: string; label: string; children?: { href: string; label: string; n: number }[] };

// Sticky left progress rail for /research (desktop only; research.css hides it below 1100px,
// where the chip table of contents takes over). The yellow line is the route, sections are
// stations, and the section crossing 40% of the viewport is the current one.
export function Rail({ items }: { items: RailItem[] }) {
  const [active, setActive] = React.useState<string | null>(null);
  React.useEffect(() => {
    const targets = items.map((i) => document.getElementById(i.id)).filter((x): x is HTMLElement => !!x);
    if (!targets.length || typeof IntersectionObserver === "undefined") return;
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        // The last section (in page order) that crosses the reading line wins.
        const hit = items.filter((i) => seen.get(i.id)).at(-1);
        if (hit) setActive(hit.id);
      },
      { rootMargin: "-38% 0px -58% 0px" },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [items]);
  return (
    <nav className="rs-rail" aria-label="Sections">
      <ol>
        {items.map((it) => (
          <li key={it.id} data-active={active === it.id || undefined}>
            <a href={"#" + it.id} aria-current={active === it.id ? "location" : undefined}>
              {it.label}
            </a>
            {it.children && (
              <ol className="rs-rail-sub">
                {it.children.map((c) => (
                  <li key={c.href}>
                    <a href={c.href}>
                      <i data-n={c.n} aria-hidden>
                        {c.n}
                      </i>
                      {c.label}
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </li>
        ))}
      </ol>
      <div className="rs-rail-cta">
        <a href="/" className="rs-pill cream">
          Open simulator
        </a>
        <a href="/research/methodology" className="rs-pill outline">
          Methodology
        </a>
      </div>
    </nav>
  );
}

// Fades sections up 6px as they enter the viewport. Content is visible without JS and with
// reduced motion; only elements still below the fold when this runs are held back.
export function Reveal() {
  React.useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") return;
    const els = [...document.querySelectorAll<HTMLElement>(".rs-reveal")].filter((el) => el.getBoundingClientRect().top > innerHeight);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.setAttribute("data-in", "");
            io.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    els.forEach((el) => {
      el.setAttribute("data-wait", "");
      io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return null;
}
