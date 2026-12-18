"use client";

import * as React from "react";
import { ProviderLogo, type Family } from "./provider-logo";

export type StoryItem = {
  key: string;
  label: string;
  group: string;
  model: string;
  effort: string | null;
  family: Family;
  meta: string;
  sim: string | null;
  node: React.ReactNode;
};

// Operator switcher for "What the operators did". All panels are server-rendered; this picks
// the visible one. A sticky bar names the current operator (with a dropdown to switch), and the
// tab strip below lists every operator. #story-<idea> scrolls to that idea's story.
export function Stories({ items }: { items: StoryItem[] }) {
  const [active, setActive] = React.useState(items[0]?.key);
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const cur = items.find((i) => i.key === active) ?? items[0];
  const groups = [...new Set(items.map((i) => i.group))];
  const move = (i: number) => {
    const next = (i + items.length) % items.length;
    setActive(items[next].key);
    tabs.current[next]?.focus();
  };
  React.useEffect(() => {
    const go = () => {
      const m = location.hash.match(/^#story-([a-z]+)$/);
      if (!m) return;
      const el = document.querySelector(`#panel-${active} [data-idea="${m[1]}"]`) ?? document.getElementById("stories");
      el?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, [active]);
  if (!cur) return null;
  return (
    <div className="rs-switch-wrap">
      <div className="rs-switch">
        <span className="rs-switch-pick">
          <ProviderLogo family={cur.family} size={26} />
          <select aria-label="Operator" value={cur.key} onChange={(e) => setActive(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {items
                  .filter((i) => i.group === g)
                  .map((i) => (
                    <option key={i.key} value={i.key}>
                      {i.model + (i.effort ? " · " + i.effort + " effort" : "")}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <svg className="rs-switch-chev" viewBox="0 0 16 16" width="14" height="14" aria-hidden>
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="rs-switch-meta">{cur.meta}</span>
        {cur.sim && (
          <a className="rs-switch-open" href={cur.sim} aria-label="Open in simulator">
            Open<span className="rs-hide-sm"> in simulator</span> <span aria-hidden>↗</span>
          </a>
        )}
      </div>
      <div className="rs-switch-tabs">
        {groups.map((g, gi) => (
          <div key={g} className="rs-switch-group">
            <span id={"tabs-g" + gi}>{g}</span>
            <div role="tablist" aria-labelledby={"tabs-g" + gi}>
              {items.map((it, i) =>
                it.group !== g ? null : (
                  <button
                    key={it.key}
                    ref={(el) => {
                      tabs.current[i] = el;
                    }}
                    type="button"
                    role="tab"
                    id={"tab-" + it.key}
                    aria-selected={active === it.key}
                    aria-controls={"panel-" + it.key}
                    tabIndex={active === it.key ? 0 : -1}
                    onClick={() => setActive(it.key)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowRight") move(i + 1);
                      if (e.key === "ArrowLeft") move(i - 1);
                    }}
                  >
                    <ProviderLogo family={it.family} size={16} title="" />
                    {it.label}
                  </button>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
      {items.map((it) => (
        <div key={it.key} role="tabpanel" id={"panel-" + it.key} aria-labelledby={"tab-" + it.key} hidden={active !== it.key}>
          {it.node}
        </div>
      ))}
    </div>
  );
}
