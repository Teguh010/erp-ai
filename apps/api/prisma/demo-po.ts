import type { Prisma } from '@prisma/client';

export async function seedCustomerPO(db: Prisma.TransactionClient) {
  const existing = await db.customerPO.findUnique({ where: { number: '60' } });
  if (existing) return existing.id;
  const name = 'INKO TRADING. Co. Ltd';
  const customer =
    (await db.customer.findFirst({ where: { name, deletedAt: null } })) ??
    (await db.customer.create({ data: { name, phone: '+82 (0)55-344-0119' } }));
  const issuer = {
    name: 'PT. PANEN ARTO LANCAR',
    address:
      'Dusun Jarak, Village/Subdistrict Jarakkulon, District Jogoroto,\nRegency Jombang, Province East Java 61485',
    logo: '',
    signer: 'M. Haris Setiawan',
  };
  await db.exportCompany.upsert({
    where: { name: issuer.name },
    update: {},
    create: { name: issuer.name, profile: issuer },
  });
  // PO 60 supplies no confirmed gross weights or best-before dates.
  const samples: [string, number, number, number, number, number][] = [
    ['Kerupuk Bawang Rambak', 200, 14, 230, 248, 259000],
    ['Kerupuk Gurih Super', 185, 12, 250, 245, 300000],
    ['Melinjo Cuplis', 250, 20, 100, 93, 500000],
    ['Kerupuk Kentang Super', 185, 12, 200, 206, 252000],
    ['Keripik Pisang', 190, 24, 170, 98, 156000],
    ['Sambal Mangga', 150, 20, 50, 0, 220000],
  ];
  const lines = samples.map(
    ([description, grams, packs, ordered, actual, price], i) => ({
      description,
      ordered,
      actual,
      shipped: ordered,
      carton: {
        code: '',
        grams,
        packs,
        price: price / packs,
        width: i === 5 ? 29.5 : 52,
        length: i === 5 ? 25 : 39,
        height: i === 5 ? 10 : 36,
      },
    }),
  );
  const po = await db.customerPO.create({
    data: {
      number: '60',
      invoiceNo: 'ITPAL-060/PAL.1512/2026',
      customerId: customer.id,
      payload: {
        date: '2026-12-15',
        customerName: name,
        issuer,
        lines,
        shipment: {
          consignee: name,
          address:
            '57, Gasan-Ro, Hallim-Myeon, Gimhae-si\nGyeongsangnam-do, 50849, Republic of Korea',
          phone: '+82 (0)55-344-0119',
          notify: 'As Consignee',
          date: '2026-12-24',
          loading: 'Surabaya, Indonesia',
          port: 'Busan, South Korea',
          destination: 'Korea',
          container: '1 × 40HQ (Dry)',
        },
      },
    },
  });
  return po.id;
}
