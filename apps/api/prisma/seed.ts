import { seedWorkReports } from './demo-work-reports';
import { seedCustomerPO } from './demo-po';
import { seedDailyHpp } from './demo-daily-hpp';
import { seedDemoPackaging } from './demo-packaging';
import { seedDemoProducts } from './demo-products';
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
      update: {},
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
      update: {},
      create: { ...user, passwordHash: hashedPassword },
    });
  }

  await prisma.$transaction(async tx => {
    await seedDemoProducts(tx);
    await seedDailyHpp(tx);
  }, { timeout: 30000 });

  if (Number(process.env.LABOR_DAILY_RATE) > 0) {
    await seedDemoPackaging(prisma);
  }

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

  await prisma.$transaction(seedCustomerPO);
  await prisma.$transaction(seedWorkReports);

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
  console.log('📋 Akun tes (password awal untuk akun baru):');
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
