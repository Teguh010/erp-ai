import { applyCartonWeight } from './carton-weight';
import { Injectable, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateWarehouseDto,
  UpdateWarehouseDto,
  CreateProductDto,
  UpdateProductDto,
  CreateCategoryDto,
  CreateUnitDto,
  CreateStockMovementDto,
  StockQueryDto,
  MovementType,
} from './dto';
import { PrismaTransactionClient } from '../../common/interfaces';
import {
  WarehouseNotFoundException,
  ProductNotFoundException,
  InsufficientStockException,
} from '../../common/exceptions';
import {
  CacheService,
  CachePrefix,
  CacheTTL,
} from '../cache/cache.service';
import {
  CursorPagination,
  CursorPaginatedResponse,
  SortOrder,
} from '../../common/pagination';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  // ==================== WAREHOUSE ====================
  async createWarehouse(dto: CreateWarehouseDto) {
    const warehouse = await this.prisma.warehouse.create({ data: dto });
    await this.cache.delByPrefix(CachePrefix.WAREHOUSES_LIST);
    return warehouse;
  }

  async getAllWarehouses() {
    return this.cache.getOrSet(
      CachePrefix.WAREHOUSES_LIST,
      async () => {
        return this.prisma.warehouse.findMany({
          include: {
            _count: { select: { stocks: true } },
          },
        });
      },
      CacheTTL.LONG,
    );
  }

  async getWarehouseById(id: string) {
    const cacheKey = `${CachePrefix.WAREHOUSE}${id}`;

    const warehouse = await this.cache.getOrSet(
      cacheKey,
      async () => {
        return this.prisma.warehouse.findUnique({
          where: { id },
          include: {
            stocks: {
              include: { product: true },
            },
          },
        });
      },
      CacheTTL.MEDIUM,
    );

    if (!warehouse) throw new WarehouseNotFoundException(id);
    return warehouse;
  }

  async updateWarehouse(id: string, dto: UpdateWarehouseDto) {
    await this.getWarehouseById(id);
    const warehouse = await this.prisma.warehouse.update({
      where: { id },
      data: dto,
    });
    await this.cache.invalidateWarehouse(id);
    return warehouse;
  }

  async deleteWarehouse(id: string) {
    await this.getWarehouseById(id);
    const warehouse = await this.prisma.warehouse.delete({ where: { id } });
    await this.cache.invalidateWarehouse(id);
    return warehouse;
  }

  // ==================== CATEGORY ====================
  async createCategory(dto: CreateCategoryDto) {
    const category = await this.prisma.category.create({ data: dto });
    await this.cache.del(CachePrefix.CATEGORIES_LIST);
    return category;
  }

  async getAllCategories() {
    return this.cache.getOrSet(
      CachePrefix.CATEGORIES_LIST,
      async () => {
        return this.prisma.category.findMany({
          include: { _count: { select: { products: true } } },
        });
      },
      CacheTTL.LONG,
    );
  }

  // ==================== UNIT ====================
  async createUnit(dto: CreateUnitDto) {
    return this.prisma.unit.create({ data: dto });
  }

  async getAllUnits() {
    return this.prisma.unit.findMany({ orderBy: { name: 'asc' } });
  }

  // ==================== PRODUCT ====================
  async createProduct(dto: CreateProductDto, actorId?: string) {
    const { priceNote, ...data } = dto;
    data.cartons?.forEach((carton) => applyCartonWeight(carton));
    const product = await this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({ data, include: { category: true, unit: true } });
      await tx.priceChange.create({
        data: {
          productId: created.id,
          price: created.purchasePrice,
          source: 'Awal',
          actorId,
          note: priceNote,
        },
      });
      return created;
    });
    await this.cache.delByPrefix(CachePrefix.PRODUCTS_LIST);
    return product;
  }

  async invalidatePrices(ids: string[]) {
    await Promise.all([...new Set(ids)].map((id) => this.cache.invalidateProduct(id)));
  }

  async getAllProducts(query: StockQueryDto) {
    const {
      page = 1,
      limit = 20,
      search,
      cursor,
      procurementItemsOnly,
      finishedGoodsOnly,
      semiFinishedGoodsOnly,
    } = query;

    if (cursor) {
      return this.getProductsWithCursor(
        cursor,
        limit,
        search,
        procurementItemsOnly,
        finishedGoodsOnly,
        semiFinishedGoodsOnly,
      );
    }

    const skip = (page - 1) * limit;
    const pFlag = procurementItemsOnly ? '1' : '0';
    const fFlag = finishedGoodsOnly ? '1' : '0';
    const sFlag = semiFinishedGoodsOnly ? '1' : '0';
    const cacheKey = `${CachePrefix.PRODUCTS_LIST}${page}:${limit}:${search || ''}:proc=${pFlag}:fin=${fFlag}:semi=${sFlag}`;

    return this.cache.getOrSet(
      cacheKey,
      async () => {
        const where = this.buildProductListWhere(
          search,
          procurementItemsOnly,
          finishedGoodsOnly,
          semiFinishedGoodsOnly,
        );

        const [products, total] = await Promise.all([
          this.prisma.product.findMany({
            where,
            skip,
            take: limit,
            include: {
              category: true,
              unit: true,
              stocks: {
                include: { warehouse: true },
              },
            },
            orderBy: { name: 'asc' },
          }),
          this.prisma.product.count({ where }),
        ]);

        return {
          data: products,
          meta: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
          },
        };
      },
      CacheTTL.SHORT,
    );
  }

  /**
   * Get products with cursor-based pagination
   */
  async getProductsWithCursor(
    cursor: string | undefined,
    limit: number = 20,
    search?: string,
    procurementItemsOnly?: boolean,
    finishedGoodsOnly?: boolean,
    semiFinishedGoodsOnly?: boolean,
  ) {
    const where = this.buildProductListWhere(
      search,
      procurementItemsOnly,
      finishedGoodsOnly,
      semiFinishedGoodsOnly,
    );
    const cursorQuery = CursorPagination.buildCursorQuery<{ id: string }>(cursor);

    const products = await this.prisma.product.findMany({
      where,
      ...cursorQuery,
      take: limit + 1,
      include: {
        category: true,
        unit: true,
        stocks: {
          include: { warehouse: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return CursorPagination.buildResult(products, limit);
  }

  /** Kategori yang boleh dibeli lewat PO (nama harus sama dengan seed). */
  private static readonly PROCUREMENT_CATEGORY_NAMES = [
    'Bahan Baku',
    'Bahan Tambahan',
    'Kemasan',
  ] as const;

  private buildProductListWhere(
    search?: string,
    procurementItemsOnly?: boolean,
    finishedGoodsOnly?: boolean,
    semiFinishedGoodsOnly?: boolean,
  ): Prisma.ProductWhereInput {
    const categoryFlags = [
      procurementItemsOnly,
      finishedGoodsOnly,
      semiFinishedGoodsOnly,
    ].filter(Boolean).length;
    if (categoryFlags > 1) {
      return { id: { in: [] } };
    }
    const parts: Prisma.ProductWhereInput[] = [];
    if (search?.trim()) {
      parts.push({ name: { contains: search.trim() } });
    }
    if (procurementItemsOnly) {
      parts.push({
        category: { name: { in: [...InventoryService.PROCUREMENT_CATEGORY_NAMES] } },
      });
    }
    if (finishedGoodsOnly) {
      parts.push({ category: { name: 'Barang Jadi' } });
    }
    if (semiFinishedGoodsOnly) {
      parts.push({ category: { name: 'Barang Setengah Jadi' } });
    }
    if (parts.length === 0) return {};
    if (parts.length === 1) return parts[0]!;
    return { AND: parts };
  }

  async getProductById(id: string) {
    const cacheKey = `${CachePrefix.PRODUCT}${id}`;

    const product = await this.cache.getOrSet(
      cacheKey,
      async () => {
        return this.prisma.product.findUnique({
          where: { id },
          include: {
            category: true,
            unit: true,
            stocks: { include: { warehouse: true } },
            bom: { include: { items: true } },
          },
        });
      },
      CacheTTL.MEDIUM,
    );

    if (!product) throw new ProductNotFoundException(id);
    return product;
  }

  async updateProduct(id: string, dto: UpdateProductDto, actorId?: string) {
    const { priceNote, ...data } = dto;
    data.cartons?.forEach((carton) => applyCartonWeight(carton));
    const product = await this.prisma.$transaction(async (tx) => {
      const old = await tx.product.findUnique({ where: { id } });
      if (!old) throw new ProductNotFoundException(id);
      const saved = await tx.product.update({
        where: { id, purchasePrice: old.purchasePrice },
        data,
        include: { category: true, unit: true },
      });
      if (saved.purchasePrice !== old.purchasePrice)
        await tx.priceChange.create({
          data: {
            productId: id,
            previous: old.purchasePrice,
            price: saved.purchasePrice,
            source: 'Manual',
            actorId,
            note: priceNote,
          },
        });
      return saved;
    });
    await this.cache.invalidateProduct(id);
    return product;
  }

  async deleteProduct(id: string) {
    await this.getProductById(id);
    const product = await this.prisma.product.delete({ where: { id } });
    await this.cache.invalidateProduct(id);
    return product;
  }

  // ==================== STOCK ====================
  async getStock(query: StockQueryDto) {
    const {
      warehouseId,
      productId,
      page = 1,
      limit = 20,
      procurementItemsOnly,
      finishedGoodsOnly,
      semiFinishedGoodsOnly,
      search,
    } = query;

    const stockCategoryFlags = [
      procurementItemsOnly,
      finishedGoodsOnly,
      semiFinishedGoodsOnly,
    ].filter(Boolean).length;
    if (stockCategoryFlags > 1) {
      return {
        data: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
        },
      };
    }

    const skip = (page - 1) * limit;

    const conditions: Prisma.StockWhereInput[] = [];
    if (warehouseId) conditions.push({ warehouseId });
    if (productId) conditions.push({ productId });
    if (search?.trim()) {
      conditions.push({ product: { name: { contains: search.trim() } } });
    }
    if (procurementItemsOnly) {
      conditions.push({
        product: {
          category: { name: { in: [...InventoryService.PROCUREMENT_CATEGORY_NAMES] } },
        },
      });
    }
    if (finishedGoodsOnly) {
      conditions.push({
        product: { category: { name: 'Barang Jadi' } },
      });
    }
    if (semiFinishedGoodsOnly) {
      conditions.push({
        product: { category: { name: 'Barang Setengah Jadi' } },
      });
    }

    const where: Prisma.StockWhereInput =
      conditions.length === 0
        ? {}
        : conditions.length === 1
          ? conditions[0]!
          : { AND: conditions };

    const [stocks, total] = await Promise.all([
      this.prisma.stock.findMany({
        where,
        skip,
        take: limit,
        include: {
          product: true,
          warehouse: true,
        },
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.stock.count({ where }),
    ]);

    return {
      data: stocks,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getLowStockItems(warehouseId?: string) {
    // minStockLevel has been removed — return empty for now
    return [];
  }

  // ==================== STOCK MOVEMENT ====================
  /**
   * Create stock movement with transaction support
   * @param dto Stock movement data
   * @param userId User performing the movement
   * @param tx Optional transaction client for cross-service transactions
   */
  async createStockMovement(
    dto: CreateStockMovementDto,
    userId: string,
    tx?: PrismaTransactionClient,
  ) {
    const { productId, warehouseId, type, quantity, referenceId } = dto;
    if (!userId) {
      throw new BadRequestException('User context required for stock movement');
    }

    // Use transaction client if provided, otherwise use prisma directly
    const client = tx || this.prisma;

    // Get or create stock record
    let stock = await client.stock.findUnique({
      where: {
        productId_warehouseId: { productId, warehouseId },
      },
    });

    if (!stock) {
      stock = await client.stock.create({
        data: {
          productId,
          warehouseId,
          quantity: 0,
          reservedQty: 0,
        },
      });
    }

    // Calculate new quantity based on movement type
    let newQuantity = stock.quantity;
    switch (type) {
      case MovementType.INBOUND:
      case MovementType.PRODUCTION_FINISH:
        newQuantity += quantity;
        break;
      case MovementType.OUTBOUND:
      case MovementType.PRODUCTION_USE:
        if (stock.quantity < quantity) {
          throw new InsufficientStockException(
            productId,
            stock.quantity,
            quantity,
            warehouseId,
          );
        }
        newQuantity -= quantity;
        break;
      case MovementType.ADJUSTMENT:
        newQuantity = quantity; // Direct set for adjustment
        break;
    }

    // If we have external transaction, don't wrap in another transaction
    if (tx) {
      const movement = await client.stockMovement.create({
        data: {
          product: { connect: { id: productId } },
          warehouse: { connect: { id: warehouseId } },
          user: { connect: { id: userId } },
          type,
          quantity,
          referenceId,
        },
        include: {
          product: true,
          warehouse: true,
        },
      });

      await client.stock.update({
        where: { id: stock.id },
        data: { quantity: newQuantity },
      });

      return movement;
    }

    // Create movement and update stock in transaction
    const [movement] = await this.prisma.$transaction([
      this.prisma.stockMovement.create({
        data: {
          product: { connect: { id: productId } },
          warehouse: { connect: { id: warehouseId } },
          user: { connect: { id: userId } },
          type,
          quantity,
          referenceId,
        },
        include: {
          product: true,
          warehouse: true,
        },
      }),
      this.prisma.stock.update({
        where: { id: stock.id },
        data: { quantity: newQuantity },
      }),
    ]);

    return movement;
  }

  async getStockMovements(productId?: string, warehouseId?: string) {
    const where: Prisma.StockMovementWhereInput = {};
    if (productId) where.productId = productId;
    if (warehouseId) where.warehouseId = warehouseId;

    return this.prisma.stockMovement.findMany({
      where,
      include: {
        product: true,
        warehouse: true,
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  // ==================== DASHBOARD STATS ====================
  async getDashboardStats() {
    const [
      totalProducts,
      totalWarehouses,
      lowStockCount,
      totalStockValue,
      recentMovements,
    ] = await Promise.all([
      this.prisma.product.count(),
      this.prisma.warehouse.count(),
      this.prisma.stock.count({
        where: {
          quantity: { lte: 0 },
        },
      }),
      this.prisma.stock.findMany({
        include: { product: true },
      }),
      this.prisma.stockMovement.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          product: { select: { name: true } },
          warehouse: { select: { name: true } },
        },
      }),
    ]);

    const stockValue = totalStockValue.reduce((acc, stock) => {
      return acc + stock.quantity * stock.product.purchasePrice;
    }, 0);

    return {
      totalProducts,
      totalWarehouses,
      lowStockCount,
      totalStockValue: stockValue,
      recentMovements,
    };
  }
}
