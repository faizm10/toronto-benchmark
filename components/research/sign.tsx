// Section heading styled as a Toronto station wall: a band of glazed cream tile with the name in
// capitals between two line-coloured trim stripes, after the tiled walls of the early subway
// stations. The trim colour steps through the lines section by section (research.css).
export function SignHeading({ children, as: Tag = "h2" }: { children: React.ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="rs-sign">
      <Tag>{children}</Tag>
    </div>
  );
}
