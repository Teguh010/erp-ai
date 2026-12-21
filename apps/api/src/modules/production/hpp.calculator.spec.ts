import {
  computeProductStandardHpp,
  FINISHED_GOODS_CATEGORY,
  SEMI_FINISHED_CATEGORY,
} from './hpp.calculator';
import { PrismaService } from '../../database/prisma.service';

function fixture(top: string[], nested: string[]) {
  const oil = {
    id: 'oil',
    name: 'Minyak Goreng',
    category: { name: 'Bahan Baku' },
    purchasePrice: 18000,
  };
  const raw = {
    id: 'raw',
    name: 'Krupuk Mentah',
    category: { name: SEMI_FINISHED_CATEGORY },
  };
  const items = (ids: string[]) =>
    ids.map((materialId) => ({
      materialId,
      material: materialId === 'oil' ? oil : raw,
      quantity: 1,
    }));
  const products = {
    oil,
    raw: { ...raw, bom: { items: items(nested) } },
    finished: {
      id: 'finished',
      name: 'Krupuk Tempe',
      category: { name: FINISHED_GOODS_CATEGORY },
      bom: { items: items(top) },
    },
  };
  const prisma = {
    product: {
      findUnique: async ({ where }: { where: { id: keyof typeof products } }) =>
        products[where.id],
    },
  } as unknown as PrismaService;
  return computeProductStandardHpp(prisma, 'finished', { includeLabor: false });
}

describe('Standard HPP traversal', () => {
  it.each([
    ['oil', 'raw'],
    ['raw', 'oil'],
  ])('counts shared oil in both stages (%s then %s)', async (a, b) => {
    const hpp = await fixture([a, b], ['oil']);
    expect(hpp.unitCost).toBe(36000);
    expect(hpp.warnings).toEqual([]);
  });

  it('still rejects direct and indirect cycles', async () => {
    await expect(fixture(['raw'], ['raw'])).rejects.toThrow('circular BOM');
    await expect(fixture(['raw'], ['finished'])).rejects.toThrow(
      'circular BOM',
    );
  });
});
