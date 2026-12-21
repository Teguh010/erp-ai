import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { MovementType } from '../inventory/dto';
import { InventoryService } from '../inventory/inventory.service';
import {
  CreateSalesOrderDto,
  UpdateSalesOrderStatusDto,
  CreateCustomerDto,
  PatchSalesOrderMilestonesDto,
  CreateInvoiceDto,
  UpdateInvoiceDto,
} from './dto/sales.dto';
import { InvoiceStatus, SalesOrderStatus } from '@prisma/client';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async createCustomer(data: CreateCustomerDto) {
    return this.prisma.customer.create({ data });
  }

  async getAllCustomers() {
    return this.prisma.customer.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSalesOrders() {
    return this.prisma.salesOrder.findMany({
      include: {
        customer: true,
        items: {
          include: { product: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getSalesOrderById(id: string) {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: { product: true },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Sales Order ${id} not found`);
    }

    return order;
  }

  async createSalesOrder(data: CreateSalesOrderDto) {
    // Calculate total amount
    const totalAmount = data.items.reduce(
      (sum, item) => sum + item.quantity * item.price,
      0,
    );

    return this.prisma.salesOrder.create({
      data: {
        customerId: data.customerId,
        totalAmount,
        expectedDeliveryDate: data.expectedDeliveryDate
          ? new Date(data.expectedDeliveryDate)
          : null,
        items: {
          create: data.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
          })),
        },
      },
      include: { customer: true, items: true },
    });
  }

  async updateSalesOrderStatus(
    id: string,
    updateDto: UpdateSalesOrderStatusDto,
    userId: string,
  ) {
    const order = await this.getSalesOrderById(id);

    // If changing to SHIPPED and previously not SHIPPED/COMPLETED
    if (
      updateDto.status === SalesOrderStatus.SHIPPED &&
      order.status !== SalesOrderStatus.SHIPPED &&
      order.status !== SalesOrderStatus.COMPLETED
    ) {
      // Find the Gudang Utama or fallback
      const warehouses = await this.prisma.warehouse.findMany();
      if (warehouses.length === 0) {
        throw new BadRequestException(
          'No warehouse found to deduct stock from',
        );
      }
      const warehouseId = warehouses[0].id;

      // Deduct stock via inventory service
      for (const item of order.items) {
        await this.inventoryService.createStockMovement(
          {
            productId: item.productId,
            warehouseId,
            type: MovementType.OUTBOUND,
            quantity: item.quantity,
            referenceId: `SO-${order.id.substring(0, 8).toUpperCase()}`,
          },
          userId,
        );
      }
    }

    const dataToUpdate: any = { status: updateDto.status };

    if (updateDto.shippingDate) {
      dataToUpdate.shippingDate = new Date(updateDto.shippingDate);
    }
    if (updateDto.receivedDate) {
      dataToUpdate.receivedDate = new Date(updateDto.receivedDate);
    }
    if (updateDto.productReviewDate) {
      dataToUpdate.productReviewDate = new Date(updateDto.productReviewDate);
    }
    if (updateDto.poReceivedDate) {
      dataToUpdate.poReceivedDate = new Date(updateDto.poReceivedDate);
    }

    return this.prisma.salesOrder.update({
      where: { id },
      data: dataToUpdate,
      include: {
        customer: true,
        items: { include: { product: true } },
      },
    });
  }

  async patchSalesOrderMilestones(
    id: string,
    dto: PatchSalesOrderMilestonesDto,
  ) {
    await this.getSalesOrderById(id);

    const hasAny = [
      dto.shippingDate,
      dto.receivedDate,
      dto.productReviewDate,
      dto.poReceivedDate,
      dto.expectedDeliveryDate,
    ].some((v) => v !== undefined);

    if (!hasAny) {
      throw new BadRequestException('At least one field must be provided');
    }

    const data: Record<string, Date | null> = {};
    if (dto.expectedDeliveryDate !== undefined) {
      data.expectedDeliveryDate =
        dto.expectedDeliveryDate === null || dto.expectedDeliveryDate === ''
          ? null
          : new Date(dto.expectedDeliveryDate);
    }
    if (dto.shippingDate !== undefined) {
      data.shippingDate = new Date(dto.shippingDate);
    }
    if (dto.receivedDate !== undefined) {
      data.receivedDate = new Date(dto.receivedDate);
    }
    if (dto.productReviewDate !== undefined) {
      data.productReviewDate = new Date(dto.productReviewDate);
    }
    if (dto.poReceivedDate !== undefined) {
      data.poReceivedDate = new Date(dto.poReceivedDate);
    }

    return this.prisma.salesOrder.update({
      where: { id },
      data,
      include: { customer: true, items: { include: { product: true } } },
    });
  }

  private async nextInvoiceNumber(proforma: boolean): Promise<string> {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const prefix = (proforma ? 'PI-' : 'INV-') + date + '-';
    const last = await this.prisma.invoice.findFirst({
      where: { number: { startsWith: prefix } },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const next = last ? Number(last.number.slice(prefix.length)) + 1 : 1;
    return prefix + String(next).padStart(5, '0');
  }

  private async invoiceLines(
    items: CreateInvoiceDto['items'],
    proforma: boolean,
  ) {
    const products = await this.prisma.product.findMany({
      where: { id: { in: items.map((i) => i.productId) }, deletedAt: null },
      select: { id: true, name: true, cartons: true },
    });
    return items.map((item, position) => {
      const product = products.find((p) => p.id === item.productId);
      if (!product) throw new BadRequestException('Produk tidak tersedia');
      const { carton, quantity } = item;
      if (Boolean(carton) !== proforma) {
        throw new BadRequestException('Kemasan wajib untuk proforma saja');
      }
      if (carton) {
        // Price may be negotiated. The other fields must still match a master variant.
        const match =
          Array.isArray(product.cartons) &&
          product.cartons.some(
            (c) =>
              c &&
              typeof c === 'object' &&
              !Array.isArray(c) &&
              ['code', 'packs', 'grams', 'width', 'length', 'height'].every(
                (k) => c[k] === carton[k],
              ),
          );
        if (!match)
          throw new BadRequestException(
            'Kemasan berubah. Muat ulang lalu pilih kembali produk.',
          );
      }
      const unitPrice = carton ? carton.price * carton.packs : item.unitPrice;
      return {
        position,
        productId: product.id,
        description: product.name,
        quantity,
        unitPrice,
        subtotal: quantity * unitPrice,
        carton: carton ? { ...carton } : undefined,
      };
    });
  }

  async createInvoice(dto: CreateInvoiceDto) {
    if (dto.proforma && !dto.issuer)
      throw new BadRequestException('Pilih PT penerbit.');
    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    if (!customer) {
      throw new NotFoundException(`Customer ${dto.customerId} not found`);
    }

    if (dto.salesOrderId) {
      await this.getSalesOrderById(dto.salesOrderId);
    }

    const proforma = dto.proforma ?? false;
    const lines = await this.invoiceLines(dto.items, proforma);
    const totalAmount = lines.reduce((sum, item) => sum + item.subtotal, 0);
    if (proforma && !Number.isSafeInteger(totalAmount)) {
      throw new BadRequestException('Total melebihi batas nilai rupiah.');
    }
    const number = await this.nextInvoiceNumber(proforma);
    return this.prisma.invoice.create({
      data: {
        number,
        proforma,
        issuer: dto.issuer ? { ...dto.issuer } : undefined,
        shipment: proforma
          ? { ...dto.shipment, consignee: customer.name, phone: customer.phone }
          : undefined,
        date: new Date(dto.date),
        customerId: dto.customerId,
        salesOrderId: dto.salesOrderId ?? null,
        status: dto.status ?? InvoiceStatus.DRAFT,
        totalAmount,
        notes: dto.notes,
        items: {
          create: lines,
        },
      },
      include: {
        customer: true,
        salesOrder: true,
        items: { orderBy: { position: 'asc' }, include: { product: true } },
      },
    });
  }

  async getInvoices() {
    return this.prisma.invoice.findMany({
      include: {
        customer: true,
        salesOrder: true,
        items: { orderBy: { position: 'asc' }, include: { product: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getInvoiceById(id: string) {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: {
        customer: true,
        salesOrder: true,
        items: { orderBy: { position: 'asc' }, include: { product: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException(`Invoice ${id} not found`);
    }
    return invoice;
  }

  async updateInvoice(id: string, dto: UpdateInvoiceDto) {
    const previous = await this.getInvoiceById(id);
    if (previous.proforma && (dto.items || dto.customerId)) {
      throw new BadRequestException(
        'Buat proforma baru untuk mengganti barang atau pelanggan.',
      );
    }

    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
      });
      if (!customer) {
        throw new NotFoundException(`Customer ${dto.customerId} not found`);
      }
    }

    if (dto.salesOrderId) {
      await this.getSalesOrderById(dto.salesOrderId);
    }

    const lines = dto.items
      ? await this.invoiceLines(dto.items, false)
      : undefined;
    const totalAmount = lines?.reduce((sum, item) => sum + item.subtotal, 0);
    return this.prisma.$transaction(async (tx) => {
      if (lines) {
        await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
        await tx.invoiceItem.createMany({
          data: lines.map((line) => ({ invoiceId: id, ...line })),
        });
      }

      return tx.invoice.update({
        where: { id },
        data: {
          date: dto.date ? new Date(dto.date) : undefined,
          customerId: dto.customerId,
          salesOrderId: dto.salesOrderId,
          status: dto.status,
          notes: dto.notes,
          totalAmount,
        },
        include: {
          customer: true,
          salesOrder: true,
          items: { orderBy: { position: 'asc' }, include: { product: true } },
        },
      });
    });
  }

  async deleteInvoice(id: string) {
    await this.getInvoiceById(id);
    return this.prisma.invoice.delete({ where: { id } });
  }
}
