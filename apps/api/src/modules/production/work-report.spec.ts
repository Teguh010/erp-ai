import { ValidationPipe } from '@nestjs/common';
import {
  applyReport,
  PackingChange,
  ProductionChange,
  WorkReportController,
} from './work-report.controller';
import { OrderData, preserveReports } from '../sales/customer-po.controller';

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});
const makeLine = (): OrderData['lines'][number] => ({
  description: 'Keripik Pisang',
  actual: 98,
  ordered: 170,
  shipped: 150,
  carton: {
    code: '',
    grams: 190,
    packs: 24,
    price: 6500,
    width: 52,
    length: 39,
    height: 36,
  },
});
const rows = [4, 50, 13, 49].map((cartons, i) => ({
  cartons,
  date: ['2026-12-17', '2026-12-18', '2026-12-18', '2026-12-19'][i],
  tp: 8,
  prs: 2,
  tc: 2,
  tk: 2,
  hours: 8,
  crumbs: 0,
}));
const change = { rows, line: 0, revision: 1 };

describe('Work reports', () => {
  it('counts each session, replaces old totals and recalculates edits and deletions', async () => {
    const line = makeLine();
    applyReport(
      line,
      await pipe.transform(change, { type: 'body', metatype: PackingChange }),
    );
    expect(line.actual).toBe(116);
    expect(
      (line.actual * line.carton.grams * line.carton.packs) / 1000,
    ).toBeCloseTo(528.96);
    applyReport(line, {
      ...change,
      rows: [{ ...rows[0], cartons: 10 }, rows[1]],
    });
    expect(line.actual).toBe(60);
    applyReport(line, { ...change, rows: [] });
    expect(line.actual).toBe(0);
    expect(line.shipped).toBe(150);
  });
  it('preserves existing manual quantities but rejects new ones', () => {
    const order = (actual: number) =>
      ({ lines: [{ ...makeLine(), actual }] }) as OrderData;
    expect(() => preserveReports(order(98), order(98))).not.toThrow();
    expect(() => preserveReports(order(98), order(100))).toThrow('Packing');
  });
  it('retains reports on PO edit and prevents deleting or duplicating tracked lines', () => {
    const line = makeLine();
    applyReport(line, change);
    const data = (...lines: OrderData['lines']) => ({ lines }) as OrderData;
    const next = { ...makeLine(), reportId: line.reportId, actual: 999 };
    preserveReports(data(line), data({ ...makeLine(), actual: 0 }, next));
    expect(next.actual).toBe(116);
    expect(next.reports?.packing).toHaveLength(4);
    expect(() => preserveReports(data(line), data(next, next))).toThrow();
    expect(() => preserveReports(data(line), data())).toThrow();
  });
  it('keeps processing in bottles separate from packing and rejects fractional bottles', async () => {
    const line = makeLine();
    const row = {
      date: '2026-12-15',
      activity: 'Sambal',
      start: '07:00',
      end: '15:00',
      male: 4,
      female: 9,
      oil: 84,
      materials: [{ name: 'Mangga', received: 80, used: 80 }],
      output: 903,
      waste: 0,
      notes: '',
      issues: '',
    };
    const input = {
      ...change,
      process: 'processing',
      target: 1100,
      supervisor: 'Fat',
      rows: [row],
    };
    applyReport(
      line,
      await pipe.transform(input, { type: 'body', metatype: ProductionChange }),
    );
    expect(line.actual).toBe(98);
    applyReport(line, change);
    expect(line.reports?.production?.rows[0].output).toBe(903);
    expect(() =>
      applyReport(line, { ...input, rows: [{ ...row, output: 0.5 }] }),
    ).toThrow();
  });
  it('rejects invalid inputs and stale or finalized PO versions', async () => {
    await expect(
      pipe.transform(
        { ...change, rows: [{ ...rows[0], tp: -1 }] },
        { type: 'body', metatype: PackingChange },
      ),
    ).rejects.toThrow();
    const db = { customerPO: { findUnique: jest.fn(), updateMany: jest.fn() } };
    const controller = new WorkReportController(db as never);
    for (const po of [{ finalized: true, revision: 1 }, { revision: 2 }]) {
      db.customerPO.findUnique.mockResolvedValue(po);
      await expect(controller.packing('po', change)).rejects.toThrow();
    }
    expect(db.customerPO.updateMany).not.toHaveBeenCalled();
  });
});
