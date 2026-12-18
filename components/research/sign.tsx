// Section heading styled as a bolted transit sign: black slab, hairline across the top,
// four corner screws and a yellow arrow disc. Pure markup and CSS (research.css).
export function SignHeading({ children, as: Tag = "h2" }: { children: React.ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="rs-sign">
      <i className="rs-screw" data-at="tl" aria-hidden />
      <i className="rs-screw" data-at="tr" aria-hidden />
      <i className="rs-screw" data-at="bl" aria-hidden />
      <i className="rs-screw" data-at="br" aria-hidden />
      <span className="rs-sign-arrow" aria-hidden>
        <svg viewBox="0 0 16 16" width="16" height="16">
          <path d="M8 2.5v10M3.5 8.2 8 12.7l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <Tag>{children}</Tag>
    </div>
  );
}
