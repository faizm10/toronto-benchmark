export function LineBadge({ n }: { n: number }) {
  return (
    <b className={"badge " + (n === 1 ? "one" : "two")} aria-label={"Line " + n}>
      {n}
    </b>
  );
}
