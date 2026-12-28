import { Prisma, PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { catalog, day, example, key, recipe, supplies } from './catalog-data';
import { seedCosts } from './demo-costs';
import { seedWorkReports } from './demo-work-reports';
import { seedStages } from './demo-stages';
type Tx = Prisma.TransactionClient;
type JsonObject = Record<string, Prisma.JsonValue>;
const finished = 'Barang Jadi';
const encode = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));

async function addCatalogPO(db: Tx, ids: Map<string, string>) {
  const number = 'DEMO-KATALOG',
    invoiceNo = number + '/2026';
  if (await db.customerPO.findUnique({ where: { number } })) return false;
  const customerName = 'Customer Latihan Katalog';
  const customer = await db.customer.create({ data: { name: customerName } });
  const header = { number, invoiceNo, date: day(1), customerName };
  const samples = catalog.map((entry) => {
    const reportId = randomUUID(),
      cartons = 10;
    const item = example(entry, cartons);
    const packing = [{ date: day(3), cartons, hours: 4, tp: 3, tc: 1, prs: 1, tk: 1, crumbs: 0 }];
    const beforePacking = item.flow.stages.at(-2)!;
    const d = beforePacking.days[0];
    const inputs = d.costs
      .filter((c) => c.group === 'material' && c.unit === 'Kg')
      .map((c) => ({ name: c.name, received: c.qty, used: c.qty }));
    if (d.used) inputs.unshift({ name: item.flow.stages[0].name, received: d.used, used: d.used });
    // Frying reports store the main ingredient only. HPP keeps the full cost breakdown.
    const materials =
      entry.process === 'frying' ? inputs.slice(0, 1) : inputs.filter((m) => m.name !== 'Kayu');
    const oil = d.costs.find((c) => c.unit === 'Liter')?.qty ?? 0;
    const row = {
      date: d.date,
      activity: d.activity,
      start: '08:00',
      end: '12:00',
      male: 1,
      female: 0,
      oil,
      materials,
      output: d.output,
      waste: 0,
      notes: 'Simulasi katalog',
      issues: '',
    };
    const production = entry.sugar
      ? undefined
      : { supervisor: 'Tim Demo', process: entry.process, target: d.output, rows: [row] };
    const line = {
      description: entry.name,
      reportId,
      productId: ids.get(key(entry.name)),
      ordered: cartons,
      actual: cartons,
      shipped: cartons,
      carton: entry.carton,
      reports: { packing, production },
    };
    return {
      line,
      item: {
        name: entry.name,
        unit: 'pack',
        lineId: reportId,
        internal: false,
        invoice: item.packs * entry.carton.price,
        ...item,
      },
    };
  });
  const po = await db.customerPO.create({
    data: {
      number,
      invoiceNo,
      customerId: customer.id,
      payload: encode({
        date: header.date,
        customerName,
        issuer: { name: 'PT Simulasi Katalog', logo: '' },
        shipment: { consignee: customerName },
        notes: 'SIMULASI. Harga, ukuran, resep dan tahapan untuk latihan. Periksa sebelum digunakan.',
        lines: samples.map((x) => x.line),
      }),
    },
  });
  await db.poCost.create({
    data: {
      actorId: 'demo',
      poId: po.id,
      version: 1,
      snapshot: encode({
        ...header,
        poRevision: po.revision,
        method: 'manual',
        items: samples.map((x) => x.item),
      }),
    },
  });
  return true;
}

// Only attach missing references on identified training drafts. Preserve the commercial snapshots.
const demos = [
  ['DEMO-54', 'DEMO-54/2026', 'Customer Latihan HPP'],
  ['DEMO-59', 'DEMO-59/2026', 'Pelanggan Demo Laporan'],
  ['DEMO-TAHAP', 'DEMO-TAHAP/2026', 'Customer Latihan HPP Bertahap'],
  ['60', 'ITPAL-060/PAL.1512/2026', 'INKO TRADING. Co. Ltd'],
];
async function linkDrafts(db: Tx, ids: Map<string, string>) {
  let linked = 0;
  for (const [number, invoiceNo, customerName] of demos) {
    const po = await db.customerPO.findUnique({ where: { number } });
    if (!po || po.finalized || po.invoiceNo !== invoiceNo) continue;
    const data = po.payload as JsonObject;
    if (data.customerName !== customerName || !Array.isArray(data.lines)) continue;
    const cost = await db.poCost.findFirst({ where: { poId: po.id }, orderBy: { version: 'desc' } });
    if (cost?.finalized) continue;
    let count = 0;
    for (const line of data.lines as JsonObject[]) {
      if (line.productId || typeof line.description !== 'string') continue;
      const productId = ids.get(key(line.description));
      if (productId) {
        line.productId = productId;
        count++;
      }
    }
    if (!count) continue;
    await db.customerPO.update({
      where: { id: po.id, revision: po.revision, finalized: false },
      data: { payload: encode(data), revision: { increment: 1 } },
    });
    if (cost) {
      const snapshot = cost.snapshot as JsonObject;
      if (snapshot.poRevision === po.revision)
        await db.poCost.update({
          where: { id: cost.id, revision: cost.revision, finalized: false },
          data: {
            snapshot: encode({ ...snapshot, poRevision: po.revision + 1 }),
            revision: { increment: 1 },
          },
        });
    }
    linked += count;
  }
  return linked;
}

