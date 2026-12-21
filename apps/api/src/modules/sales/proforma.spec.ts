import { SalesService } from './sales.service';
import { PrismaService } from '../../database/prisma.service';
import { InventoryService } from '../inventory/inventory.service';

describe('Proforma invoices', () => {
  const carton = {
    code: 'A',
    grams: 185,
    packs: 12,
    price: 17500,
    width: 52,
    length: 39,
    height: 36,
  };
  const dto = {
    proforma: true,
    issuer: { name: 'PT Test' },
    customerId: 'buyer',
    date: '2026-12-21',
    items: [{ productId: 'p', quantity: 25, unitPrice: 1, carton }],
  };
  const create = jest.fn();
  const service = new SalesService(
    {
      customer: { findUnique: async () => ({ name: 'Buyer' }) },
      product: {
        findMany: async () => [
          { id: 'p', name: 'Item', cartons: [{ ...carton, price: 16000 }] },
        ],
      },
      invoice: { findFirst: async () => null, create },
    } as unknown as PrismaService,
    {} as InventoryService,
  );

  beforeEach(() => create.mockClear());

  it('uses the negotiated pack price and saves the variant and issuer', async () => {
    await service.createInvoice(dto);
    const { data } = create.mock.calls[0][0];
    expect(data).toMatchObject({
      totalAmount: 5250000,
      issuer: dto.issuer,
      shipment: { consignee: 'Buyer' },
    });
    expect(data.items.create[0]).toMatchObject({
      carton,
      description: 'Item',
      unitPrice: 210000,
      subtotal: 5250000,
    });
  });

  it('rejects missing or outdated packaging before saving', async () => {
    for (const variant of [undefined, { ...carton, packs: 13 }]) {
      await expect(
        service.createInvoice({
          ...dto,
          items: [{ ...dto.items[0], carton: variant }],
        }),
      ).rejects.toThrow('Kemasan');
    }
    expect(create).not.toHaveBeenCalled();
  });

  it('does not multiply regular invoice prices by the carton size', async () => {
    await service.createInvoice({
      customerId: 'buyer',
      date: dto.date,
      items: [{ productId: 'p', quantity: 2, unitPrice: 90000 }],
    });
    expect(create.mock.calls[0][0].data.totalAmount).toBe(180000);
  });
});
