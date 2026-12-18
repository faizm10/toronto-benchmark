"use client";

import * as React from "react";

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
