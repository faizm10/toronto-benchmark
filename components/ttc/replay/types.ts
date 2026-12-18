// Loose views of simulator output (lib/engine/simulator.js). The engine stays JavaScript.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Project = {
  id: string;
  name: string;
  stage: string;
  kind?: string;
  km?: number;
  reason?: string;
  error?: string;
  expected: number;
  completed: number;
  path: { name: string; xy: [number, number]; anchor: boolean; ref?: string; from?: number }[];
  // Engine 5: census catchment per added stop (1 = a typical existing station).
  catchments?: number[];
  census?: boolean;
  skipped?: number[];
  service: number;
  quote?: { build: number; trains: number; annual: number; duration: number; nominal: number };
  paid: number;
  fleetPaid: number;
  operating: number;
  backlog: number;
  progress: number;
  committed?: number;
  opened?: number;
  firstService?: number;
  fleet: number;
  pending: number;
  demand?: number;
};
export type LogEntry = {
  request: any;
  quote: number | null;
  status: string;
  cost: number;
  decision: string;
  effect: string;
  account?: string;
};
export type LineFrame = {
  line: 1 | 2 | 4;
  riders: number;
  boardings: number;
  service: number;
  pressure: number;
  deliveredTrips: number;
  planned: number;
  event: string | null;
  delivered: number;
  incidentMinutes: number;
  reliability: number;
  backlog: number;
  relief?: number;
  // Engine 4
  track?: Track[];
  share?: number;
  market?: number;
  time?: number;
  closures?: number;
  closureLoss?: number;
};
export type Track = { name: string; condition: number; status: string };
export type Ontario = { status: string; opened: number | null; relief: number };
export type Frame = {
  year: number;
  observation: any & { ontario?: Ontario; funds: number; capitalAvailable: number };
  log: LogEntry[];
  lines: LineFrame[];
  projects: Project[];
  events: { id: string; type: string; cost: number; year: number; reason: string }[];
  metrics: Record<string, number>;
  scores: Record<string, number>;
  cash: number;
  expired: number;
  transfer: number;
  capital: number;
  metadata: any;
  // Engine 4
  fare?: number;
  revenue?: number;
  debt?: number;
  penalties?: Record<string, number>;
};
// One checked-in AI run in replays/ (lib/research/catalog.js), for the model gallery.
export type CatalogEntry = {
  file: string;
  model: string;
  effort: string | null;
  runner: string;
  family: string;
  version: string;
  current: boolean;
  seed: number;
  years: number;
  created: string | null;
  score: number;
  adjusted: boolean;
  built: number;
  rejected: number;
};
export type ModelIdentity = { provider?: string; name: string; id?: string; digest?: string | null; cli?: string; effort?: string };
export type Run = {
  version: string;
  config: Record<string, number> & { seed: number; years: number };
  agent: string;
  frames: Frame[];
  model?: ModelIdentity;
  system?: string;
  promptDigest?: string;
  created?: string;
  initial?: any;
};
