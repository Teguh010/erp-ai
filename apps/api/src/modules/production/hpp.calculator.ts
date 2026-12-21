import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export const SEMI_FINISHED_CATEGORY = 'Barang Setengah Jadi';
export const FINISHED_GOODS_CATEGORY = 'Barang Jadi';

export interface HppLineItem {
  materialId: string;
  materialName: string;
  categoryName: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  priceSource: 'purchase' | 'bom_standard';
}

export interface ProductHppResult {
  productId: string;
  productName: string;
  categoryName: string;
  unitCost: number;
  materialUnitCost: number;
  laborUnitCost: number;
  laborConfigured: boolean;
  warnings: string[];
  lines: HppLineItem[];
}

export function laborDailyRate(): number {
  const raw = process.env.LABOR_DAILY_RATE;
  if (raw == null || raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export async function laborUnitCostForDate(
  prisma: PrismaService,
  date: Date,
): Promise<{ laborUnitCost: number; laborConfigured: boolean; warning?: string }> {
  const rate = laborDailyRate();
  if (rate <= 0) {
    return { laborUnitCost: 0, laborConfigured: false };
  }

  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);

  const reports = await prisma.packagingReport.findMany({
    where: {
      date: {
        gte: dayStart,
        lte: dayEnd,
      },
    },
  });

  let totalLabor = 0;
  let totalHasil = 0;
  for (const r of reports) {
    totalLabor += (r.tenagaPerempuan + r.tenagaLaki) * rate;
    totalHasil += r.hasilPackaging;
  }

  if (totalHasil <= 0) {
    return {
      laborUnitCost: 0,
      laborConfigured: true,
      warning:
        'Tarif tenaga (LABOR_DAILY_RATE) aktif tetapi tidak ada laporan packaging pada tanggal ini.',
    };
  }

  return {
    laborUnitCost: totalLabor / totalHasil,
    laborConfigured: true,
  };
}

export async function computeProductStandardHpp(
  prisma: PrismaService,
  productId: string,
  options?: { includeLabor?: boolean; laborDate?: Date },
): Promise<ProductHppResult> {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      category: true,
      bom: {
        include: {
          items: {
            include: {
              material: { include: { category: true } },
            },
          },
        },
      },
    },
  });

  if (!product) {
    throw new BadRequestException('Produk tidak ditemukan');
  }

  const allowed = [SEMI_FINISHED_CATEGORY, FINISHED_GOODS_CATEGORY];
  if (!allowed.includes(product.category.name)) {
    throw new BadRequestException(
      'HPP hanya untuk kategori Barang Setengah Jadi atau Barang Jadi',
    );
  }

  if (!product.bom?.items?.length) {
    throw new BadRequestException(
      'Produk belum punya BOM. Tambahkan resep (BOM) untuk menghitung HPP.',
    );
  }

  const warnings: string[] = [];
  const ancestors = new Set([productId]);
  const lines: HppLineItem[] = [];
  let materialUnitCost = 0;

  for (const item of product.bom.items) {
    const { unitPrice, priceSource, lineWarnings } =
      await resolveMaterialUnitPrice(prisma, item.materialId, ancestors);
    warnings.push(...lineWarnings);

    const subtotal = item.quantity * unitPrice;
    materialUnitCost += subtotal;
    lines.push({
      materialId: item.materialId,
      materialName: item.material.name,
      categoryName: item.material.category.name,
      quantity: item.quantity,
      unitPrice,
      subtotal,
      priceSource,
    });
  }

  let laborUnitCost = 0;
  let laborConfigured = false;
  if (options?.includeLabor !== false && product.category.name === FINISHED_GOODS_CATEGORY) {
    const laborDate = options?.laborDate ?? new Date();
    const labor = await laborUnitCostForDate(prisma, laborDate);
    laborUnitCost = labor.laborUnitCost;
    laborConfigured = labor.laborConfigured;
    if (labor.warning) warnings.push(labor.warning);
    if (!laborConfigured) {
      warnings.push(
        'Komponen tenaga belum diisi. Set LABOR_DAILY_RATE (rupiah per orang per hari) di environment API.',
      );
    }
  }

  return {
    productId: product.id,
    productName: product.name,
    categoryName: product.category.name,
    unitCost: materialUnitCost + laborUnitCost,
    materialUnitCost,
    laborUnitCost,
    laborConfigured,
    warnings,
    lines,
  };
}

async function resolveMaterialUnitPrice(
  prisma: PrismaService,
  materialId: string,
  ancestors: ReadonlySet<string>,
): Promise<{
  unitPrice: number;
  priceSource: 'purchase' | 'bom_standard';
  lineWarnings: string[];
}> {
  const lineWarnings: string[] = [];

  if (ancestors.has(materialId)) {
    throw new BadRequestException('Resep BOM mengandung siklus bahan (circular BOM)');
  }


  const material = await prisma.product.findUnique({
    where: { id: materialId },
    include: {
      category: true,
      bom: {
        include: {
          items: {
            include: {
              material: { include: { category: true } },
            },
          },
        },
      },
    },
  });

  if (!material) {
    lineWarnings.push(`Bahan tidak ditemukan (id: ${materialId})`);
    return { unitPrice: 0, priceSource: 'purchase', lineWarnings };
  }

  if (material.category.name === SEMI_FINISHED_CATEGORY && material.bom?.items?.length) {
    let sum = 0;
    // Only ancestors on this branch form a cycle. Sibling recipes may share inputs.
    const childAncestors = new Set(ancestors).add(materialId);
    for (const item of material.bom.items) {
      const child = await resolveMaterialUnitPrice(
        prisma,
        item.materialId,
        childAncestors,
      );
      lineWarnings.push(...child.lineWarnings);
      sum += item.quantity * child.unitPrice;
    }
    return { unitPrice: sum, priceSource: 'bom_standard', lineWarnings };
  }

  const price = material.purchasePrice ?? 0;
  if (price <= 0) {
    lineWarnings.push(`Harga beli belum diisi untuk: ${material.name}`);
  }
  return { unitPrice: price, priceSource: 'purchase', lineWarnings };
}

/** Biaya bahan untuk satu unit output × qty order */
export async function computeOrderMaterialCosts(
  prisma: PrismaService,
  productId: string,
  orderQuantity: number,
): Promise<{
  materialCost: number;
  materialUnitCost: number;
  warnings: string[];
}> {
  const hpp = await computeProductStandardHpp(prisma, productId, {
    includeLabor: false,
  });
  const materialUnitCost = hpp.materialUnitCost;
  return {
    materialCost: materialUnitCost * orderQuantity,
    materialUnitCost,
    warnings: hpp.warnings,
  };
}