import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
const sample: {
  name: string;
  invoice: number;
  packs: number;
  rows: [string, string, number, number][];
}[] = require('./po54.json');
const defaults: [string, string, string, number][] = [
  ['Admin', 'pack', 'pack', 1000],
  ['Devaluasi', 'pack', 'pack', 500],
  ['EMKL', 'pack', 'pack', 500],
  ['Tenaga Packing', 'pack', 'pack', 500],
  ['Sablon', 'pack', 'pack', 550],
  ['Tenaga Laki', 'male', 'orang/hari', 90000],
  ['Tenaga Perempuan', 'female', 'orang/hari', 35000],
  ['Tenaga Ngupas', 'manual', 'orang', 80000],
  ['Tenaga Oven', 'manual', 'orang', 90000],
];
export async function seedCosts(db: Prisma.TransactionClient, onlyRates = false) {
  for (const [name, basis, unit, price] of defaults) {
    if (await db.costRate.findUnique({ where: { name } })) continue;
    const rate = await db.costRate.create({ data: { name, basis, unit, price } });
    await db.priceChange.create({ data: { rateId: rate.id, price, source: 'Tarif awal contoh' } });
  }
  const number = 'DEMO-54',
    invoiceNo = 'DEMO-54/2026',
    customerName = 'Customer Latihan HPP',
    date = '2026-05-10';
  if (onlyRates || (await db.customerPO.findUnique({ where: { number } }))) return;
  const customer = await db.customer.create({ data: { name: customerName } });
  const items = sample.map(({ rows, ...item }) => ({
    ...item,
    internal: !item.invoice,
    unit: item.invoice ? 'pack' : 'kg',
    costs: rows.map(([name, unit, qty, price]) => ({
      name,
      unit,
      qty,
      price,
      source: 'Contoh PO 54',
      date,
    })),
  }));
  const lines = items
    .filter((i) => !i.internal)
    .map((i) => ({
      description: i.name,
      reportId: randomUUID(),
      ordered: i.packs,
      actual: i.packs,
      shipped: i.packs,
      carton: {
        code: 'DEMO',
        grams: 1,
        packs: 1,
        price: i.invoice / i.packs,
        width: 1,
        length: 1,
        height: 1,
      },
    }));
  const po = await db.customerPO.create({
    data: {
      number,
      invoiceNo,
      customerId: customer.id,
      payload: {
        date,
        customerName,
        issuer: { name: 'PT Demo HPP', logo: '' },
        shipment: { consignee: customerName },
        notes:
          'Latihan HPP saja. Simulasi satu pack per karton, dimensi dan berat ilustrasi. Jangan gunakan untuk pengiriman.',
        lines,
      },
    },
  });
  await db.poCost.create({
    data: {
      poId: po.id,
      actorId: 'demo',
      version: 1,
      snapshot: { poRevision: po.revision, items, number, invoiceNo, date, customerName },
    },
  });
}
