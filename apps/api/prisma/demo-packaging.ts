import type { Prisma } from '@prisma/client';

export async function seedDemoPackaging(db: Prisma.TransactionClient, today = new Date()) {
  const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  if (await db.packagingReport.findFirst({ where: { date } })) return;
  return db.packagingReport.create({
    data: {
      date,
      aktivitas: '[DEMO] Pengemasan produk jadi (karton)',
      tenagaPerempuan: 2,
      tenagaLaki: 2,
      hasilPackaging: 100,
      hpp: 25, // Karton per orang, as in the packaging report form.
    },
  });
}
