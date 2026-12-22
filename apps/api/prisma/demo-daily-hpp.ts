import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

// Historical cost snapshots for the demo report. Never post inventory movements.
export async function seedDailyHpp(
  db: Prisma.TransactionClient,
  now = new Date(),
) {
  const series = [
    {
      name: 'Krupuk Tempe',
      costs: [75000, 94000, 90000, 81000, 85000, 97000, 78000],
    },
    {
      name: 'Sambel Bawang',
      costs: [128000, 112000, 118000, 125000, 109000, 120000, 114000],
    },
    {
      name: 'Krupuk Mentah',
      costs: [54000, 52000, 53500, 51000, 50000, 53000, 51500],
    },
  ];
  const rows: Prisma.ProductionOrderCreateManyInput[] = [];
  for (const [index, { name, costs }] of series.entries()) {
    const product = await db.product.findFirst({
      where: {
        name,
        deletedAt: null,
        unit: { name: 'Karton' },
        category: {
          name:
            name === 'Krupuk Mentah' ? 'Barang Setengah Jadi' : 'Barang Jadi',
        },
      },
      select: { bom: { select: { id: true } } },
    });
    const bomId = product?.bom?.id;
    if (!bomId) throw new Error('BOM demo belum tersedia untuk ' + name);
    for (const [daysAgo, firstCost] of costs.entries()) {
      const day = new Date(now);
      day.setUTCDate(now.getUTCDate() - daysAgo);
      const date = day.toISOString().slice(0, 10);
      // Two runs on the same day illustrate a weighted average: 30 × 75k + 70 × 85k.
      const batches =
        index === 0
          ? [
              [30, firstCost],
              [70, firstCost + 10000],
            ]
          : [[index === 1 ? 60 + daysAgo * 5 : 100, firstCost]];
      for (const [batch, [quantity, hppUnit]] of batches.entries()) {
        const completedDate = new Date(
          Math.min(
            now.getTime(),
            Date.parse(date + (batch ? 'T06:00Z' : 'T02:00Z')),
          ),
        );
        const laborCost = index === 2 ? 0 : 4000 * quantity;
        const hppTotal = hppUnit * quantity;
        const id = createHash('sha256')
          .update('demo-hpp:' + bomId + ':' + date + ':' + batch)
          .digest('hex');
        rows.push({
          id,
          bomId,
          quantity,
          status: 'COMPLETED',
          completedDate,
          scheduledDate: completedDate,
          createdAt: completedDate,
          notes: '[DEMO HPP] Simulasi biaya historis tanpa mutasi stok',
          materialCost: hppTotal - laborCost,
          laborCost,
          hppUnit,
          hppTotal,
        });
      }
    }
  }
  return db.productionOrder.createMany({ data: rows, skipDuplicates: true });
}
