import { ValidationPipe } from '@nestjs/common';
import { SaveOrder, validateOrder } from './customer-po.controller';

const line = {
  description: 'Kerupuk',
  ordered: 230,
  actual: 248,
  shipped: 220,
  carton: {
    code: 'A',
    packs: 14,
    grams: 200,
    width: 52,
    length: 39,
    height: 36,
    price: 18500,
  },
};
const data = {
  date: '2026-12-15',
  issuer: { name: 'PT Demo' },
  shipment: {},
  lines: [line],
};
const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});
const parse = (payload: unknown) =>
  pipe.transform(
    {
      revision: 0,
      number: '60',
      invoiceNo: 'DEMO60',
      customerId: 'demo',
      payload,
    },
    { type: 'body', metatype: SaveOrder },
  );

describe('Customer PO documents', () => {
  it('recomputes gross from packaging and honors a measured correction', async () => {
    const po = await parse({
      ...data,
      lines: [
        {
          ...line,
          shipped: 379,
          expiry: '2028-03-05',
          carton: { ...line.carton, packagingKg: 0.8, grossKg: 99 },
          measuredGrossKg: 3.7,
        },
      ],
    });
    const item = po.payload.lines[0];
    validateOrder(po.payload, true);
    expect(item.carton.grossKg).toBe(3.7);
    delete item.measuredGrossKg;
    validateOrder(po.payload, true);
    expect(item.carton.grossKg).toBe(3.6);
    expect(item.carton.grossKg * item.shipped).toBeCloseTo(1364.4);
    item.measuredGrossKg = 2;
    expect(() => validateOrder(po.payload)).toThrow('Berat kotor');
  });

  it('rejects negative packaging weights', async () => {
    await expect(
      parse({
        ...data,
        lines: [{ ...line, carton: { ...line.carton, packagingKg: -1 } }],
      }),
    ).rejects.toThrow();
  });

  it('keeps production, shipment and order independent in drafts', async () => {
    const po = await parse(data);
    expect(po.payload.lines[0]).toMatchObject({
      ordered: 230,
      actual: 248,
      shipped: 220,
    });
    expect(() => validateOrder(po.payload)).not.toThrow();
    expect(() => validateOrder(po.payload, true)).toThrow('best before');
  });
  it('requires gross weight at least equal to the weight of the packs', () => {
    expect(() =>
      validateOrder({
        ...data,
        lines: [{ ...line, carton: { ...line.carton, grossKg: 2.7 } }],
      }),
    ).toThrow('Berat kotor');
  });
  it('can finalize partial shipments without expiry on excluded rows', () => {
    const sent = {
      ...line,
      carton: { ...line.carton, grossKg: 3.6 },
      expiry: '2028-03-05',
    };
    expect(() =>
      validateOrder({ ...data, lines: [sent, { ...line, shipped: 0 }] }, true),
    ).not.toThrow();
    expect(() =>
      validateOrder({ ...data, lines: [{ ...line, shipped: 0 }] }, true),
    ).toThrow('kosong');
  });
  it.each([
    { actual: -1 },
    { shipped: 0.5 },
    { ordered: 0 },
    { expiry: '2028-02-31' },
  ])('rejects invalid line data %j', async (patch) => {
    await expect(
      parse({ ...data, lines: [{ ...line, ...patch }] }),
    ).rejects.toThrow();
  });
});
