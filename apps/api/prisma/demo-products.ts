import type { Prisma } from '@prisma/client';

// Preserve existing IDs, transactions, custom recipes and packaging when re-running the demo.
export async function seedDemoProducts(prisma: Prisma.TransactionClient) {
  const warehouse =
    (await prisma.warehouse.findFirst({
      where: { name: 'Gudang Utama', deletedAt: null },
    })) ??
    (await prisma.warehouse.create({
      data: { name: 'Gudang Utama', location: 'Pabrik Utama' },
    }));

  // ==================== UNITS ====================
  const unitNames = ['Karton', 'Kg', 'Pcs', 'Liter', 'Gram'];

  console.log('Creating units...');
  const unitMap: Record<string, string> = {};
  for (const name of unitNames) {
    const u = await prisma.unit.upsert({
      where: { name },
      create: { name },
      update: {},
    });
    unitMap[name] = u.id;
  }

  // ==================== CATEGORIES ====================
  const categoryNames = [
    'Barang Jadi',
    'Barang Setengah Jadi',
    'Bahan Baku',
    'Kemasan',
  ];

  console.log('Creating categories...');
  const categoryMap: Record<string, string> = {};
  for (const name of categoryNames) {
    const cat = await prisma.category.upsert({
      where: { name },
      create: { name },
      update: {},
    });
    categoryMap[name] = cat.id;
  }

  // Keep existing product IDs, stock and BOM links when upgrading older demo data.
  await prisma.product.updateMany({
    where: { name: 'Kecap Manis', category: { name: 'Bahan Tambahan' }, deletedAt: null },
    data: { categoryId: categoryMap['Bahan Baku'] },
  });

  // ==================== PRODUCTS (bahan/kemasan untuk PO + barang jadi) ====================
  console.log('Creating products...');

  const procurementRows: {
    name: string;
    category: string;
    unit: string;
    purchasePrice: number;
    salePrice?: number | null;
  }[] = [
    {
      name: 'Tepung Terigu',
      category: 'Bahan Baku',
      unit: 'Kg',
      purchasePrice: 12500,
    },
    {
      name: 'Cabe Merah',
      category: 'Bahan Baku',
      unit: 'Kg',
      purchasePrice: 35000,
    },
    {
      name: 'Bawang Putih',
      category: 'Bahan Baku',
      unit: 'Kg',
      purchasePrice: 42000,
    },
    { name: 'Tempe', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 18000 },
    { name: 'Garam', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 6000 },
    {
      name: 'Gula Pasir',
      category: 'Bahan Baku',
      unit: 'Kg',
      purchasePrice: 15000,
    },
    {
      name: 'Minyak Goreng',
      category: 'Bahan Baku',
      unit: 'Liter',
      purchasePrice: 18000,
    },
    {
      name: 'Kecap Manis',
      category: 'Bahan Baku',
      unit: 'Liter',
      purchasePrice: 48000,
    },
    {
      name: 'Plastik Klip Kemasan',
      category: 'Kemasan',
      unit: 'Pcs',
      purchasePrice: 850,
    },
    {
      name: 'Kardus Box',
      category: 'Kemasan',
      unit: 'Pcs',
      purchasePrice: 4500,
    },
  ];

  const semiFinishedRows = [
    {
      name: 'Krupuk Mentah',
      categoryId: categoryMap['Barang Setengah Jadi'],
      unitId: unitMap['Karton'],
      purchasePrice: 0,
      salePrice: null as number | null,
    },
  ];

  const finishedRows = [
    {
      name: 'Sambel Bawang',
      categoryId: categoryMap['Barang Jadi'],
      unitId: unitMap['Karton'],
      purchasePrice: 80000,
      salePrice: 120000,
      cartons: [
        {
          code: 'SB-12',
          grams: 200,
          packs: 12,
          price: 10000,
          width: 40,
          length: 30,
          height: 20,
        },
        {
          code: 'SB-24',
          grams: 100,
          packs: 24,
          price: 5000,
          width: 40,
          length: 30,
          height: 20,
        },
      ],
    },
    {
      name: 'Krupuk Tempe',
      categoryId: categoryMap['Barang Jadi'],
      unitId: unitMap['Karton'],
      purchasePrice: 60000,
      salePrice: 90000,
      cartons: [
        {
          code: 'KT-12',
          grams: 185,
          packs: 12,
          price: 7500,
          width: 52,
          length: 39,
          height: 36,
        },
        {
          code: 'KT-20',
          grams: 100,
          packs: 20,
          price: 4500,
          width: 52,
          length: 39,
          height: 36,
        },
      ],
    },
  ];

  const products: Record<string, string> = {};
  const stock: Record<string, number> = {
    'Plastik Klip Kemasan': 1200,
    'Kardus Box': 250,
  };
  const rows: Prisma.ProductUncheckedCreateInput[] = [
    ...procurementRows.map((row) => ({
      name: row.name,
      categoryId: categoryMap[row.category],
      unitId: unitMap[row.unit],
      purchasePrice: row.purchasePrice,
    })),
    ...semiFinishedRows,
    ...finishedRows,
  ];
  for (const row of rows) {
    const aliases: Record<string, string> = {
      'Krupuk Tempe': 'Kerupuk Tempe',
      'Sambel Bawang': 'Sambal Bawang',
    };
    const found = await prisma.product.findFirst({
      where: {
        name: aliases[row.name] ? { in: [row.name, aliases[row.name]] } : row.name,
        categoryId: row.categoryId,
        deletedAt: null,
      },
    });
    const product = found ?? (await prisma.product.create({ data: row }));
    if (
      found &&
      found.cartons == null &&
      row.cartons &&
      found.unitId === row.unitId
    ) {
      await prisma.product.update({
        where: { id: found.id },
        data: { cartons: row.cartons },
      });
    }
    products[row.name] = product.id;
    const isManufactured =
      row.categoryId === categoryMap['Barang Jadi'] ||
      row.categoryId === categoryMap['Barang Setengah Jadi'];
    const quantity = isManufactured ? 0 : (stock[row.name] ?? 40);
    const key = { productId: product.id, warehouseId: warehouse.id };
    await prisma.stock.upsert({
      where: { productId_warehouseId: key },
      update: {},
      create: { ...key, quantity },
    });
  }

  async function recipe(name: string, materials: Record<string, number>) {
    const productId = products[name];
    const bom = await prisma.billOfMaterials.upsert({
      where: { productId },
      create: { productId },
      update: {},
      include: { items: true },
    });
    if (!bom.items.length) {
      await prisma.bOMItem.createMany({
        data: Object.entries(materials).map(([material, quantity]) => ({
          bomId: bom.id,
          materialId: products[material],
          quantity,
        })),
      });
    }
  }

  await recipe('Sambel Bawang', {
    'Bawang Putih': 8,
    'Cabe Merah': 5,
    'Minyak Goreng': 4,
    Garam: 1,
    'Gula Pasir': 2,
    'Kecap Manis': 2,
    'Plastik Klip Kemasan': 120,
  });
  await recipe('Krupuk Mentah', {
    Tempe: 12,
    'Tepung Terigu': 6,
    'Minyak Goreng': 10,
    Garam: 1,
  });
  await recipe('Krupuk Tempe', {
    'Minyak Goreng': 3,
    'Krupuk Mentah': 1,
    'Kardus Box': 25,
  });
}
