"use client";

import * as React from "react";
import { DataTable, type DataTableColumn, type DataTableHandle } from "@/components/fabricui/data-table";
import { Input } from "@/components/ui/input";
import { esc, money } from "@/lib/ttc";
import type { Frame, LogEntry } from "./types";

type Row = LogEntry & { n: number };
const request = (r: Row["request"] = {}) =>
  r.type === "fare"
    ? `Fare ${r.amount > 0 ? "+" : ""}${r.amount}¢`
    : r.type === "track"
      ? `L${r.line} · track ${r.section} · ${r.method}`
      : r.type === "borrow" || r.type === "repay"
        ? `${r.type} $${r.amount}M`
        : r.type === "addstop"
          ? `${r.id} · add ${r.stop?.name ?? "stop"} at ${r.at}`
          : r.type === "dropstop"
            ? `${r.id} · drop stop ${r.at}`
            : r.line
    ? `L${r.line} · ${r.type} ${r.amount ?? ""}${r.type === "repair" ? "M" : r.type === "service" ? " pts" : r.type === "renew" ? " trains" : ""}`
    : `${r.type ?? "invalid"}${r.id ? " · " + r.id : r.amount != null ? " · " + r.amount : ""}`;

const columns: DataTableColumn<Row>[] = [
  { key: "n", label: "#", width: "32px", sort: (r) => r.n, html: (r) => String(r.n) },
  {
    key: "status",
    label: "Status",
    width: "104px",
    sort: (r) => r.status,
    skeleton: "badge",
    html: (r) => `<span class="status ${r.status === "Rejected" ? "reject" : "ok"}">${esc(r.status)}</span>`,
  },
  { key: "request", label: "Request", width: "150px", sort: (r) => request(r.request), html: (r) => esc(request(r.request)) },
  {
    key: "reason",
    label: "Public rationale",
    html: (r) =>
      `<div class="cell-text">${esc(r.request?.reason || "No explanation supplied")}</div><small class="cell-sub">${esc(r.decision)}. ${esc(r.effect)}</small>`,
  },
  { key: "quote", label: "Quote", width: "76px", align: "end", sort: (r) => r.quote ?? -1, html: (r) => (r.quote == null ? "—" : money(r.quote)) },
  { key: "cost", label: "Applied", width: "76px", align: "end", sort: (r) => r.cost, html: (r) => money(r.cost) },
];

export function DecisionTable({ frame, label }: { frame: Frame; label: string }) {
  const rows = React.useMemo(() => frame.log.map((a, i) => ({ ...a, n: i + 1 })), [frame]);
  const table = React.useRef<DataTableHandle>(null);
  return (
    <>
      {frame.metadata?.summary && (
        <blockquote className="year-summary" data-summary>
          <b>Model&apos;s summary for {frame.year}</b>
          {frame.metadata.summary}
        </blockquote>
      )}
      <DataTable<Row>
      ref={table}
      key={frame.year + label}
      rows={rows}
      columns={columns}
      rowId={(r) => r.n}
      pageSize={12}
      search={(r, q) => JSON.stringify(r).toLowerCase().includes(q.toLowerCase())}
      empty={() => ({ title: "No new requests", sub: "Existing service continues." })}
      summary={(view) => `${view.length} requests · ${view.filter((r) => r.status === "Rejected").length} rejected`}
      toolbar={
        <div className="flex w-full items-center justify-between gap-3">
          <strong className="text-sm">
            {label} · {frame.year}
          </strong>
          <Input
            type="search"
            placeholder="Search requests"
            aria-label={"Search " + label + " requests"}
            className="h-7 max-w-48"
            onChange={(e) => table.current?.search(e.target.value)}
          />
        </div>
      }
      />
    </>
  );
}
