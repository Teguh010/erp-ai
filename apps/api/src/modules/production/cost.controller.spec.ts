import { CostController, lookup, validateCosts } from './cost.controller';
import type { CustomerPO, PriceChange } from '@prisma/client';
import { seedCosts } from '../../../prisma/demo-costs';

it('selects the last applicable Jakarta day and flags missing history', () => {
  const event = {
    price: 10,
    changedAt: new Date('2026-05-10T17:00:00Z'),
    source: 'Manual',
  } as PriceChange;
  expect(lookup([event], '2026-05-10', 12)).toEqual({ price: 12, source: 'Periksa estimasi' });
  expect(lookup([event], '2026-05-11', 12).price).toBe(10);
});
it('includes EMKL, excludes internal cost from sales, validates invoice and totals for PO 54', async () => {
  const create = jest.fn();
  const db = {
    costRate: { findUnique: () => true },
    customerPO: {
      findUnique: () => null,
      create: jest.fn(({ data }) => ({ ...data, id: 'demo', revision: 1 })),
    },
    customer: { create: () => ({ id: 'customer' }) },
    poCost: { create },
  };
  await seedCosts(db as never);
  const po = db.customerPO.create.mock.results[0].value as CustomerPO;
  const { items } = create.mock.calls[0][0].data.snapshot as Parameters<typeof validateCosts>[1];
  const body = { items, action: 'final', poRevision: 1, version: 1, revision: 1 };
  validateCosts(po, body);
  const sales = items.filter((i) => !i.internal);
  const total = (label?: string) =>
    sales
      .flatMap((i) => i.costs)
      .filter((c) => !label || c.name.toLowerCase() === label)
      .reduce((s, c) => s + c.qty * c.price, 0);
  expect(total()).toBe(466703675);
  expect(total('emkl')).toBe(16804500);
  expect(total('admin')).toBe(33609000);
  expect(sales.reduce((s, i) => s + i.invoice, 0) - total()).toBe(188902825);
  sales[0].invoice++;
  expect(() => validateCosts(po, body)).toThrow(/invoice/);
  sales[0].invoice--;
  sales[0].costs = sales[0].costs.filter((c) => c.name.toLowerCase() !== 'emkl');
  expect(() => validateCosts(po, body)).toThrow(/EMKL/);
});
it('uses packing for output, shipment for invoice and dated usage for materials', async () => {
  const date = '2026-05-11';
  const line = {
    description: 'Test',
    actual: 3,
    shipped: 2,
    carton: { packs: 10, price: 20 },
    reports: {
      packing: [{ date, cartons: 3 }],
      production: { rows: [{ date, materials: [], oil: 4 }] },
    },
  };
  const db = {
    customerPO: { findUnique: () => ({ payload: { lines: [line], date } }) },
    priceChange: { findMany: () => [] },
    bOMItem: { findMany: () => [] },
  };
  const c = new CostController(db as never);
  jest.spyOn(c, 'master').mockResolvedValue({
    rates: [],
    materials: [{ id: '1', unit: 'Liter', name: 'Minyak Goreng', category: 'Bahan Baku', price: 8 }],
  });
  const {
    items: [i],
  } = await c.preview('x');
  expect(i).toMatchObject({
    packs: 30,
    invoice: 400,
    flow: {
      stages: [
        { days: [{ costs: [{ date, qty: 4, price: 8, source: 'Periksa estimasi' }] }] },
        { days: [{ output: 30, used: 0 }] },
      ],
    },
  });
});

it('locks final versions and copies the stored snapshot when revising', async () => {
  const snapshot = { number: 'PO-1', items: [{ name: 'Produk lama' }] };
  const create = jest.fn();
  const tx = {
    customerPO: { findUnique: () => ({ revision: 2 }) },
    poCost: { findFirst: () => ({ version: 1, revision: 3, finalized: true, snapshot }), create },
  };
  const db = { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) };
  const controller = new CostController(db as never);
  const req = { user: { sub: 'admin' } } as Parameters<typeof controller.save>[2];
  const body = { version: 1, revision: 3, poRevision: 2, items: [], action: 'save' };
  await expect(controller.save('po', body, req)).rejects.toThrow(/Versi/);
  await expect(controller.save('po', { ...body, action: 'revise', revision: 1 }, req)).rejects.toThrow(
    /Versi/,
  );
  await controller.save('po', { ...body, action: 'revise' }, req);
  expect(create).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledWith({ data: { poId: 'po', version: 2, actorId: 'admin', snapshot } });
});

it('starts manual costs without reports, saves the selected method and group and resumes the draft', async () => {
  const po = {
    number: '61',
    revision: 1,
    payload: {
      date: '2026-12-28',
      lines: [{ description: 'Rambak', actual: 99, shipped: 2, carton: { packs: 14, price: 1000 } }],
    },
  };
  let saved: unknown;
  const tx = {
    customerPO: { findUnique: () => po },
    poCost: {
      findFirst: () => saved,
      findMany: () => (saved ? [saved] : []),
      create: ({ data }: { data: unknown }) => (saved = data),
    },
  };
  const controller = new CostController({
    ...tx,
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  } as never);
  const preview = await controller.preview('po', 'manual');
  expect(preview.items[0]).toMatchObject({ packs: 0, invoice: 28000, costs: [] });
  const flow = preview.items[0].flow;
  flow.stages[0].days.push({
    date: po.payload.date,
    activity: 'Goreng',
    output: 2,
    loss: 0,
    used: 0,
    costs: [],
  });
  flow.stages[1].days.push({
    date: po.payload.date,
    activity: 'Packing',
    output: 28,
    loss: 0,
    used: 2,
    costs: [],
  });
  preview.items[0].packs = 999;
  flow.stages[0].days[0].costs.push({
    name: 'Garam',
    date: po.payload.date,
    group: 'other',
    qty: 28,
    price: 500,
    source: 'Manual',
    unit: 'pack',
  });
  const body = {
    method: preview.method,
    items: preview.items,
    action: 'save',
    version: 1,
    revision: 0,
    poRevision: 1,
  };
  await controller.save('po', body, { user: { sub: 'admin' } } as never);
  const detail = await controller.detail('po', 'auto');
  expect(detail.preview).toBeNull();
  expect(detail.versions[0].snapshot).toMatchObject({
    method: 'manual',
    items: [
      {
        packs: 28,
        flow: { stages: [{ days: [{ costs: [{ group: 'other' }] }] }, { days: [{ used: 2 }] }] },
      },
    ],
  });
  await expect(controller.preview('po', 'invalid')).rejects.toThrow('Metode');
});
