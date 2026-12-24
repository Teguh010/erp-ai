export type Packing = {
  date: string;
  tp: number;
  prs: number;
  tc: number;
  tk: number;
  hours: number;
  cartons: number;
  crumbs: number;
};
export type Material = { name: string; received: number; used: number };
export type Production = {
  date: string;
  activity: string;
  start: string;
  end: string;
  male: number;
  female: number;
  oil: number;
  materials: Material[];
  output: number;
  waste: number;
  notes: string;
  issues: string;
};
export type Process = 'frying' | 'processing';
export type Reports = {
  production?: { process: Process; supervisor: string; target: number; rows: Production[] };
  packing?: Packing[];
};
export type ReportLine = {
  description: string;
  grams: number;
  packs: number;
  code: string;
  expiry?: string;
  actual: number;
  ordered: number;
  process?: Process | null;
  reports?: Reports;
};
export type OrderRef = { id: string; number: string; finalized: boolean };
export type ReportOrder = OrderRef & { revision: number; lines: ReportLine[] };
export const workers = (r: Packing) => r.tp + r.prs + r.tc + r.tk;
export const kg = (line: ReportLine) => (line.grams * line.packs) / 1000;
export const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 5 });
export const pct = (crumbs: number, weight: number) =>
  weight ? ((crumbs * 100) / weight).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + '%' : '—';
export const sum = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + value(row), 0);
