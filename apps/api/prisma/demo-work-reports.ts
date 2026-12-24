import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { Reports } from '../src/modules/production/work-report.controller';

const number = 'DEMO-59';
const date = (day: number) => '2026-12-' + String(day).padStart(2, '0');

function pack(
  day: number,
  cartons: number,
  tp: number,
  prs: number,
  tc: number,
  tk: number,
  hours: number,
  crumbs: number,
) {
  return { date: date(day), cartons, tp, prs, tc, tk, hours, crumbs };
}

function item(
  description: string,
  grams: number,
  packs: number,
  price: number,
  ordered: number,
  production: NonNullable<Reports['production']>,
  packing: NonNullable<Reports['packing']>,
) {
  const actual = packing.reduce((total, row) => total + row.cartons, 0);
  const bottled = production.process === 'processing';
  return {
    description,
    reportId: randomUUID(),
    ordered,
    actual,
    shipped: Math.min(ordered, actual),
    carton: {
      code: '',
      grams,
      packs,
      price,
      width: bottled ? 29.5 : 52,
      length: bottled ? 25 : 39,
      height: bottled ? 10 : 36,
    },
    reports: { production, packing },
  };
}

export async function seedWorkReports(db: Prisma.TransactionClient) {
  const existing = await db.customerPO.findUnique({
    where: { number },
    select: { id: true },
  });
  if (existing) return { number, created: false };
  const name = 'Pelanggan Demo Laporan';
  const customer =
    (await db.customer.findFirst({ where: { name, deletedAt: null } })) ??
    (await db.customer.create({ data: { name } }));
  const lines = [
    item(
      'Keripik Pisang',
      190,
      24,
      6500,
      170,
      {
        process: 'frying',
        supervisor: 'Tim Demo',
        target: 775.2,
        rows: [
          {
            date: date(16),
            activity: 'Goreng Keripik Pisang',
            start: '08:00',
            end: '16:00',
            male: 3,
            female: 7,
            oil: 85,
            materials: [{ name: 'Pisang', received: 850, used: 840 }],
            output: 540,
            waste: 5,
            notes: 'Simulasi produksi sebelum packing',
            issues: '',
          },
        ],
      },
      [
        pack(17, 4, 14, 2, 1, 0, 1, 0),
        pack(18, 50, 8, 2, 2, 2, 8, 0.8),
        pack(18, 13, 12, 2, 1, 1, 8, 0),
        pack(19, 49, 8, 2, 2, 2, 8, 2.6),
      ],
    ),
    item(
      'Kerupuk Rambak',
      200,
      14,
      18500,
      230,
      {
        process: 'frying',
        supervisor: 'Ahmad',
        target: 644,
        rows: [
          {
            date: date(5),
            activity: 'Goreng Kerupuk Rambak',
            start: '12:00',
            end: '18:00',
            male: 3,
            female: 2,
            oil: 120,
            materials: [{ name: 'Kerupuk mentah', received: 390, used: 387 }],
            output: 396,
            waste: 0,
            notes: '',
            issues: '',
          },
          {
            date: date(7),
            activity: 'Goreng Kerupuk Rambak',
            start: '11:00',
            end: '20:30',
            male: 2,
            female: 2,
            oil: 108,
            materials: [{ name: 'Kerupuk mentah', received: 350, used: 325 }],
            output: 339,
            waste: 0,
            notes: '',
            issues: '',
          },
        ],
      },
      [
        pack(8, 100, 12, 2, 1, 1, 8, 0),
        pack(9, 100, 12, 2, 1, 1, 8, 0),
        pack(10, 50, 8, 2, 1, 1, 4, 0),
      ],
    ),
    item(
      'Sambal Mangga',
      150,
      20,
      11000,
      55,
      {
        process: 'processing',
        supervisor: 'Mba Fat',
        target: 1100,
        rows: [
          {
            date: date(15),
            activity: 'Nyambal Mangga',
            start: '07:00',
            end: '15:00',
            male: 4,
            female: 9,
            oil: 84,
            materials: Object.entries({
              'Cabe Kecil': 27,
              'Cabe Besar': 27,
              Bamer: 13,
              Baput: 5,
              Udang: 8,
              Mangga: 80,
            }).map(([name, received]) => ({ name, received, used: received })),
            output: 903,
            waste: 0,
            notes: '',
            issues: '',
          },
        ],
      },
      [pack(16, 45, 6, 1, 1, 1, 6, 0)],
    ),
  ];
  await db.customerPO.create({
    data: {
      number,
      invoiceNo: 'DEMO-59/2026',
      customerId: customer.id,
      payload: {
        date: date(1),
        customerName: name,
        issuer: { name: 'PT Demo Laporan', logo: '' },
        shipment: { consignee: name },
        notes:
          'Data latihan. Packing pisang dan produksi rambak serta sambal mengikuti contoh. Pembagian L/P rambak, laporan lainnya, harga dan pengiriman adalah simulasi.',
        lines: JSON.parse(JSON.stringify(lines)),
      },
    },
  });
  return { number, created: true };
}
