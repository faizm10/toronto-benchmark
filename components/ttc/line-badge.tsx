export function LineBadge({ n }: { n: number }) {
  return (
    <b className={"badge " + ({ 1: "one", 2: "two", 4: "four" }[n] ?? "two")} aria-label={"Line " + n}>
      {n}
    </b>
  );
}
