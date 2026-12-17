"use client";

import * as React from "react";

type Item = { key: string; label: string; group: string; note?: string; node: React.ReactNode };

// Operator picker for the stories section. All panels are server-rendered; this only
// chooses which one is visible. Arrow keys move between tabs.
export function Picker({ items }: { items: Item[] }) {
  const [active, setActive] = React.useState(items[0]?.key);
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const groups = [...new Set(items.map((i) => i.group))];
  const move = (i: number) => {
    const next = (i + items.length) % items.length;
    setActive(items[next].key);
    tabs.current[next]?.focus();
  };
  return (
    <div className="rs-picker">
      <div className="rs-tabs" role="tablist" aria-label="Choose an operator">
        {groups.map((g) => (
          <div key={g} className="rs-tab-group">
            <span>{g}</span>
            <div>
              {items.map((it, i) =>
                it.group !== g ? null : (
                  <button
                    key={it.key}
                    ref={(el) => {
                      tabs.current[i] = el;
                    }}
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
                    {it.label}
                    {it.note && <small>{it.note}</small>}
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
