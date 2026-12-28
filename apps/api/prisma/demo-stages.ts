import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  calculate,
  type Day,
  type Flow,
  type Charge,
} from '../src/modules/production/stage-cost';

const date = (day: number) => '2026-12-' + String(day).padStart(2, '0');
type Input = [string, string, number, number, string];
function session(
  d: number,
  activity: string,
  output: number,
  loss: number,
  used: number,
  rows: Input[],
): Day {
  const costs: Charge[] = rows.map(([name, unit, qty, price, group]) => ({
    name,
    unit,
    qty,
    price,
    group,
    date: date(d),
    source: 'Simulasi',
  }));
  return { date: date(d), activity, output, loss, used, costs };
}
export function demoFlow(): Flow {
  const raw = (d: number, kg: number, waste: number) =>
    session(d, 'Produksi kerupuk mentah', kg, waste, 0, [
      ['Tepung Terigu', 'kg', kg, 12000, 'material'],
      ['Bumbu', 'kg', kg / 10, 20000, 'material'],
      ['Tenaga produksi', 'kg', kg, 1000, 'labor'],
    ]);
  const fry = (d: number, output: number, oil: number, people: number) =>
    session(d, 'Goreng kerupuk tempe', output, 0, 200, [
      ['Minyak Goreng', 'Liter', oil, 20000, 'material'],
      ['Tenaga Laki', 'orang', people, 90000, 'labor'],
    ]);
  const pack = (d: number) =>
    session(d, 'Packing kerupuk tempe', 1000, 0, 190, [
      ['Plastik', 'pcs', 1000, 300, 'packaging'],
      ['Kardus', 'karton', 50, 6000, 'packaging'],
      ['Tenaga Packing', 'pack', 1000, 300, 'labor'],
    ]);
  return {
    cartonSize: 20,
    stages: [
      {
        name: 'Kerupuk Mentah',
        unit: 'kg',
        days: [raw(1, 200, 4), raw(2, 250, 6)],
      },
      {
        name: 'Penggorengan',
        unit: 'kg',
        days: [fry(10, 180, 20, 2), fry(11, 200, 30, 3)],
      },
      { name: 'Packing', unit: 'pack', days: [pack(15), pack(16)] },
    ],
    fees: ['Admin', 'Devaluasi', 'EMKL'].map((name, i) => ({
      name,
      unit: 'pack',
      qty: 2000,
      price: i ? 500 : 1000,
      date: date(16),
      source: 'Simulasi',
      group: 'other',
    })),
  };
}
export async function seedStages(db: Prisma.TransactionClient) {
  const number = 'DEMO-TAHAP',
    invoiceNo = 'DEMO-TAHAP/2026';
  if (await db.customerPO.findUnique({ where: { number } }))
    return 'PO sudah ada, dilewati';
  const flow = demoFlow();
  const { costs, packs } = calculate(flow);
  const customerName = 'Customer Latihan HPP Bertahap';
  const customer = await db.customer.create({ data: { name: customerName } });
  const lineId = randomUUID(),
    name = 'Kerupuk Tempe';
  const line = {
    description: name,
    reportId: lineId,
    ordered: 100,
    actual: 100,
    shipped: 100,
    carton: {
      code: '',
      grams: 185,
      packs: 20,
      price: 9500,
      width: 52,
      length: 39,
      height: 36,
      packagingKg: 0.8,
      grossKg: 4.5,
    },
    reports: {
      packing: flow.stages[2].days.map((d) => ({
        date: d.date,
        cartons: 50,
        hours: 8,
        tp: 5,
        prs: 2,
        tc: 1,
        tk: 1,
        crumbs: 0,
      })),
      production: {
        process: 'frying',
        target: 380,
        supervisor: 'Tim Demo',
        rows: flow.stages[1].days.map((d) => ({
          date: d.date,
          activity: d.activity,
          start: '08:00',
          end: '16:00',
          male: d.costs[1].qty,
          female: 0,
          oil: d.costs[0].qty,
          materials: [{ name: 'Kerupuk Mentah', received: 200, used: 200 }],
          output: d.output,
          waste: 0,
          notes: '',
          issues: '',
        })),
      },
    },
  };
  const header = { number, invoiceNo, date: date(1), customerName };
  const po = await db.customerPO.create({
    data: {
      number,
      invoiceNo,
      customerId: customer.id,
      payload: {
        date: header.date,
        customerName,
        issuer: { name: 'PT Demo HPP', logo: '' },
        shipment: { consignee: customerName },
        notes: 'Simulasi biaya bertahap, tanpa mutasi stok.',
        lines: [line],
      },
    },
  });
  await db.poCost.create({
    data: {
      poId: po.id,
      version: 1,
      actorId: 'demo',
      snapshot: JSON.parse(
        JSON.stringify({
          ...header,
          poRevision: po.revision,
          method: 'manual',
          items: [
            {
              lineId,
              name,
              invoice: 19000000,
              internal: false,
              unit: 'pack',
              packs,
              costs,
              flow,
            },
          ],
        }),
      ),
    },
  });
  return 'PO DEMO-TAHAP dibuat';
}
