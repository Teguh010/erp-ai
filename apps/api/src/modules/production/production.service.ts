import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import {
  CreateBOMDto,
  UpdateBOMDto,
  CreateProductionOrderDto,
  UpdateProductionOrderDto,
  ProductionStatus,
  CreateSupplierDto,
  UpdateSupplierDto,
  CreatePurchaseOrderDto,
  UpdatePurchaseOrderStatusDto,
  POStatus,
  CreatePackagingReportDto,
  UpdatePackagingReportDto,
} from './dto';
import { MovementType } from '../inventory/dto';
import {
  BOMExistsException,
  BOMNotFoundException,
  ProductionOrderNotFoundException,
  InvalidProductionStatusException,
  SupplierNotFoundException,
  PurchaseOrderNotFoundException,
} from '../../common/exceptions';
import {
  computeOrderMaterialCosts,
  computeProductStandardHpp,
  FINISHED_GOODS_CATEGORY,
  laborUnitCostForDate,
} from './hpp.calculator';
import { ProductionStatus as PrismaProductionStatus } from '@prisma/client';

@Injectable()
export class ProductionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  // ==================== BILL OF MATERIALS ====================
  async createBOM(dto: CreateBOMDto) {
    const { productId, items } = dto;

    // Check if product exists and doesn't already have a BOM
    const existing = await this.prisma.billOfMaterials.findUnique({
      where: { productId },
    });
    if (existing) {
      throw new BOMExistsException(productId);
    }

    return this.prisma.billOfMaterials.create({
      data: {
        productId,
        items: {
          create: items.map((item) => ({
            materialId: item.materialId,
            quantity: item.quantity,
          })),
        },
      },
      include: {
        product: true,
        items: true,
      },
    });
  }

  async getAllBOMs() {
    return this.prisma.billOfMaterials.findMany({
      include: {
        product: true,
        items: { include: { material: true } },
        _count: { select: { productionOrders: true } },
      },
    });
  }

  async getBOMById(id: string) {
    const bom = await this.prisma.billOfMaterials.findUnique({
      where: { id },
      include: {
        product: true,
        items: { include: { material: true } },
        productionOrders: true,
      },
    });
    if (!bom) throw new BOMNotFoundException(id);
    return bom;
  }

  async updateBOM(id: string, dto: UpdateBOMDto) {
    await this.getBOMById(id);

    // Use transaction to atomically delete existing items and create new ones
    if (dto.items) {
      await this.prisma.$transaction(async (tx) => {
        await tx.bOMItem.deleteMany({ where: { bomId: id } });
        await tx.bOMItem.createMany({
          data: dto.items!.map((item) => ({
            bomId: id,
            materialId: item.materialId,
            quantity: item.quantity,
          })),
        });
      });
    }

    return this.getBOMById(id);
  }

  async deleteBOM(id: string) {
    await this.getBOMById(id);
    await this.prisma.$transaction([
      this.prisma.productionOrder.deleteMany({ where: { bomId: id } }),
      this.prisma.bOMItem.deleteMany({ where: { bomId: id } }),
      this.prisma.billOfMaterials.delete({ where: { id } }),
    ]);
    return { id, deleted: true };
  }

  /** Hapus satu material dari BOM (satu BOMItem) */
  async deleteBOMItem(itemId: string) {
    const item = await this.prisma.bOMItem.findUnique({
      where: { id: itemId },
      include: { bom: true },
    });
    if (!item) throw new NotFoundException('BOM item not found');
    await this.prisma.bOMItem.delete({ where: { id: itemId } });
    return this.getBOMById(item.bomId);
  }

  // ==================== PRODUCTION ORDER ====================
  async createProductionOrder(dto: CreateProductionOrderDto) {
    const { bomId, quantity, scheduledDate } = dto;

    if (scheduledDate && dto.plannedEndDate && new Date(dto.plannedEndDate) < new Date(scheduledDate)) {
      throw new BadRequestException('Tanggal selesai mendahului tanggal mulai');
    }

    // Verify BOM exists
    await this.getBOMById(bomId);

    return this.prisma.productionOrder.create({
      data: {
        bomId,
        quantity,
        plannedEndDate: dto.plannedEndDate ? new Date(dto.plannedEndDate) : null,
        notes: dto.notes,
        scheduledDate: scheduledDate ? new Date(scheduledDate) : null,
      },
      include: {
        bom: {
          include: { product: true, items: true },
        },
      },
    });
  }

  async getAllProductionOrders() {
    return this.prisma.productionOrder.findMany({
      include: {
        bom: {
          include: { product: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getProductionOrderById(id: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id },
      include: {
        bom: {
          include: { product: true, items: true },
        },
      },
    });
    if (!order) throw new ProductionOrderNotFoundException(id);
    return order;
  }

  async updateProductionOrder(id: string, dto: UpdateProductionOrderDto) {
    await this.getProductionOrderById(id);

    const data: Prisma.ProductionOrderUpdateInput = { ...dto };
    if (dto.scheduledDate) {
      data.scheduledDate = new Date(dto.scheduledDate);
    }
    if (dto.status === ProductionStatus.COMPLETED) {
      data.completedDate = new Date();
    }

    return this.prisma.productionOrder.update({
      where: { id },
      data,
      include: {
        bom: { include: { product: true } },
      },
    });
  }

  async startProduction(orderId: string, warehouseId: string, userId: string) {
    const order = await this.getProductionOrderById(orderId);

    if (order.status !== 'PENDING') {
      throw new InvalidProductionStatusException(
        order.status,
        'PENDING',
        'start production',
      );
    }

    // Use interactive transaction for atomic material consumption
    return this.prisma.$transaction(async (tx) => {
      // Consume materials from warehouse within transaction
      for (const item of order.bom.items) {
        await this.inventoryService.createStockMovement(
          {
            productId: item.materialId,
            warehouseId,
            type: MovementType.PRODUCTION_USE,
            quantity: item.quantity * order.quantity,
            referenceId: order.id,
          },
          userId,
          tx,
        );
      }

      return tx.productionOrder.update({
        where: { id: orderId },
        data: { status: 'IN_PROGRESS' },
        include: { bom: { include: { product: true } } },
      });
    });
  }

  async completeProduction(
    orderId: string,
    warehouseId: string,
    userId: string,
  ) {
    const order = await this.getProductionOrderById(orderId);

    if (order.status !== 'IN_PROGRESS') {
      throw new InvalidProductionStatusException(
        order.status,
        'IN_PROGRESS',
        'complete production',
      );
    }

    const completedDate = new Date();
    const productId = order.bom.productId;
    const { materialCost } = await computeOrderMaterialCosts(
      this.prisma,
      productId,
      order.quantity,
    );

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { category: true },
    });
    let laborCost = 0;
    if (product?.category.name === FINISHED_GOODS_CATEGORY) {
      const labor = await laborUnitCostForDate(this.prisma, completedDate);
      laborCost = labor.laborUnitCost * order.quantity;
    }

    const hppTotal = materialCost + laborCost;
    const hppUnit = order.quantity > 0 ? hppTotal / order.quantity : 0;

    // Use interactive transaction for atomic product addition
    return this.prisma.$transaction(async (tx) => {
      // Add finished product to warehouse within transaction
      await this.inventoryService.createStockMovement(
        {
          productId: order.bom.productId,
          warehouseId,
          type: MovementType.PRODUCTION_FINISH,
          quantity: order.quantity,
          referenceId: order.id,
        },
        userId,
        tx,
      );

      return tx.productionOrder.update({
        where: { id: orderId },
        data: {
          status: 'COMPLETED',
          completedDate,
          materialCost,
          laborCost,
          hppUnit,
          hppTotal,
        },
        include: { bom: { include: { product: true } } },
      });
    });
  }

  async getProductHpp(productId: string) {
    return computeProductStandardHpp(this.prisma, productId, {
      includeLabor: true,
      laborDate: new Date(),
    });
  }

  async getDailyHppReport(params: {
    from?: string;
    to?: string;
    productId?: string;
  }) {
    const where: Prisma.ProductionOrderWhereInput = {
      status: PrismaProductionStatus.COMPLETED,
      completedDate: { not: null },
    };

    if (params.productId) {
      where.bom = { productId: params.productId };
    }

    if (params.from || params.to) {
      where.completedDate = {};
      if (params.from) {
        (where.completedDate as Prisma.DateTimeFilter).gte = new Date(params.from);
      }
      if (params.to) {
        const end = new Date(params.to);
        end.setHours(23, 59, 59, 999);
        (where.completedDate as Prisma.DateTimeFilter).lte = end;
      }
    }

    const orders = await this.prisma.productionOrder.findMany({
      where,
      include: {
        bom: {
          include: {
            product: { include: { category: true } },
          },
        },
      },
      orderBy: { completedDate: 'desc' },
    });

    type RowKey = string;
    const grouped = new Map<
      RowKey,
      {
        date: string;
        productId: string;
        productName: string;
        demo: boolean;
        totalQty: number;
        totalHpp: number;
        salePrice: number | null;
        orders: { id: string; quantity: number; hppUnit: number }[];
      }
    >();

    for (const o of orders) {
      if (!o.completedDate) continue;
      const product = o.bom.product;
      const day = o.completedDate.toISOString().slice(0, 10);
      const demo = o.notes?.startsWith('[DEMO HPP]') ?? false;
      const key = `${day}:${product.id}:${demo}`;
      const cur = grouped.get(key) ?? {
        date: day,
        demo,
        productId: product.id,
        productName: product.name,
        totalQty: 0,
        totalHpp: 0,
        salePrice: product.salePrice,
        orders: [],
      };
      cur.totalQty += o.quantity;
      cur.totalHpp += o.hppTotal;
      cur.orders.push({ id: o.id, quantity: o.quantity, hppUnit: o.hppUnit });
      grouped.set(key, cur);
    }

    return Array.from(grouped.values())
      .map((row) => {
        const hppHarian = row.totalQty > 0 ? row.totalHpp / row.totalQty : 0;
        const salePrice = row.salePrice;
        const selisih =
          salePrice != null && salePrice > 0 ? salePrice - hppHarian : null;
        return {
          ...row,
          hppHarian,
          salePrice,
          selisih,
          relevan: selisih != null ? selisih >= 0 : null,
          salePriceMissing: salePrice == null || salePrice <= 0,
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  // ==================== SUPPLIER ====================
  async createSupplier(dto: CreateSupplierDto) {
    return this.prisma.supplier.create({ data: dto });
  }

  async getAllSuppliers() {
    return this.prisma.supplier.findMany({
      include: { _count: { select: { orders: true } } },
    });
  }

  async getSupplierById(id: string) {
    const supplier = await this.prisma.supplier.findUnique({
      where: { id },
      include: { orders: true },
    });
    if (!supplier) throw new SupplierNotFoundException(id);
    return supplier;
  }

  async updateSupplier(id: string, dto: UpdateSupplierDto) {
    await this.getSupplierById(id);
    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async deleteSupplier(id: string) {
    await this.getSupplierById(id);
    return this.prisma.supplier.delete({ where: { id } });
  }

  // ==================== PURCHASE ORDER ====================
  async createPurchaseOrder(dto: CreatePurchaseOrderDto) {
    const { supplierId, items, title, expectedDeliveryDate, notes } = dto;

    if (items.some(item => item.quantity * item.unitsPerCarton > 2147483647)) {
      throw new BadRequestException('Jumlah stok melebihi batas');
    }
    const totalAmount = items.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0,
    );

    return this.prisma.purchaseOrder.create({
      data: {
        supplierId,
        totalAmount,
        title: title ?? null,
        expectedDeliveryDate: expectedDeliveryDate ? new Date(expectedDeliveryDate) : null,
        notes: notes ?? null,
        items: {
          create: items.map((item) => {
            const derivedVolAll =
              item.volumePerCartonM3 != null ? item.quantity * item.volumePerCartonM3 : null;
            const volumeAllCartonM3 =
              item.volumeAllCartonM3 != null ? item.volumeAllCartonM3 : derivedVolAll;

            return {
              productId: item.productId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              unitsPerCarton: item.unitsPerCarton,
              volumePerCartonM3: item.volumePerCartonM3 ?? null,
              volumeAllCartonM3,
            };
          }),
        },
      },
      include: {
        supplier: true,
        items: { include: { product: { include: { unit: true } } } },
      },
    });
  }

  async getAllPurchaseOrders() {
    return this.prisma.purchaseOrder.findMany({
      include: {
        supplier: true,
        items: { include: { product: { include: { unit: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPurchaseOrderById(id: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        items: { include: { product: { include: { unit: true } } } },
      },
    });
    if (!po) throw new PurchaseOrderNotFoundException(id);
    return po;
  }

  async updatePurchaseOrderStatus(
    id: string,
    dto: UpdatePurchaseOrderStatusDto,
    warehouseId?: string,
    userId?: string,
  ) {
    const po = await this.getPurchaseOrderById(id);

    if (po.status === POStatus.RECEIVED) {
      throw new BadRequestException('PO sudah diterima');
    }
    if (dto.status === POStatus.RECEIVED) {
      if (!warehouseId || !userId) throw new BadRequestException('Gudang dan pengguna wajib diisi');
      return this.prisma.$transaction(async (tx) => {
        // Claim this status transition before posting inventory, even on concurrent receipts.
        const received = await tx.purchaseOrder.update({
          where: { id, status: po.status },
          data: { status: dto.status },
          include: { supplier: true, items: { include: { product: { include: { unit: true } } } } },
        });
        for (const item of po.items) {
          await this.inventoryService.createStockMovement(
            {
              productId: item.productId,
              warehouseId,
              type: MovementType.INBOUND,
              quantity: item.quantity * item.unitsPerCarton,
              referenceId: po.id,
            },
            userId,
            tx,
          );
        }

        return received;
      });
    }

    return this.prisma.purchaseOrder.update({
      where: { id, status: po.status },
      data: { status: dto.status },
      include: { supplier: true, items: { include: { product: { include: { unit: true } } } } },
    });
  }

  // ==================== LAPORAN PACKAGING ====================
  async createPackagingReport(dto: CreatePackagingReportDto) {
    return this.prisma.packagingReport.create({
      data: {
        date: new Date(dto.date),
        aktivitas: dto.aktivitas,
        tenagaPerempuan: dto.tenagaPerempuan ?? 0,
        tenagaLaki: dto.tenagaLaki ?? 0,
        hasilPackaging: dto.hasilPackaging ?? 0,
        hpp: dto.hpp ?? 0,
      },
    });
  }

  async getAllPackagingReports(params?: { from?: string; to?: string }) {
    const where: Prisma.PackagingReportWhereInput = {};
    if (params?.from || params?.to) {
      where.date = {};
      if (params.from) where.date.gte = new Date(params.from);
      if (params.to) where.date.lte = new Date(params.to);
    }
    return this.prisma.packagingReport.findMany({
      where,
      orderBy: { date: 'desc' },
    });
  }

  async getPackagingReportById(id: string) {
    const report = await this.prisma.packagingReport.findUnique({
      where: { id },
    });
    if (!report) throw new NotFoundException('Packaging report not found');
    return report;
  }

  async updatePackagingReport(id: string, dto: UpdatePackagingReportDto) {
    await this.getPackagingReportById(id);
    const data: Prisma.PackagingReportUpdateInput = { ...dto };
    if (dto.date) data.date = new Date(dto.date);
    return this.prisma.packagingReport.update({
      where: { id },
      data,
    });
  }

  async deletePackagingReport(id: string) {
    await this.getPackagingReportById(id);
    return this.prisma.packagingReport.delete({ where: { id } });
  }
}
