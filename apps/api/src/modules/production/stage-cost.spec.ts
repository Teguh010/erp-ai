import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { calculate, flowIssue } from './stage-cost';
import { demoFlow } from '../../../prisma/demo-stages';
import { validateCosts } from './cost.controller';
import type { CustomerPO } from '@prisma/client';

it('keeps calculations identical in the independently built web and API apps', () => {
  const web = join(__dirname, '../../../../web/src/lib/stage-cost.ts');
  if (existsSync(web))
    expect(readFileSync(web, 'utf8')).toBe(readFileSync(join(__dirname, 'stage-cost.ts'), 'utf8'));
});
it('weights daily yields and carries only what is used through packing', () => {
  const f = demoFlow();
  expect(flowIssue(f)).toBe('');
  const r = calculate(f);
  expect(r.stages[0]).toMatchObject({
    net: 440,
    loss: 10,
    output: 450,
    used: 400,
    left: 40,
    cost: 6750000,
  });
  expect(r.stages[0].balance).toBeCloseTo(613636.36);
  expect(r.stages[1].cost).toBeCloseTo((6750000 * 400) / 440 + 1450000);
  expect(r.total).toBeCloseTo(r.stages[1].cost + 1800000 + 4000000);
  expect(r.perCarton).toBeCloseTo(r.total / 100);
  f.stages[0].days[0].costs[0].price += 1000;
  expect(calculate(f).total - r.total).toBeCloseTo((200000 * 400) / 440);
});
it('rejects overuse, excessive waste, unverified costs and duplicate end fees', () => {
  const f = demoFlow(),
    day = f.stages[0].days[0];
  const po = {
    payload: {
      lines: [
        {
          description: 'Tempe',
          shipped: 100,
          carton: { price: 9500, packs: 20 },
        },
      ],
    },
  } as unknown as CustomerPO;
  const item = {
    name: 'Tempe',
    unit: 'pack',
    invoice: 19000000,
    internal: false,
    packs: 999,
    costs: [],
    flow: f,
  };
  const check = () =>
    validateCosts(po, {
      items: [item],
      revision: 0,
      version: 1,
      poRevision: 1,
      action: 'final',
    });
  check();
  expect(item.packs).toBe(2000);
  day.loss = 201;
  expect(check).toThrow(/Susut/);
  day.loss = 4;
  f.stages[1].days[0].used = 241;
  expect(check).toThrow(/pemakaian/);
  f.stages[1].days[0].used = 200;
  f.fees[0].source = 'Periksa harga';
  expect(check).toThrow(/biaya akhir/);
  f.fees[0].source = 'Manual';
  day.costs[0].name = 'EMKL';
  expect(check).toThrow(/Pindahkan/);
});

it('recalculates custom fees and keeps manual final pricing independent across snapshots', () => {
  const flow = demoFlow();
  const base = calculate(flow);
  flow.fees.push(
    { ...flow.fees[0], name: 'Transportasi', price: 300, qty: 999 },
    { ...flow.fees[0], name: 'Asuransi', price: 5000, unit: 'karton' },
  );
  expect(calculate(flow).total).toBeCloseTo(base.total + 1100000);
  flow.manualPerPack = 5500;
  const item = {
    name: 'Tempe',
    unit: 'pack',
    invoice: 19000000,
    internal: false,
    packs: 0,
    costs: base.costs,
    flow,
  };
  const po = {
    payload: {
      lines: [{ description: 'Tempe', shipped: 100, carton: { price: 9500, packs: 20 } }],
    },
  } as unknown as CustomerPO;
  const body = { items: [item], revision: 0, version: 1, poRevision: 1, action: 'save' };
  validateCosts(po, body);
  expect(item.costs).toHaveLength(1);
  expect(item.costs[0]).toMatchObject({ price: 5500, qty: 2000 });
  expect(flow.fees[4].qty).toEqual(100);
  const restored: typeof body = JSON.parse(JSON.stringify(body));
  validateCosts(po, { ...restored, action: 'final' });
  const copy = restored.items[0].flow;
  copy.fees[3].price += 100;
  expect(calculate(copy)).toMatchObject({ total: 11000000, perCarton: 110000 });
  expect(calculate(copy).automaticTotal).toBeCloseTo(base.total + 1300000);
  delete copy.manualPerPack;
  expect(calculate(copy).total).toBeCloseTo(base.total + 1300000);
});
it('does not bypass required costs or allow duplicate fees with a manual final price', () => {
  const flow = demoFlow();
  flow.manualPerPack = 0;
  expect(flowIssue(flow)).toMatch(/manual/);
  flow.manualPerPack = 5000;
  flow.fees.push({ ...flow.fees[0], name: ' emkl ' });
  expect(flowIssue(flow)).toMatch(/ganda/);
  flow.fees[3].name = 'Transportasi';
  flow.fees[3].unit = 'kg';
  expect(flowIssue(flow)).toMatch(/tambahan/);
  flow.fees[3].unit = 'pack';
  flow.fees[2].price = 0;
  expect(flowIssue(flow)).toMatch(/EMKL/);
});

it('carries a manual rate into automatic days and restores the daily comparison', () => {
  const flow = demoFlow();
  const original = calculate(flow);
  flow.stages[0].manual = { net: 450, rate: 11000, used: 0 };
  const result = calculate(flow);
  expect(flowIssue(flow)).toBe('');
  expect(result.stages[0]).toMatchObject({
    net: 450,
    rate: 11000,
    cost: 4950000,
    balance: 550000,
    left: 50,
    dailyNet: 440,
    dailyRate: original.stages[0].rate,
  });
  expect(result.stages[1].cost).toBe(400 * 11000 + 1450000);
  delete flow.stages[0].manual;
  expect(calculate(flow)).toEqual(original);
});

it('finalizes manual stages without daily rows and includes packing and fees once', () => {
  const flow = demoFlow();
  flow.stages = [
    { name: 'Goreng', unit: 'kg', days: [], manual: { net: 535, rate: 11000, used: 0 } },
    { name: 'Packing', unit: 'pack', days: [], manual: { net: 2000, rate: 3500, used: 500 } },
  ];
  const po = {
    payload: {
      lines: [{ description: 'Tempe', shipped: 100, carton: { price: 9500, packs: 20 } }],
    },
  } as unknown as CustomerPO;
  const item = {
    name: 'Tempe',
    unit: 'pack',
    invoice: 19000000,
    internal: false,
    packs: 0,
    costs: calculate(demoFlow()).costs,
    flow,
  };
  const check = () =>
    validateCosts(po, { items: [item], revision: 0, version: 1, poRevision: 1, action: 'final' });
  check();
  expect(item.packs).toBe(2000);
  expect(item.costs.reduce((sum, c) => sum + c.qty * c.price, 0)).toBe(11000000);
  expect(calculate(flow).stages[0].left).toBe(35);
  flow.manualPerPack = 6000;
  check();
  expect(item.costs[0].price).toBe(6000);
  const pack = flow.stages[1].manual!;
  pack.used = 536;
  expect(check).toThrow(/pemakaian/);
  pack.used = 0;
  expect(check).toThrow(/pemakaian/);
  pack.used = 500;
  pack.net = 1.2;
  expect(check).toThrow(/utuh/);
  pack.net = 2000;
  pack.rate = 0;
  expect(check).toThrow(/manual/);
});
