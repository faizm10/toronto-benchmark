// Small original provider badges for /research. Deliberately neutral monograms, not company
// logos: a dark disc, a coloured ring per provider family and one letter. Non-AI policies get a
// signal-and-track glyph. Nothing is hot-linked.
export type Family = "anthropic" | "openai" | "google" | "xai" | "local" | "policy";

const marks: Record<Exclude<Family, "policy">, { letter: string; ring: string; name: string }> = {
  anthropic: { letter: "A", ring: "#e0a47f", name: "Anthropic" },
  openai: { letter: "O", ring: "#7fd1ad", name: "OpenAI" },
  google: { letter: "G", ring: "#8ab4f8", name: "Google" },
  xai: { letter: "x", ring: "#d6d6d2", name: "xAI" },
  local: { letter: "L", ring: "#b8b6ae", name: "Local model" },
};
export const familyName = (f: Family) => (f === "policy" ? "Non-AI policy" : marks[f]?.name ?? "AI model");

export function ProviderLogo({ family, size = 22, title }: { family: Family; size?: number; title?: string }) {
  const label = title ?? familyName(family);
  // An empty title marks a decorative badge next to text that already names the provider.
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  if (family === "policy")
    return (
      <svg className="rs-logo" width={size} height={size} viewBox="0 0 24 24" {...a11y}>
        <circle cx="12" cy="12" r="11" fill="#2a2926" stroke="#fffdf7" strokeOpacity="0.55" strokeWidth="1.2" />
        {/* signal head over a short length of track: a rule-following, non-AI operator */}
        <rect x="9.3" y="5" width="5.4" height="9" rx="2.7" fill="#fffdf7" />
        <circle cx="12" cy="7.7" r="1.25" fill="#2a2926" />
        <circle cx="12" cy="11.3" r="1.25" fill="#ffc524" />
        <path d="M6.5 17.6h11M8.5 16v3.2M12 16v3.2M15.5 16v3.2" stroke="#fffdf7" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  const m = marks[family] ?? marks.local;
  return (
    <svg className="rs-logo" width={size} height={size} viewBox="0 0 24 24" {...a11y}>
      <circle cx="12" cy="12" r="10.8" fill="#1a1a18" stroke={m.ring} strokeWidth="1.6" />
      <text x="12" y="16.2" textAnchor="middle" fontSize="12" fontWeight="700" fill={m.ring} fontFamily="inherit">
        {m.letter}
      </text>
    </svg>
  );
}
