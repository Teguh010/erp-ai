import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import 'dotenv/config';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set');
}

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting seed (Pabrik Makanan Ringan)...');

  // ==================== ROLES ====================
  const roles = [
    { name: 'ADMIN', permissions: { all: true } },
    {
      name: 'WAREHOUSE_MANAGER',
      permissions: { inventory: true, stock: true },
    },
    {
      name: 'PRODUCTION_MANAGER',
      permissions: { production: true, bom: true },
    },
    {
      name: 'PROCUREMENT',
      permissions: { suppliers: true, purchaseOrders: true },
    },
    { name: 'ANALYST', permissions: { reports: true, ai: true } },
    { name: 'USER', permissions: { read: true } },
    {
      name: 'SUPER_ADMIN',
      permissions: { all: true, invoices: true },
    },
  ];

  console.log('Creating roles...');
  for (const role of roles) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { permissions: role.permissions },
      create: role,
    });
  }

  // ==================== USERS ====================
  const adminRole = await prisma.role.findUnique({ where: { name: 'ADMIN' } });
  const warehouseRole = await prisma.role.findUnique({
    where: { name: 'WAREHOUSE_MANAGER' },
  });
  const productionRole = await prisma.role.findUnique({
    where: { name: 'PRODUCTION_MANAGER' },
  });
  const superAdminRole = await prisma.role.findUnique({
    where: { name: 'SUPER_ADMIN' },
  });

  const users = [
    { email: 'admin@erp.com', fullName: 'System Admin', roleId: adminRole!.id },
    {
      email: 'warehouse@erp.com',
      fullName: 'Warehouse Manager',
      roleId: warehouseRole!.id,
    },
    {
      email: 'production@erp.com',
      fullName: 'Production Manager',
      roleId: productionRole!.id,
    },
    {
      email: 'superadmin@erp.com',
      fullName: 'Super Admin',
      roleId: superAdminRole!.id,
    },
  ];

  console.log('Creating users...');
  const hashedPassword = await bcrypt.hash('password123', 10);
  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: { passwordHash: hashedPassword },
      create: { ...user, passwordHash: hashedPassword },
    });
  }

  // ==================== WAREHOUSES ====================
  console.log('Clearing old warehouses...');
  await prisma.stockMovement.deleteMany({});
  await prisma.stock.deleteMany({});
  await prisma.warehouse.deleteMany({});

  const warehouses = [
    { name: 'Gudang Utama', location: 'Pabrik Utama' },
  ];

  console.log('Creating warehouse...');
  const warehouseMap: Record<string, string> = {};
  for (const wh of warehouses) {
    const warehouse = await prisma.warehouse.create({
      data: wh,
    });
    warehouseMap[wh.name] = warehouse.id;
  }
  const allWarehouses = await prisma.warehouse.findMany();
  allWarehouses.forEach((w) => (warehouseMap[w.name] = w.id));

  // ==================== CLEAR PRODUCT-RELATED DATA ====================
  console.log('Clearing existing product-related data...');
  await prisma.productionOrder.deleteMany({});
  await prisma.stockMovement.deleteMany({});
  await prisma.stock.deleteMany({});
  await prisma.bOMItem.deleteMany({});
  await prisma.billOfMaterials.deleteMany({});
  await prisma.purchaseOrderItem.deleteMany({});
  await prisma.purchaseOrder.deleteMany({});
  await prisma.salesOrderItem.deleteMany({});
  await prisma.salesOrder.deleteMany({});
  await prisma.product.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.unit.deleteMany({});

  // ==================== UNITS ====================
  const unitNames = ['Karton', 'Kg', 'Pcs', 'Liter', 'Gram'];

  console.log('Creating units...');
  const unitMap: Record<string, string> = {};
  for (const name of unitNames) {
    const u = await prisma.unit.create({ data: { name } });
    unitMap[name] = u.id;
  }

  // ==================== CATEGORIES ====================
  const categoryNames = [
    'Barang Jadi',
    'Barang Setengah Jadi',
    'Bahan Baku',
    'Bahan Tambahan',
    'Kemasan',
  ];

  console.log('Creating categories...');
  const categoryMap: Record<string, string> = {};
  for (const name of categoryNames) {
    const cat = await prisma.category.create({ data: { name } });
    categoryMap[name] = cat.id;
  }

  // ==================== PRODUCTS (bahan/kemasan untuk PO + barang jadi) ====================
  console.log('Creating products...');

  const procurementRows: {
    name: string;
    category: string;
    unit: string;
    purchasePrice: number;
    salePrice?: number | null;
  }[] = [
    { name: 'Tepung Terigu', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 12500 },
    { name: 'Cabe Merah', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 35000 },
    { name: 'Bawang Putih', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 42000 },
    { name: 'Tempe', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 18000 },
    { name: 'Garam', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 6000 },
    { name: 'Gula Pasir', category: 'Bahan Baku', unit: 'Kg', purchasePrice: 15000 },
    { name: 'Minyak Goreng', category: 'Bahan Baku', unit: 'Liter', purchasePrice: 18000 },
    { name: 'Kecap Manis', category: 'Bahan Tambahan', unit: 'Liter', purchasePrice: 48000 },
    { name: 'Plastik Klip Kemasan', category: 'Kemasan', unit: 'Pcs', purchasePrice: 850 },
    { name: 'Kardus Box', category: 'Kemasan', unit: 'Pcs', purchasePrice: 4500 },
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
    },
    {
      name: 'Krupuk Tempe',
      categoryId: categoryMap['Barang Jadi'],
      unitId: unitMap['Karton'],
      purchasePrice: 60000,
      salePrice: 90000,
    },
  ];

  const materialMap: Record<string, string> = {};
  for (const row of procurementRows) {
    const p = await prisma.product.create({
      data: {
        name: row.name,
        categoryId: categoryMap[row.category],
        unitId: unitMap[row.unit],
        purchasePrice: row.purchasePrice,
        salePrice: row.salePrice ?? null,
      },
    });
    materialMap[row.name] = p.id;
  }

  const semiMap: Record<string, string> = {};
  for (const row of semiFinishedRows) {
    const p = await prisma.product.create({ data: row });
    semiMap[row.name] = p.id;
  }

  const productMap: Record<string, string> = {};
  for (const row of finishedRows) {
    const p = await prisma.product.create({ data: row });
    productMap[row.name] = p.id;
  }

  // ==================== INITIAL STOCK ====================
  const gudangJadi = warehouseMap['Gudang Utama'] ?? allWarehouses[0]?.id;

  console.log('Creating initial stock...');
  if (gudangJadi) {
    const qtyRaw = 40;
    const qtyFinished = 100;
    for (const productId of Object.values(materialMap)) {
      await prisma.stock.create({
        data: { productId, warehouseId: gudangJadi, quantity: qtyRaw, reservedQty: 0 },
      });
    }
    for (const productId of Object.values(semiMap)) {
      await prisma.stock.create({
        data: { productId, warehouseId: gudangJadi, quantity: 20, reservedQty: 0 },
      });
    }
    for (const productId of Object.values(productMap)) {
      await prisma.stock.create({
        data: { productId, warehouseId: gudangJadi, quantity: qtyFinished, reservedQty: 0 },
      });
    }
  }

  // ==================== BOM ====================
  console.log('Creating BOM (resep → barang jadi)...');
  await prisma.billOfMaterials.create({
    data: {
      productId: productMap['Sambel Bawang']!,
      items: {
        create: [
          { materialId: materialMap['Bawang Putih']!, quantity: 8 },
          { materialId: materialMap['Cabe Merah']!, quantity: 5 },
          { materialId: materialMap['Minyak Goreng']!, quantity: 4 },
          { materialId: materialMap['Garam']!, quantity: 1 },
          { materialId: materialMap['Gula Pasir']!, quantity: 2 },
          { materialId: materialMap['Kecap Manis']!, quantity: 2 },
          { materialId: materialMap['Plastik Klip Kemasan']!, quantity: 120 },
        ],
      },
    },
  });

  await prisma.billOfMaterials.create({
    data: {
      productId: semiMap['Krupuk Mentah']!,
      items: {
        create: [
          { materialId: materialMap['Tempe']!, quantity: 12 },
          { materialId: materialMap['Tepung Terigu']!, quantity: 6 },
          { materialId: materialMap['Minyak Goreng']!, quantity: 10 },
          { materialId: materialMap['Garam']!, quantity: 1 },
        ],
      },
    },
  });

  await prisma.billOfMaterials.create({
    data: {
      productId: productMap['Krupuk Tempe']!,
      items: {
        create: [
          { materialId: semiMap['Krupuk Mentah']!, quantity: 1 },
          { materialId: materialMap['Minyak Goreng']!, quantity: 3 },
          { materialId: materialMap['Kardus Box']!, quantity: 25 },
        ],
      },
    },
  });

  // ==================== SUPPLIERS ====================
  const suppliers = [
    { name: 'PT Tepung Indo', contact: '+62-21-5551234', email: 'sales@tepungindo.co.id' },
    { name: 'CV Bumbu Nusantara', contact: '+62-21-5555678', email: 'order@bumbunusantara.id' },
    { name: 'UD Kemasan Sejahtera', contact: '+62-21-5559012', email: 'info@kemasansejahtera.co.id' },
  ];

  console.log('Creating suppliers...');
  for (const supplier of suppliers) {
    const existing = await prisma.supplier.findFirst({
      where: { email: supplier.email },
    });
    if (!existing) {
      await prisma.supplier.create({ data: supplier });
    }
  }

  // ==================== CUSTOMERS ====================
  console.log('Creating customers...');
  const customers = [
    { name: 'PT Maju Bersama', email: 'purchasing@majubersama.co.id', phone: '+62-21-7771234' },
    { name: 'CV Sukses Mandiri', email: 'order@suksesmandiri.com', phone: '+62-22-8881234' },
    { name: 'UD Jaya Abadi', email: 'info@jayaabadi.id', phone: '+62-31-9991234' },
  ];

  for (const customer of customers) {
    const existing = await prisma.customer.findFirst({
      where: { email: customer.email },
    });
    if (!existing) {
      await prisma.customer.create({ data: customer });
    }
  }

  // ==================== AI DOCUMENTS ====================
  console.log('Creating sample AI documents...');
  const sampleDocs = [
    {
      title: 'SOP Gudang Pabrik Makanan Ringan',
      content: `SOP Gudang - Pabrik Makanan Ringan

1. Penerimaan Bahan Baku
- Semua bahan dicek kondisi dan tanggal kadaluarsa
- Pencatatan stok maksimal 2 jam setelah barang diterima

2. Pengeluaran ke Produksi
- Surat permintaan produksi (BOM) wajib sebelum pengambilan bahan
- FIFO wajib untuk bahan yang punya tanggal kadaluarsa
- Satuan: Karton, Kg, Pcs, Liter sesuai master produk

3. Stok Barang Jadi
- Barang jadi setelah QC baru masuk gudang barang jadi
- Penyaluran ke distributor dalam satuan Karton`,
    },
  ];

  for (const doc of sampleDocs) {
    const existing = await prisma.aIDocument.findFirst({
      where: { title: doc.title },
    });
    if (!existing) {
      await prisma.aIDocument.create({ data: doc });
    }
  }

  console.log('');
  console.log('✅ Seed completed!');
  console.log('');
  console.log('📋 Akun tes:');
  console.log('   Admin: admin@erp.com / password123');
  console.log('   Gudang: warehouse@erp.com / password123');
  console.log('   Produksi: production@erp.com / password123');
  console.log('   Super Admin: superadmin@erp.com / password123');
  console.log('');
  console.log('📦 Barang jadi + Krupuk Mentah (setengah jadi) · BOM terisi · Invoice hanya Super Admin');
  console.log('');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
