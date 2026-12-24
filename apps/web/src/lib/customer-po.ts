import type { Carton, Issuer, Shipment } from './cartons';

export type Company = Issuer & { signature?: string; stamp?: string };
export type Profile = { id: string; name: string; profile: Company };
export type Customer = { id: string; name: string; phone?: string };
export type Product = { id: string; name: string; cartons?: Carton[] };
export type Line = {
  reportId?: string;
  reports?: import('./work-reports').Reports;
  measuredGrossKg?: number;
  productId?: string;
  description: string;
  carton: Carton;
  ordered: number;
  actual: number;
  shipped: number;
  expiry?: string;
};
export type Payload = {
  customerName?: string;
  date: string;
  issuer: Company;
  shipment: Shipment & { container?: string };
  notes?: string;
  lines: Line[];
};
export type Order = {
  id?: string;
  number: string;
  invoiceNo: string;
  customerId: string;
  revision: number;
  finalized: boolean;
  payload: Payload;
  archives?: { revision: number; finalizedAt: string }[];
};
export type Summary = Omit<Order, 'payload'> & {
  customerName: string;
  date: string;
  ordered: number;
  actual: number;
  shipped: number;
};
export const docs = [
  'Invoice Real',
  'Invoice FWD',
  'Packing List',
  'Product Expired',
  'Produksi',
] as const;
export type Doc = (typeof docs)[number];
export const sum = (lines: Line[], value: (line: Line) => number) =>
  lines.reduce((s, l) => s + value(l), 0);
export const cartonPrice = (l: Line) => l.carton.packs * l.carton.price;
export const net = (l: Line) => (l.carton.grams * l.carton.packs) / 1000;
export const amount = (l: Line) => cartonPrice(l) * l.shipped;
export const totals = (lines: Line[]) => ({
  ordered: sum(lines, (l) => l.ordered),
  actual: sum(lines, (l) => l.actual),
  shipped: sum(lines, (l) => l.shipped),
  amount: sum(lines, amount),
});