export async function seedCatalog(db: Tx) {
  const stats = { products: 0, supplies: 0, recipes: 0, variants: 0, linked: 0, createdPO: false };
  const categories = new Map<string, string>();
  const units = new Map<string, string>();
  for (const name of [finished, 'Bahan Baku', 'Kemasan'])
    categories.set(
      name,
      (await db.category.upsert({ where: { name }, update: {}, create: { name } })).id,
    );
  for (const name of ['Karton', 'Kg', 'Liter', 'Pcs'])
    units.set(name, (await db.unit.upsert({ where: { name }, update: {}, create: { name } })).id);
  const existing = await db.product.findMany({
    where: { deletedAt: null, categoryId: { in: [...categories.values()] } },
  });
  function find(name: string, category: string) {
    const matches = existing.filter(
      (p) => p.categoryId === categories.get(category) && key(name) === key(p.name),
    );
    if (matches.length > 1) throw new Error('Nama master ambigu, periksa ' + category + ' / ' + name);
    return matches[0];
  }
  const inputs = new Map<string, string>(),
    ids = new Map<string, string>();
  for (const m of supplies.values()) {
    const old = find(m.name, m.category);
    if (old) {
      inputs.set(key(m.name), old.id);
      continue;
    }
    const material = await db.product.create({
      data: {
        name: m.name,
        categoryId: categories.get(m.category)!,
        unitId: units.get(m.unit)!,
        purchasePrice: m.price,
      },
    });
    await db.priceChange.create({
      data: {
        productId: material.id,
        price: m.price,
        source: 'Harga awal katalog',
        note: 'Simulasi dari contoh client. Periksa harga sebelum digunakan.',
      },
    });
    inputs.set(key(m.name), material.id);
    stats.supplies++;
  }
  for (const entry of catalog) {
    const old = find(entry.name, finished);
    const carton = entry.carton;
    const product =
      old ??
      (await db.product.create({
        data: {
          name: entry.name,
          unitId: units.get('Karton')!,
          categoryId: categories.get(finished)!,
          cartons: [carton],
          purchasePrice: 0,
          salePrice: carton.packs * carton.price,
          productionProcess: entry.sugar ? null : entry.process,
        },
      }));
    ids.set(key(entry.name), product.id);
    if (!old) stats.products++;
    else {
      const variants = (Array.isArray(old.cartons) ? old.cartons : []) as JsonObject[];
      if (old.unitId !== units.get('Karton'))
        throw new Error('Periksa satuan produk ' + old.name + ' sebelum memakai resep per karton.');
      if (old.cartons != null && !Array.isArray(old.cartons))
        throw new Error('Periksa format kemasan ' + old.name);
      const changed = variants.map((v) =>
        ['KT-12', 'KT-20', 'SB-12', 'SB-24'].includes(String(v.code)) &&
        v.packagingKg == null &&
        v.grossKg == null &&
        typeof v.grams === 'number' &&
        typeof v.packs === 'number'
          ? {
              ...v,
              packagingKg: carton.packagingKg,
              grossKg: Number(((v.grams * v.packs) / 1000 + carton.packagingKg).toFixed(6)),
            }
          : v,
      );
      if (!variants.some((v) => v.grams === carton.grams && v.packs === carton.packs))
        changed.push(carton);
      if (changed.some((v, i) => v !== variants[i]) || (!old.productionProcess && !entry.sugar)) {
        await db.product.update({
          where: { id: old.id },
          data: {
            cartons: encode(changed),
            productionProcess: old.productionProcess ?? (entry.sugar ? null : entry.process),
          },
        });
        stats.variants++;
      }
    }
    const bom = await db.billOfMaterials.findUnique({
      where: { productId: product.id },
      include: { items: true },
    });
    if (bom?.items.length) continue;
    const parts = Object.entries(recipe(entry)).map(([name, quantity]) => {
      const materialId = inputs.get(key(name));
      if (!materialId) throw new Error('Bahan belum ada ' + name);
      const material = existing.find((p) => p.id === materialId);
      if (material && material.unitId !== units.get(supplies.get(key(name))!.unit))
        throw new Error('Periksa satuan bahan ' + name + ' sebelum menambahkan BOM.');
      return { materialId, quantity };
    });
    const target = bom ?? (await db.billOfMaterials.create({ data: { productId: product.id } }));
    await db.bOMItem.createMany({ data: parts.map((p) => ({ ...p, bomId: target.id })) });
    stats.recipes++;
  }
  await seedCosts(db);
  await seedWorkReports(db);
  await seedStages(db);
  stats.linked = await linkDrafts(db, ids);
  stats.createdPO = await addCatalogPO(db, ids);
  return stats;
}
export function syncCatalog(db: PrismaClient) {
  return db.$transaction(seedCatalog, {
    timeout: 60000,
    isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
  });
}
