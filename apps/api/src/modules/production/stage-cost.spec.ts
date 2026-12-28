import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { calculate, flowIssue } from './stage-cost';
import { demoFlow } from '../../../prisma/demo-stages';
import { validateCosts } from './cost.controller';
import type { CustomerPO } from '@prisma/client';

it('keeps calculations identical in the independently built web and API apps', () => {
  const web = join(__dirname, '../../../../web/src/lib/stage-cost.ts');
  if (existsSync(web))
    expect(readFileSync(web, 'utf8')).toBe(
      readFileSync(join(__dirname, 'stage-cost.ts'), 'utf8'),
    );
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
